import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Award,
  Calendar,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Heart,
  LayoutGrid,
  Play,
  Settings,
  ShieldAlert,
  ShoppingBag,
  Sparkles,
  Trophy,
  User,
  Users,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import type { GameCategory, GameModule } from '../core/types';
import {
  BADGE_DEFS,
  type CosmeticPreferences,
  createEmptyGameStats,
  type FriendEntry,
  getFrameById,
  getNameColorById,
  getNextRankTier,
  getRankTier,
  getTitleById,
  getXpForLevel,
  type MatchHistoryEntry,
  type PlayerProfile,
  type ProfileCustomization,
} from '../core/ranking';
import { getGlobalTop100 } from '../core/leaderboard';
import { GAMES, pickRandomGame } from '../games/registry';
import { LeaderboardView } from './LeaderboardView';
import { ProfileView } from './ProfileView';
import { FriendsView, type ActiveDuelConfig } from './FriendsView';
import { AdminDevPanel } from './AdminDevPanel';
import {
  cancelMatchmakingQueue,
  type CloudProfileRow,
  joinMatchmakingQueue,
  type MatchmakingOpponent,
  pollMatchmakingQueue,
} from '../core/supabase';
import {
  type DailyProgressState,
  getDailyGamesForDate,
  getTodayDateKey,
} from '../core/daily';
import { DailyCalendarModal } from './DailyCalendarModal';
import { MatchFoundCard } from './MatchFoundCard';
import { ShopModal } from './ShopModal';
import { WinterSnowfall } from './WinterSnowfall';
import { bgTicker, notifyTabEvent } from '../core/bgTimer';
import { sound } from '../core/sound';

type HubTab = 'arcade' | 'friends' | 'leaderboards' | 'profile' | 'dev';

interface HubProps {
  profile: PlayerProfile;
  allAccounts: PlayerProfile[];
  cloudAccounts: PlayerProfile[];
  dailyProgress: DailyProgressState;
  onLaunchGame: (game: GameModule) => void;
  onMatchReady: (game: GameModule, opponent: MatchmakingOpponent, roomId: string, isDaily?: boolean) => void;
  onStartDuel: (duel: ActiveDuelConfig) => void;
  onOpenDuelLobby: (inviteId: string) => void;
  onOpenPartyLobby: (lobbyId: string) => void;
  onAddFriend: (friend: FriendEntry) => void;
  onRemoveFriend: (friendId: string) => void;
  onToggleSound: () => void;
  onOpenSettings: () => void;
  onOpenSupport: () => void;
  onUpdateCustomization: (patch: Partial<ProfileCustomization>) => void;
  onUpdateCosmetics: (patch: Partial<CosmeticPreferences>) => void;
  onSelfCloudUpdated: (row: CloudProfileRow) => void;
}

const CATEGORIES: Array<'All' | GameCategory> = ['All', 'Strategy', 'Board', 'Card', 'Mini'];

// Build repeated reel strip for smooth horizontal slot-roll animation
const REEL_COPIES = 5;
const REEL_ITEM_STEP = 154; // 144px item + 10px gap

export const Hub: React.FC<HubProps> = ({
  profile,
  allAccounts,
  cloudAccounts,
  dailyProgress,
  onLaunchGame,
  onMatchReady,
  onStartDuel,
  onOpenDuelLobby,
  onOpenPartyLobby,
  onAddFriend,
  onRemoveFriend,
  onToggleSound,
  onOpenSettings,
  onOpenSupport,
  onUpdateCustomization,
  onUpdateCosmetics,
  onSelfCloudUpdated,
}) => {
  const [activeTab, setActiveTab] = useState<HubTab>('arcade');
  const [filter, setFilter] = useState<'All' | GameCategory>('All');
  const [reelIndex, setReelIndex] = useState<number>(GAMES.length + 0); // start on Chess centered
  const [reelNoTransition, setReelNoTransition] = useState(false);
  const [spinning, setSpinning] = useState(false);
  const [mmPhase, setMmPhase] = useState<'idle' | 'searching' | 'found'>('idle');
  const [mmIsDaily, setMmIsDaily] = useState(false);
  const [calendarOpen, setCalendarOpen] = useState(false);
  const [shopOpen, setShopOpen] = useState(false);
  const [inspectedGame, setInspectedGame] = useState<GameModule | null>(null);
  const [mmElapsed, setMmElapsed] = useState(0);
  const [mmOpponent, setMmOpponent] = useState<MatchmakingOpponent | null>(null);
  const [mmResolvedGame, setMmResolvedGame] = useState<GameModule | null>(null);
  const mmQueueIdRef = useRef<string | null>(null);
  const mmSettledRef = useRef(false);
  const mmTimersRef = useRef<{
    poll?: number;
    tick?: number;
    roll?: number;
    launch?: number;
  }>({});
  const [copiedHistoryId, setCopiedHistoryId] = useState<string | null>(null);
  const reelViewportRef = useRef<HTMLDivElement | null>(null);
  const poolDockRef = useRef<HTMLDivElement | null>(null);
  const [viewportWidth, setViewportWidth] = useState(540);

  const scrollPoolDock = (delta: number) => {
    poolDockRef.current?.scrollBy({ left: delta, behavior: 'smooth' });
  };

  useEffect(() => {
    const el = reelViewportRef.current;
    if (!el) return;
    const measure = () => setViewportWidth(el.clientWidth);
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    window.addEventListener('resize', measure);
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, [activeTab]);

  const reelItems = useMemo(() => {
    const list: GameModule[] = [];
    for (let i = 0; i < REEL_COPIES; i++) list.push(...GAMES);
    return list;
  }, []);

  const currentReelGame = reelItems[reelIndex % reelItems.length] || GAMES[0];

  const mmBgUnsubRef = useRef<(() => void) | null>(null);

  const clearAllMmTimers = () => {
    const t = mmTimersRef.current;
    if (t.poll) window.clearInterval(t.poll);
    if (t.tick) window.clearInterval(t.tick);
    if (t.roll) window.clearInterval(t.roll);
    if (t.launch) window.clearTimeout(t.launch);
    if (mmBgUnsubRef.current) {
      mmBgUnsubRef.current();
      mmBgUnsubRef.current = null;
    }
    mmTimersRef.current = {};
  };

  useEffect(() => {
    return () => {
      clearAllMmTimers();
      if (!mmSettledRef.current && mmQueueIdRef.current) {
        void cancelMatchmakingQueue(mmQueueIdRef.current);
      }
    };
  }, []);

  const landReelOnGame = (targetGame: GameModule) => {
    const idx = Math.max(0, GAMES.findIndex((g) => g.id === targetGame.id));
    setReelNoTransition(false);
    setSpinning(true);
    setReelIndex(GAMES.length * 3 + idx);
    [0, 120, 260, 440, 660].forEach((ms, i) => {
      window.setTimeout(() => sound.rollTick(i), ms);
    });
  };

  const handleAcceptBotFallback = () => {
    if (mmPhase !== 'searching') return;
    sound.rollSelect();
    mmSettledRef.current = true;
    clearAllMmTimers();
    if (mmQueueIdRef.current) {
      void cancelMatchmakingQueue(mmQueueIdRef.current);
      mmQueueIdRef.current = null;
    }
    const botOpp: MatchmakingOpponent = {
      id: 'bot-pit-001',
      displayName: 'Pit Bot',
      tag: '#BOT',
      elo: profile.elo,
    };
    const dailyTarget = mmIsDaily ? (!daily1Done ? dailyGame1 : dailyGame2) : pickRandomGame();
    const wasDaily = mmIsDaily;
    setMmPhase('idle');
    setMmIsDaily(false);
    setSpinning(false);
    onMatchReady(dailyTarget, botOpp, `bot-${Date.now()}`, wasDaily);
  };

  const handleCancelInlineSearch = () => {
    sound.click();
    mmSettledRef.current = true;
    clearAllMmTimers();
    if (mmQueueIdRef.current) {
      void cancelMatchmakingQueue(mmQueueIdRef.current);
      mmQueueIdRef.current = null;
    }
    setMmPhase('idle');
    setMmElapsed(0);
    setMmOpponent(null);
    setMmResolvedGame(null);
    setSpinning(false);
  };

  const [todayKey, setTodayKey] = useState(() => getTodayDateKey());
  useEffect(() => {
    const id = window.setInterval(() => {
      const nextKey = getTodayDateKey();
      setTodayKey((prev) => (prev === nextKey ? prev : nextKey));
    }, 5000);
    return () => window.clearInterval(id);
  }, []);
  const [dailyGame1, dailyGame2] = useMemo(() => getDailyGamesForDate(todayKey), [todayKey]);
  const todayDoneIds = dailyProgress.byDate[todayKey] || [];
  const daily1Done = todayDoneIds.includes(dailyGame1.id);
  const daily2Done = todayDoneIds.includes(dailyGame2.id);
  const dailyDoneCount = (daily1Done ? 1 : 0) + (daily2Done ? 1 : 0);
  const dailyAllDone = dailyDoneCount >= 2;

  const handleStartInlineMatchmaking = async (isDaily = false) => {
    if (mmPhase !== 'idle' || spinning) return;
    if (isDaily && dailyAllDone) {
      setCalendarOpen(true);
      return;
    }
    sound.click();
    mmSettledRef.current = false;
    clearAllMmTimers();
    setMmIsDaily(isDaily);
    setMmPhase('searching');
    setMmElapsed(0);
    setMmOpponent(null);
    setMmResolvedGame(null);
    setReelNoTransition(false);

    // For Daily Play: step 1 queues with other step-1 players; step 2 queues ONLY with players who also have game 2 left!
    const dailyTargetGame = isDaily ? (!daily1Done ? dailyGame1 : dailyGame2) : null;
    const queueKey = isDaily
      ? `daily-${todayKey}-${!daily1Done ? 's1' : 's2'}`
      : 'any';

    // Continuously roll the game reel bar underneath while searching
    mmTimersRef.current.roll = window.setInterval(() => {
      setReelIndex((prev) => {
        if (prev >= GAMES.length * 3) {
          setReelNoTransition(true);
          window.requestAnimationFrame(() => setReelNoTransition(false));
          return GAMES.length;
        }
        return prev + 1;
      });
    }, 240);

    const finishWithOpponent = (opp: MatchmakingOpponent, matchedGameId?: string, roomId?: string) => {
      if (mmSettledRef.current) return;
      mmSettledRef.current = true;
      clearAllMmTimers();
      const target = isDaily
        ? dailyTargetGame || dailyGame1
        : GAMES.find((g) => g.id === matchedGameId) || pickRandomGame();
      setMmOpponent(opp);
      setMmResolvedGame(target);
      setMmPhase('found');
      if (isDaily) {
        landReelOnGame(target);
      } else {
        setSpinning(false);
      }
      sound.rollSelect();
      notifyTabEvent('⚔️ MATCH FOUND! · ThePit');
      const finalRoomId = roomId || `pit-${Date.now()}`;
      mmTimersRef.current.launch = window.setTimeout(() => {
        setMmPhase('idle');
        setMmIsDaily(false);
        setSpinning(false);
        onMatchReady(target, opp, finalRoomId, isDaily);
      }, isDaily ? 1600 : 2400);
    };

    // Background-safe Web Worker ticker (keeps search timer & queue polling running even when Alt+Tabbed!)
    let pollBusy = false;
    mmBgUnsubRef.current = bgTicker.subscribe(() => {
      if (mmSettledRef.current) return;
      setMmElapsed((prev) => prev + 1);
      if (mmQueueIdRef.current && !pollBusy) {
        pollBusy = true;
        void pollMatchmakingQueue(mmQueueIdRef.current).then((pollRes) => {
          pollBusy = false;
          if (!mmSettledRef.current && pollRes.ok && pollRes.matched && pollRes.opponent) {
            finishWithOpponent(pollRes.opponent, pollRes.matchedGameId, pollRes.roomId);
          }
        });
      }
    });

    const joinRes = await joinMatchmakingQueue(queueKey);
    if (mmSettledRef.current) return;

    if (joinRes.ok && joinRes.matched && joinRes.opponent) {
      finishWithOpponent(joinRes.opponent, joinRes.matchedGameId, joinRes.roomId);
      return;
    }

    if (joinRes.queueId) {
      mmQueueIdRef.current = joinRes.queueId;
    }
  };

  // Space keyboard shortcut to start matchmaking (Esc cancels search)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (activeTab !== 'arcade') return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'BUTTON') return;
      if (e.code === 'Space' && mmPhase === 'idle') {
        e.preventDefault();
        void handleStartInlineMatchmaking();
      } else if (e.code === 'Escape' && mmPhase === 'searching') {
        e.preventDefault();
        handleCancelInlineSearch();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [activeTab, mmPhase, spinning, reelIndex]);

  const tier = getRankTier(profile.elo);
  const nextTier = getNextRankTier(profile.elo);
  const xpNeeded = getXpForLevel(profile.level);
  const xpPct = Math.min(100, Math.round((profile.xp / xpNeeded) * 100));
  const winRate =
    profile.totalPlayed > 0 ? Math.round((profile.totalWins / profile.totalPlayed) * 100) : 0;

  const frame = getFrameById(profile.customization.frameId);
  const titleObj = getTitleById(profile.customization.titleId);
  const nameColor = getNameColorById(profile.customization.nameColorId);
  const patternClass =
    profile.customization.bannerPatternId !== 'none'
      ? `pattern-${profile.customization.bannerPatternId}`
      : '';

  const leaderboardPool = useMemo(() => {
    const byId = new Map<string, PlayerProfile>();
    for (const acc of cloudAccounts) byId.set(acc.accountId, acc);
    for (const acc of allAccounts) byId.set(acc.accountId, acc);
    byId.set(profile.accountId, profile);
    return Array.from(byId.values());
  }, [cloudAccounts, allAccounts, profile]);

  const isDev =
    profile.role === 'dev' || profile.redeemedCodes.includes('PIT-DEV-9X4K-7Q2M-2026');

  const globalRank = useMemo(() => {
    const top = getGlobalTop100(profile, leaderboardPool);
    return top.find((e) => e.isUser)?.rank ?? 1;
  }, [profile, leaderboardPool]);

  const visibleGames =
    filter === 'All' ? GAMES : GAMES.filter((g) => g.category === filter);

  const reelTranslateX =
    viewportWidth / 2 - (reelIndex * REEL_ITEM_STEP + 72);

  const copyHistoryEntry = (entry: MatchHistoryEntry) => {
    const text = `[ThePit] ${entry.outcome.toUpperCase()} · ${entry.gameTitle} vs ${entry.opponentName} · ${
      entry.eloDelta >= 0 ? '+' : ''
    }${entry.eloDelta} ELO (${entry.durationSec}s)`;
    void navigator.clipboard?.writeText(text);
    sound.click();
    setCopiedHistoryId(entry.id);
    window.setTimeout(() => setCopiedHistoryId(null), 1500);
  };

  return (
    <>
      <WinterSnowfall />
      <div className="app-container">
      {/* Floating Top Capsule Bar */}
      <header className="capsule-bar">
        <div className="brand">
          <img
            src="/thepit-logo.jpg"
            alt="ThePit Emblem"
            className="brand-logo-img"
          />
          <h1 className="brand-title">ThePit</h1>
          <span className="brand-sub">1v1 / ELO</span>
          <button
            type="button"
            onClick={() => {
              sound.click();
              setCalendarOpen(true);
            }}
            title="Daily Play Calendar"
            style={{
              marginLeft: 6,
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              padding: '5px 10px',
              borderRadius: 999,
              background: dailyAllDone ? 'rgba(234, 179, 8, 0.22)' : 'var(--surface-subtle)',
              border: dailyAllDone ? '1px solid rgba(250, 204, 21, 0.65)' : '1px solid var(--border-strong)',
              color: dailyAllDone ? '#FDE047' : 'var(--ink-2)',
              fontSize: '0.74rem',
              fontWeight: 700,
            }}
          >
            <Calendar size={13} style={{ color: '#FACC15' }} />
            <span className="mono">{dailyAllDone ? '★ 2/2' : `${dailyDoneCount}/2`}</span>
          </button>
        </div>

        <nav className="nav-tabs" aria-label="Primary navigation">
          <button
            type="button"
            className={`nav-tab ${activeTab === 'arcade' ? 'active' : ''}`}
            onClick={() => {
              sound.tab();
              setActiveTab('arcade');
            }}
          >
            <LayoutGrid size={14} /> Launcher
          </button>
          <button
            type="button"
            className={`nav-tab ${activeTab === 'friends' ? 'active' : ''}`}
            onClick={() => {
              sound.tab();
              setActiveTab('friends');
            }}
          >
            <Users size={14} /> Friends
          </button>
          <button
            type="button"
            className={`nav-tab ${activeTab === 'leaderboards' ? 'active' : ''}`}
            onClick={() => {
              sound.tab();
              setActiveTab('leaderboards');
            }}
          >
            <Trophy size={14} /> Top 100
          </button>
          <button
            type="button"
            className={`nav-tab ${activeTab === 'profile' ? 'active' : ''}`}
            onClick={() => {
              sound.tab();
              setActiveTab('profile');
            }}
          >
            <User size={14} /> Profile
          </button>
          {isDev && (
            <button
              type="button"
              className={`nav-tab ${activeTab === 'dev' ? 'active' : ''}`}
              style={{ color: activeTab === 'dev' ? 'var(--accent)' : undefined }}
              onClick={() => {
                sound.tab();
                setActiveTab('dev');
              }}
            >
              <ShieldAlert size={14} /> DEV
            </button>
          )}
        </nav>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          {/* Compact Rank / ELO + Mini XP Pill */}
          <button
            type="button"
            className="mini-xp-pill"
            onClick={() => setActiveTab('profile')}
            title="View profile & rank"
          >
            <span
              className={tier.isTopFlame ? 'rank-top-flame' : undefined}
              style={{ color: tier.isTopFlame ? undefined : tier.color, fontWeight: 700 }}
            >
              {tier.badge}
            </span>
            <span className="mono" style={{ fontWeight: 700 }}>{profile.elo}</span>
            <span className="mini-xp-bar" aria-hidden="true">
              <span className="mini-xp-fill" style={{ width: `${xpPct}%`, display: 'block' }} />
            </span>
            <span className="mono" style={{ fontSize: '0.72rem', color: 'var(--ink-3)' }}>
              Lv.{profile.level}
            </span>
          </button>

          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={onOpenSupport}
            title="Support ThePit — Cosmetic Supporter Pack (€6.99)"
            style={{
              borderColor: profile.supporterUnlocked ? 'rgba(197, 160, 89, 0.5)' : undefined,
              color: profile.supporterUnlocked ? '#D4AF6A' : undefined,
            }}
          >
            <Heart size={13} /> {profile.supporterUnlocked ? 'Supporter' : 'Support'}
          </button>

          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => {
              sound.click();
              setShopOpen(true);
            }}
            title="Cosmetic Shop (Preview)"
          >
            <ShoppingBag size={13} /> Shop
          </button>

          <button
            type="button"
            className="icon-btn"
            onClick={onToggleSound}
            aria-label={profile.soundEnabled ? 'Mute sound' : 'Unmute sound'}
            title={profile.soundEnabled ? 'Sound On' : 'Sound Muted'}
          >
            {profile.soundEnabled ? <Volume2 size={16} /> : <VolumeX size={16} />}
          </button>

          <button
            type="button"
            className="icon-btn"
            onClick={onOpenSettings}
            aria-label="Open Settings"
            title="Settings (Audio, Google Account, Bug Report)"
          >
            <Settings size={16} />
          </button>
        </div>
      </header>

      {activeTab === 'dev' && isDev ? (
        <AdminDevPanel
          profile={profile}
          onSelfCloudUpdated={onSelfCloudUpdated}
        />
      ) : activeTab === 'friends' ? (
        <FriendsView
          profile={profile}
          onStartDuel={onStartDuel}
          onOpenDuelLobby={onOpenDuelLobby}
          onOpenPartyLobby={onOpenPartyLobby}
        />
      ) : activeTab === 'leaderboards' ? (
        <LeaderboardView profile={profile} allAccounts={leaderboardPool} />
      ) : activeTab === 'profile' ? (
        <ProfileView
          profile={profile}
          onUpdateCustomization={onUpdateCustomization}
          onUpdateCosmetics={onUpdateCosmetics}
          onOpenSupport={onOpenSupport}
        />
      ) : (
        <>
          {/* Asymmetric Bento Stage */}
          <section className="hero-split">
            {/* Left Primary Launch Box with Horizontal Slot-Roll Reel */}
            <div className="hero-left">
              <div className="hero-corner-art" aria-hidden="true">
                <svg viewBox="0 0 160 148" width="100%" height="100%" fill="none">
                  <g transform="translate(56, 8) rotate(5)">
                    <rect x="0" y="0" width="84" height="84" rx="10" fill="#18181F" stroke="#30303B" strokeWidth="1.2" />
                    <rect x="6" y="6" width="24" height="24" rx="3" fill="#252530" />
                    <rect x="54" y="6" width="24" height="24" rx="3" fill="#252530" />
                    <rect x="30" y="30" width="24" height="24" rx="3" fill="#252530" />
                    <rect x="6" y="54" width="24" height="24" rx="3" fill="#252530" />
                    <rect x="54" y="54" width="24" height="24" rx="3" fill="#252530" />
                    <circle cx="42" cy="42" r="7.5" fill="#C6F135" />
                    <circle cx="66" cy="18" r="6.5" fill="#F5F5F7" />
                  </g>
                  <g transform="translate(14, 66) rotate(-10)">
                    <rect x="0" y="0" width="44" height="60" rx="7" fill="#FAF9F6" stroke="#D4D1C8" strokeWidth="1.2" />
                    <text x="10" y="24" fill="#DC2626" fontSize="15" fontWeight="800" fontFamily="Plus Jakarta Sans, sans-serif">13</text>
                    <circle cx="22" cy="42" r="4" fill="#DC2626" />
                  </g>
                  <g transform="translate(46, 74) rotate(7)">
                    <rect x="0" y="0" width="44" height="60" rx="7" fill="#18181F" stroke="#3C3C48" strokeWidth="1.2" />
                    <text x="12" y="25" fill="#F4F4F6" fontSize="15" fontWeight="800" fontFamily="Plus Jakarta Sans, sans-serif">A♠</text>
                    <circle cx="22" cy="43" r="3.5" fill="#C6F135" />
                  </g>
                </svg>
              </div>

              <div style={{ position: 'relative', zIndex: 2 }}>
                {mmPhase === 'searching' ? (
                  <>
                    <h2 className="hero-headline" style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                      <span className="search-pulse-dot" />
                      {mmIsDaily ? 'Searching Daily player...' : 'Searching player...'}
                    </h2>
                    <p className="hero-sub mono">
                      {String(Math.floor(mmElapsed / 60)).padStart(2, '0')}:{String(mmElapsed % 60).padStart(2, '0')} ·{' '}
                      {mmIsDaily
                        ? `Daily Play (${dailyDoneCount}/2 · ${dailyGame1.title} & ${dailyGame2.title}) · XP Only`
                        : `Live 1v1 PvP Queue · Matching by ELO (${profile.elo})`}
                    </p>
                  </>
                ) : mmPhase === 'found' && mmOpponent ? (
                  <>
                    <h2 className="hero-headline" style={{ color: 'var(--success)' }}>
                      Match Found!
                    </h2>
                    <p className="hero-sub">
                      {mmIsDaily && mmResolvedGame ? (
                        <>
                          vs <strong>{mmOpponent.displayName}</strong>{' '}
                          <span className="mono" style={{ color: 'var(--accent)' }}>{mmOpponent.tag}</span>{' '}
                          · Rolling <strong>{mmResolvedGame.title}</strong>...
                        </>
                      ) : (
                        <>
                          Opponent locked in — entering <strong>5s Blind Ban</strong>...
                        </>
                      )}
                    </p>
                  </>
                ) : (
                  <>
                    <h2 className="hero-headline">
                      Enter ThePit.
                      <br />
                      Prove your rating.
                    </h2>
                    <p className="hero-sub">
                      {currentReelGame.title} — {currentReelGame.description}
                    </p>
                  </>
                )}
              </div>

              {/* Horizontal Slot-Roll Reel */}
              <div ref={reelViewportRef} className="reel-viewport" aria-label="Game pool slot reel">
                <div className="reel-center-pin" />
                <div
                  className="reel-track"
                  style={{
                    transform: `translateX(${reelTranslateX}px)`,
                    transition: reelNoTransition
                      ? 'none'
                      : mmPhase === 'searching'
                      ? 'transform 0.24s linear'
                      : spinning
                      ? 'transform 0.95s cubic-bezier(0.12, 0.85, 0.22, 1)'
                      : 'transform 0.35s ease',
                  }}
                >
                  {reelItems.map((g, idx) => (
                    <div
                      key={`${g.id}-${idx}`}
                      className={`reel-item ${idx === reelIndex ? 'active' : ''}`}
                    >
                      <span style={{ fontSize: '1.2rem' }}>{g.icon}</span>
                      <div style={{ overflow: 'hidden' }}>
                        <div style={{ fontSize: '0.8rem', fontWeight: 700, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                          {g.title}
                        </div>
                        <div style={{ fontSize: '0.68rem', color: 'var(--ink-3)' }}>{g.category}</div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="hero-cta-row">
                {mmPhase === 'searching' ? (
                  <>
                    {mmElapsed >= 12 && (
                      <button
                        type="button"
                        className="btn btn-primary"
                        onClick={handleAcceptBotFallback}
                      >
                        🤖 Play vs Pit Bot (Mitigated ELO)
                      </button>
                    )}
                    <button
                      type="button"
                      className="btn btn-danger"
                      onClick={handleCancelInlineSearch}
                    >
                      Cancel Search
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    className="btn btn-play-primary"
                    disabled={mmPhase !== 'idle' || spinning}
                    onClick={() => void handleStartInlineMatchmaking(false)}
                  >
                    <Play size={16} fill="currentColor" />{' '}
                    {mmPhase === 'found' ? 'Launching 1v1...' : 'Find 1v1 Match'}
                  </button>
                )}
                {mmPhase === 'idle' && (
                  <button
                    type="button"
                    className="btn btn-secondary"
                    style={{
                      borderColor: dailyAllDone ? 'rgba(250, 204, 21, 0.55)' : 'rgba(234, 179, 8, 0.35)',
                      color: '#FDE047',
                    }}
                    onClick={() => void handleStartInlineMatchmaking(true)}
                  >
                    <Sparkles size={15} />{' '}
                    {dailyAllDone
                      ? 'Daily Complete ✓'
                      : `Daily Play (${dailyDoneCount}/2)`}
                  </button>
                )}
                <span className="kbd-hint" style={{ marginLeft: 'auto' }}>
                  {mmPhase === 'searching' ? 'Esc to cancel' : 'Space to search'}
                </span>
              </div>
            </div>

            {/* Right Compact Side Telemetry Stack */}
            <div className={`rank-strip-card ${patternClass}`}>
              <div className="rank-strip-top">
                <div className="player-identity-row">
                  <button
                    type="button"
                    onClick={() => setActiveTab('profile')}
                    title="Customize profile"
                    className="avatar-badge"
                    style={{
                      overflow: 'hidden',
                      border: frame.border,
                      boxShadow: frame.ring,
                      background: frame.bg,
                      color: '#F4F4F6',
                    }}
                  >
                    {profile.customization.customAvatarUrl ? (
                      <img
                        src={profile.customization.customAvatarUrl}
                        alt="Avatar"
                        style={{ width: '100%', height: '100%', objectFit: 'cover', borderRadius: 'inherit', display: 'block' }}
                      />
                    ) : (
                      profile.customization.avatar
                    )}
                  </button>
                  <div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                      <span
                        className={nameColor.cssClass}
                        style={{
                          fontWeight: 700,
                          fontSize: '0.98rem',
                          color: nameColor.cssClass ? undefined : nameColor.hex,
                        }}
                      >
                        {profile.customization.displayName.trim() || 'Player'}
                      </span>
                      <span className="mono" style={{ fontSize: '0.76rem', color: 'var(--accent)' }}>
                        {profile.tag}
                      </span>
                    </div>
                    <div
                      style={{
                        fontSize: '0.78rem',
                        color: titleObj.id === 'dev' ? 'var(--accent)' : 'var(--ink-3)',
                        fontWeight: titleObj.id === 'dev' ? 700 : 500,
                        marginTop: 2,
                      }}
                    >
                      {titleObj.id === 'dev' ? '[DEV]' : titleObj.label}
                    </div>
                    <div style={{ marginTop: 6 }}>
                      <span
                        className={`tier-chip ${tier.isTopFlame ? 'rank-top-flame' : ''}`}
                        style={{ background: tier.bg, color: tier.isTopFlame ? undefined : tier.color }}
                      >
                        {tier.isTopFlame ? '🔥 TOP' : tier.name}
                      </span>
                      {nextTier && (
                        <span style={{ fontSize: '0.74rem', color: 'var(--ink-3)', marginLeft: 8 }} className="tabular">
                          {Math.max(0, nextTier.minElo - profile.elo)} to {nextTier.name}
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                <div style={{ textAlign: 'right' }}>
                  <div className="elo-display-num">{profile.elo}</div>
                  <div style={{ fontSize: '0.74rem', color: 'var(--ink-3)', marginTop: 4 }}>
                    Global ELO · #{globalRank}
                  </div>
                </div>
              </div>

              <div>
                <div className="xp-bar-header">
                  <span>Level {profile.level}</span>
                  <span className="tabular">
                    {profile.xp} / {xpNeeded} XP
                  </span>
                </div>
                <div className="xp-bar-track">
                  <div className="xp-bar-fill" style={{ width: `${xpPct}%` }} />
                </div>
              </div>

              <div className="rank-metrics-strip">
                <div className="rank-metric">
                  <span className="rank-metric-label">Record</span>
                  <span className="rank-metric-value">
                    {profile.totalWins}W–{profile.totalLosses}L
                    {profile.totalDraws > 0 ? `–${profile.totalDraws}D` : ''}
                  </span>
                </div>
                <div className="rank-metric">
                  <span className="rank-metric-label">Win %</span>
                  <span className="rank-metric-value">{winRate}%</span>
                </div>
                <div className="rank-metric">
                  <span className="rank-metric-label">Streak</span>
                  <span
                    className="rank-metric-value"
                    style={{
                      color:
                        profile.currentStreak > 0
                          ? 'var(--success)'
                          : profile.currentStreak < 0
                          ? 'var(--danger)'
                          : 'var(--ink)',
                    }}
                  >
                    {profile.currentStreak > 0
                      ? `${profile.currentStreak}W`
                      : profile.currentStreak < 0
                      ? `${Math.abs(profile.currentStreak)}L`
                      : '—'}
                  </span>
                </div>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  style={{ padding: '4px 8px', fontSize: '0.8rem' }}
                  onClick={() => setActiveTab('leaderboards')}
                >
                  Top 100 →
                </button>
              </div>

              {/* Compact Quests & Badges Strip */}
              <div style={{ borderTop: '1px solid var(--border)', paddingTop: 14, display: 'flex', flexDirection: 'column', gap: 8 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.74rem', color: 'var(--ink-3)', fontWeight: 600 }}>
                  <span>Daily Quests</span>
                  <span>
                    {profile.badges.length}/{BADGE_DEFS.length} Badges
                  </span>
                </div>
                {profile.quests.map((q) => (
                  <div
                    key={q.id}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      fontSize: '0.8rem',
                      color: q.completed ? 'var(--ink-3)' : 'var(--ink-2)',
                    }}
                  >
                    <span style={{ textDecoration: q.completed ? 'line-through' : 'none' }}>
                      {q.completed ? '✓ ' : ''}
                      {q.description}
                    </span>
                    <span className="mono" style={{ color: q.completed ? 'var(--success)' : 'var(--accent)', fontWeight: 600 }}>
                      {q.current}/{q.target}
                    </span>
                  </div>
                ))}
                {profile.badges.length > 0 && (
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 4 }}>
                    {profile.badges.map((id) => {
                      const def = BADGE_DEFS.find((b) => b.id === id);
                      if (!def) return null;
                      return (
                        <span
                          key={id}
                          className="tier-chip"
                          style={{ background: 'var(--accent-muted)', color: 'var(--accent)' }}
                        >
                          <Award size={11} /> {def.label}
                        </span>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          </section>

          {/* Compact Horizontal Snap-Scroll Game Pool Dock */}
          <section style={{ marginBottom: 36 }}>
            <div className="section-head">
              <h2>Game Pool ({visibleGames.length})</h2>
              <div className="filter-pills">
                {CATEGORIES.map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    className={`filter-pill ${filter === cat ? 'active' : ''}`}
                    onClick={() => setFilter(cat)}
                  >
                    {cat}
                  </button>
                ))}
              </div>
            </div>

            <div className="pool-dock-wrap">
              <button
                type="button"
                className="dock-arrow left"
                aria-label="Scroll game pool left"
                onClick={() => scrollPoolDock(-300)}
              >
                <ChevronLeft size={18} />
              </button>

              <div ref={poolDockRef} className="pool-dock">
                {visibleGames.map((game) => {
                  const stats = profile.gameStats[game.id] || createEmptyGameStats();
                  const hasPlayed = stats.played > 0;
                  return (
                    <button
                      key={game.id}
                      type="button"
                      className="dock-tile"
                      onClick={() => {
                        sound.click();
                        setInspectedGame(game);
                      }}
                    >
                      <div>
                        <div className="game-tile-top">
                          <div className="game-mark">{game.icon}</div>
                          <span className="game-category-label">{game.category}</span>
                        </div>
                        <h4 style={{ margin: '12px 0 5px', fontFamily: 'var(--font-display)', fontSize: '1.02rem' }}>
                          {game.title}
                        </h4>
                        <p style={{ margin: 0, fontSize: '0.82rem', color: 'var(--ink-2)', lineHeight: 1.45 }}>
                          {game.description}
                        </p>
                      </div>

                      {hasPlayed && (
                        <div className="game-tile-footer">
                          <span>{stats.played} played</span>
                          <span>
                            {stats.wins}W–{stats.losses}L
                          </span>
                          <span>Best {stats.bestStreak}</span>
                        </div>
                      )}
                    </button>
                  );
                })}
              </div>

              <button
                type="button"
                className="dock-arrow right"
                aria-label="Scroll game pool right"
                onClick={() => scrollPoolDock(300)}
              >
                <ChevronRight size={18} />
              </button>
            </div>
          </section>

          {/* Last 10 Matches with Share Button */}
          {profile.history.length > 0 && (
            <section className="editorial-card">
              <div className="section-head" style={{ marginBottom: 8 }}>
                <h3>Recent Matches</h3>
                <span style={{ fontSize: '0.8rem', color: 'var(--ink-3)' }} className="tabular">
                  Best streak: {profile.bestWinStreak}
                </span>
              </div>

              <div className="history-list">
                {profile.history.slice(0, 10).map((entry) => (
                  <div key={entry.id} className="history-item">
                    <div>
                      <strong>{entry.gameTitle}</strong>
                      <span style={{ color: 'var(--ink-2)', marginLeft: 8 }}>vs {entry.opponentName}</span>
                      <span style={{ color: 'var(--ink-3)', marginLeft: 8, fontSize: '0.8rem' }}>
                        · {entry.durationSec}s
                      </span>
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 12 }} className="tabular">
                      <span
                        style={{
                          fontWeight: 700,
                          color:
                            entry.outcome === 'win'
                              ? 'var(--success)'
                              : entry.outcome === 'loss'
                              ? 'var(--danger)'
                              : 'var(--warning)',
                        }}
                      >
                        {entry.eloDelta >= 0 ? `+${entry.eloDelta}` : entry.eloDelta} ELO
                      </span>
                      <button
                        type="button"
                        className="icon-btn"
                        style={{ width: 28, height: 28 }}
                        title="Copy match summary"
                        onClick={() => copyHistoryEntry(entry)}
                      >
                        {copiedHistoryId === entry.id ? <Check size={12} /> : <Copy size={12} />}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}
        </>
      )}
      {mmPhase === 'found' && mmOpponent && (
        <MatchFoundCard
          profile={profile}
          opponent={mmOpponent}
          subtitle={
            mmIsDaily && mmResolvedGame
              ? `Launching Daily Play: ${mmResolvedGame.title}...`
              : 'Entering 5s Blind Ban phase...'
          }
        />
      )}

      {calendarOpen && (
        <DailyCalendarModal
          daily={dailyProgress}
          onStartDaily={() => void handleStartInlineMatchmaking(true)}
          onClose={() => setCalendarOpen(false)}
        />
      )}

      {shopOpen && <ShopModal profile={profile} onClose={() => setShopOpen(false)} />}

      {inspectedGame && (() => {
        const gs = profile.gameStats[inspectedGame.id] || createEmptyGameStats();
        const wr = gs.played > 0 ? Math.round((gs.wins / gs.played) * 100) : 0;
        const recent = profile.history
          .filter((h) => h.gameId === inspectedGame.id)
          .slice(0, 5);
        return (
          <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label={`${inspectedGame.title} Personal Stats`}>
            <div className="modal-card" style={{ maxWidth: 480, textAlign: 'left', padding: 24 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12, marginBottom: 14 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                  <div className="game-mark" style={{ width: 44, height: 44, fontSize: '1.35rem' }}>
                    {inspectedGame.icon}
                  </div>
                  <div>
                    <h3 style={{ margin: 0, fontFamily: 'var(--font-display)', fontSize: '1.2rem' }}>
                      {inspectedGame.title}
                    </h3>
                    <div style={{ fontSize: '0.78rem', color: 'var(--ink-3)', marginTop: 2 }}>
                      {inspectedGame.category} · {inspectedGame.subtitle} · {inspectedGame.estimatedTime}
                    </div>
                  </div>
                </div>
                <button type="button" className="icon-btn" onClick={() => setInspectedGame(null)} aria-label="Close">
                  <X size={16} />
                </button>
              </div>

              <p style={{ margin: '0 0 16px', fontSize: '0.86rem', color: 'var(--ink-2)', lineHeight: 1.5 }}>
                {inspectedGame.description}
              </p>

              {/* Personal Stats Grid */}
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(4, minmax(0, 1fr))',
                  gap: 8,
                  marginBottom: 16,
                }}
              >
                {[
                  { label: 'Played', value: String(gs.played) },
                  { label: 'Record', value: `${gs.wins}W–${gs.losses}L` },
                  { label: 'Win %', value: `${wr}%` },
                  { label: 'Best Streak', value: String(gs.bestStreak) },
                ].map((stat) => (
                  <div
                    key={stat.label}
                    style={{
                      padding: '10px 10px',
                      borderRadius: 10,
                      background: 'var(--surface-subtle)',
                      border: '1px solid var(--border)',
                      textAlign: 'center',
                    }}
                  >
                    <div style={{ fontSize: '0.68rem', color: 'var(--ink-3)', fontWeight: 600 }}>
                      {stat.label}
                    </div>
                    <div className="mono" style={{ fontSize: '1rem', fontWeight: 800, marginTop: 3 }}>
                      {stat.value}
                    </div>
                  </div>
                ))}
              </div>

              {/* Recent Matches in This Game */}
              <div style={{ marginBottom: 16 }}>
                <div style={{ fontSize: '0.76rem', color: 'var(--ink-3)', fontWeight: 600, marginBottom: 8 }}>
                  Recent {inspectedGame.title} Matches
                </div>
                {recent.length === 0 ? (
                  <div
                    style={{
                      padding: '14px 12px',
                      borderRadius: 10,
                      background: 'var(--surface-subtle)',
                      border: '1px dashed var(--border-strong)',
                      fontSize: '0.82rem',
                      color: 'var(--ink-3)',
                      textAlign: 'center',
                    }}
                  >
                    No personal matches recorded yet. Use <strong>Find 1v1 Match</strong> or <strong>Daily Play</strong> to roll into the pool!
                  </div>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                    {recent.map((m) => (
                      <div
                        key={m.id}
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          padding: '8px 12px',
                          borderRadius: 9,
                          background: 'var(--surface-subtle)',
                          border: '1px solid var(--border)',
                          fontSize: '0.82rem',
                        }}
                      >
                        <span>
                          vs <strong>{m.opponentName}</strong>{' '}
                          <span style={{ color: 'var(--ink-3)', fontSize: '0.76rem' }}>· {m.durationSec}s</span>
                        </span>
                        <span
                          className="mono"
                          style={{
                            fontWeight: 700,
                            color:
                              m.outcome === 'win'
                                ? 'var(--success)'
                                : m.outcome === 'loss'
                                ? 'var(--danger)'
                                : 'var(--warning)',
                          }}
                        >
                          {m.outcome.toUpperCase()} ({m.eloDelta >= 0 ? `+${m.eloDelta}` : m.eloDelta})
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <button
                type="button"
                className="btn btn-secondary"
                style={{ width: '100%' }}
                onClick={() => setInspectedGame(null)}
              >
                Close
              </button>
            </div>
          </div>
        );
      })()}
      </div>
    </>
  );
};
