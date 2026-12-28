import React, { useEffect, useRef, useState } from 'react';
import type { GameModule, GameResult } from './core/types';
import {
  applyMatchResult,
  type BugReportEntry,
  type CosmeticPreferences,
  createAccountProfile,
  type FriendEntry,
  type MatchRewardSummary,
  type PlayerProfile,
  type ProfileCustomization,
  redeemCodeForProfile,
  unlockSupporterPack,
} from './core/ranking';
import {
  claimCloudDevRole,
  type CloudDuelInvite,
  type CloudProfileRow,
  fetchCloudLeaderboard,
  fetchCurrentCloudSession,
  fetchPendingIncomingDuels,
  type MatchmakingOpponent,
  rowToPlayerProfile,
  setCloudOffline,
  signInWithEmail,
  signOutCloud,
  signUpWithEmail,
  syncProfileToCloud,
  updateCloudDuelInvite,
  updateCloudPresence,
} from './core/supabase';
import { sound } from './core/sound';
import { buildPvpContext, type PvpContext, reportPvpForfeit } from './core/pvp';
import {
  type DailyProgressState,
  loadDailyProgress,
  markDailyGameDone,
} from './core/daily';
import { GAMES, pickRandomGame } from './games/registry';
import { AuthGate } from './components/AuthGate';
import { Hub } from './components/Hub';
import { GameShell } from './components/GameShell';
import { RouletteModal } from './components/RouletteModal';
import { MatchmakingModal } from './components/MatchmakingModal';
import { MatchBanModal } from './components/MatchBanModal';
import { DuelLobbyModal } from './components/DuelLobbyModal';
import { MatchSummaryModal } from './components/MatchSummaryModal';
import { SettingsModal } from './components/SettingsModal';
import { SupportModal } from './components/SupportModal';
import type { ActiveDuelConfig } from './components/FriendsView';

const REMEMBER_KEY = 'thepit_remember_me';
const SESSION_ALIVE_KEY = 'thepit_session_alive';
const BUGS_KEY = 'thepit_bug_reports_v1';
const FRIENDS_PREFIX = 'thepit_friends_';

const DAY_STREAK_PREFIX = 'thepit_daystreak_';

function computeDailyStreak(accountId: string): { dayStreak: number; lastActiveDay: string } {
  const today = new Date().toISOString().slice(0, 10);
  try {
    const raw = window.localStorage.getItem(`${DAY_STREAK_PREFIX}${accountId}`);
    if (raw) {
      const parsed = JSON.parse(raw) as { dayStreak: number; lastActiveDay: string };
      if (parsed.lastActiveDay === today) return parsed;
      const yesterday = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
      const nextStreak = parsed.lastActiveDay === yesterday ? parsed.dayStreak + 1 : 1;
      const updated = { dayStreak: nextStreak, lastActiveDay: today };
      window.localStorage.setItem(`${DAY_STREAK_PREFIX}${accountId}`, JSON.stringify(updated));
      return updated;
    }
  } catch {
    // Ignore
  }
  const initial = { dayStreak: 1, lastActiveDay: today };
  try {
    window.localStorage.setItem(`${DAY_STREAK_PREFIX}${accountId}`, JSON.stringify(initial));
  } catch {
    // Ignore
  }
  return initial;
}

function loadBugReports(): BugReportEntry[] {
  try {
    const raw = window.localStorage.getItem(BUGS_KEY);
    return raw ? (JSON.parse(raw) as BugReportEntry[]) : [];
  } catch {
    return [];
  }
}

function loadSavedFriends(accountId: string): FriendEntry[] {
  try {
    const raw = window.localStorage.getItem(`${FRIENDS_PREFIX}${accountId}`);
    return raw ? (JSON.parse(raw) as FriendEntry[]) : [];
  } catch {
    return [];
  }
}

function saveFriends(accountId: string, friends: FriendEntry[]) {
  try {
    window.localStorage.setItem(`${FRIENDS_PREFIX}${accountId}`, JSON.stringify(friends));
  } catch {
    // Ignore
  }
}

function runWithViewTransition(fn: () => void) {
  const doc = document as Document & {
    startViewTransition?: (cb: () => void) => void;
  };
  if (typeof doc.startViewTransition === 'function') {
    doc.startViewTransition(fn);
  } else {
    fn();
  }
}

export const App: React.FC = () => {
  const [authLoading, setAuthLoading] = useState(true);
  const [profile, setProfile] = useState<PlayerProfile | null>(null);
  const [cloudAccounts, setCloudAccounts] = useState<PlayerProfile[]>([]);
  const [bugReports, setBugReports] = useState<BugReportEntry[]>(() => loadBugReports());

  const [activeGame, setActiveGame] = useState<GameModule | null>(null);
  const [activePvp, setActivePvp] = useState<PvpContext | null>(null);
  const [activeMatchIsDaily, setActiveMatchIsDaily] = useState(false);
  const [rematchCount, setRematchCount] = useState(0);
  const [pendingBanPhase, setPendingBanPhase] = useState<{
    roomId: string;
    opponent: MatchmakingOpponent;
  } | null>(null);
  const [dailyProgress, setDailyProgress] = useState<DailyProgressState>({ completedDates: [], byDate: {} });
  const [activeDuel, setActiveDuel] = useState<ActiveDuelConfig | null>(null);
  const [activeDuelInviteId, setActiveDuelInviteId] = useState<string | null>(null);
  const [incomingDuels, setIncomingDuels] = useState<CloudDuelInvite[]>([]);
  const seenDuelIdsRef = useRef<Set<string>>(new Set());
  const [searchingGame, setSearchingGame] = useState<GameModule | 'global' | null>(null);
  const [matchedOpponent, setMatchedOpponent] = useState<MatchmakingOpponent | null>(null);
  const [sessionKey, setSessionKey] = useState(0);
  const [rouletteMode, setRouletteMode] = useState<'instant' | 'preview' | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [supportOpen, setSupportOpen] = useState(false);
  const [lastGameId, setLastGameId] = useState<string | undefined>(undefined);
  const [matchEnd, setMatchEnd] = useState<{
    result: GameResult;
    reward: MatchRewardSummary;
  } | null>(null);
  const matchStartRef = useRef<number>(Date.now());

  // Restore Supabase session on startup (respecting "Remember me")
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const remembered = window.localStorage.getItem(REMEMBER_KEY) !== 'false';
      const aliveThisTab = window.sessionStorage.getItem(SESSION_ALIVE_KEY) === '1';

      if (!remembered && !aliveThisTab) {
        await signOutCloud();
        if (!cancelled) {
          setProfile(null);
          setAuthLoading(false);
        }
        return;
      }

      const [cloudUser, lb] = await Promise.all([
        fetchCurrentCloudSession(),
        fetchCloudLeaderboard(),
      ]);

      if (cancelled) return;
      if (lb.length > 0) setCloudAccounts(lb);

      if (cloudUser) {
        window.sessionStorage.setItem(SESSION_ALIVE_KEY, '1');
        const ds = computeDailyStreak(cloudUser.accountId);
        setProfile({
          ...cloudUser,
          dayStreak: ds.dayStreak,
          lastActiveDay: ds.lastActiveDay,
          friends: loadSavedFriends(cloudUser.accountId),
        });
      } else {
        setProfile(null);
      }
      setAuthLoading(false);
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  // Sync audio settings & daily progress when profile is loaded
  useEffect(() => {
    if (!profile) return;
    sound.setEnabled(profile.soundEnabled);
    sound.setVolume(profile.soundVolume);
    sound.setPack(profile.cosmetics.soundPack);
    setDailyProgress(loadDailyProgress(profile.accountId));
  }, [profile?.accountId, profile?.soundEnabled, profile?.soundVolume, profile?.cosmetics.soundPack]);

  // Auto-sync profile updates to Supabase Cloud
  useEffect(() => {
    if (!profile) return;
    const t = window.setTimeout(() => {
      void syncProfileToCloud(profile);
    }, 400);
    return () => window.clearTimeout(t);
  }, [profile]);

  // Live presence heartbeat (Online / In Duel + game title + start timestamp)
  useEffect(() => {
    if (!profile) return;
    const gameTitle = activeGame ? activeGame.title : null;
    const startedIso = activeGame ? new Date(matchStartRef.current).toISOString() : null;
    void updateCloudPresence(profile.accountId, gameTitle, startedIso);
    const interval = window.setInterval(() => {
      void updateCloudPresence(profile.accountId, gameTitle, startedIso);
    }, 20000);
    return () => window.clearInterval(interval);
  }, [profile?.accountId, activeGame?.id]);

  // Poll Supabase for incoming real-player duel invites (every 2.5s while in Hub)
  useEffect(() => {
    if (!profile || activeGame || activeDuelInviteId) return;
    let active = true;
    const check = async () => {
      const list = await fetchPendingIncomingDuels(profile.accountId);
      if (!active) return;
      for (const inv of list) {
        if (!seenDuelIdsRef.current.has(inv.id)) {
          seenDuelIdsRef.current.add(inv.id);
          sound.rollSelect();
        }
      }
      setIncomingDuels(list);
    };
    void check();
    const interval = window.setInterval(() => void check(), 2500);
    return () => {
      active = false;
      window.clearInterval(interval);
    };
  }, [profile?.accountId, activeGame, activeDuelInviteId]);

  const updateProfile = (updater: (p: PlayerProfile) => PlayerProfile) => {
    setProfile((prev) => {
      if (!prev) return prev;
      return updater(prev);
    });
  };

  const handleAuthSignIn = async (
    email: string,
    password: string,
    rememberMe: boolean
  ): Promise<{ ok: boolean; message: string }> => {
    const res = await signInWithEmail(email, password);
    if (res.ok && res.profile) {
      window.localStorage.setItem(REMEMBER_KEY, rememberMe ? 'true' : 'false');
      window.sessionStorage.setItem(SESSION_ALIVE_KEY, '1');
      const ds = computeDailyStreak(res.profile.accountId);
      setProfile({
        ...res.profile,
        dayStreak: ds.dayStreak,
        lastActiveDay: ds.lastActiveDay,
        friends: loadSavedFriends(res.profile.accountId),
      });
      void fetchCloudLeaderboard().then(setCloudAccounts);
    }
    return { ok: res.ok, message: res.message };
  };

  const handleAuthSignUp = async (
    email: string,
    password: string,
    displayName: string,
    rememberMe: boolean
  ): Promise<{ ok: boolean; message: string }> => {
    const res = await signUpWithEmail(email, password, displayName);
    if (res.ok && res.profile) {
      window.localStorage.setItem(REMEMBER_KEY, rememberMe ? 'true' : 'false');
      window.sessionStorage.setItem(SESSION_ALIVE_KEY, '1');
      setProfile({
        ...res.profile,
        friends: [],
      });
      void fetchCloudLeaderboard().then(setCloudAccounts);
    }
    return { ok: res.ok, message: res.message };
  };

  const handleSignOut = async () => {
    if (profile) {
      await setCloudOffline(profile.accountId);
    }
    await signOutCloud();
    window.sessionStorage.removeItem(SESSION_ALIVE_KEY);
    sound.click();
    setActiveGame(null);
    setActiveDuel(null);
    setMatchEnd(null);
    setSettingsOpen(false);
    setSupportOpen(false);
    setProfile(null);
  };

  if (authLoading) {
    return (
      <div style={{ minHeight: '100vh', display: 'grid', placeItems: 'center', color: 'var(--ink-3)', fontSize: '0.9rem' }}>
        Loading ThePit...
      </div>
    );
  }

  if (!profile) {
    return <AuthGate onSignIn={handleAuthSignIn} onSignUp={handleAuthSignUp} />;
  }

  if (profile.isBanned) {
    return (
      <div className="app-container" style={{ display: 'grid', placeItems: 'center', minHeight: '90vh' }}>
        <div className="modal-card" style={{ maxWidth: 440 }}>
          <h2 style={{ margin: '0 0 8px', color: 'var(--danger)', fontFamily: 'var(--font-display)' }}>
            Account Suspended
          </h2>
          <p style={{ margin: '0 0 12px', color: 'var(--ink-2)', fontSize: '0.92rem' }}>
            {profile.banReason || 'This account has been banned by a ThePit DEV.'}
          </p>
          {profile.bannedUntil && (
            <p className="mono" style={{ fontSize: '0.8rem', color: 'var(--warning)', margin: '0 0 10px' }}>
              Suspended until: {new Date(profile.bannedUntil).toLocaleString()}
            </p>
          )}
          <p className="mono" style={{ fontSize: '0.8rem', color: 'var(--ink-3)', marginBottom: 18 }}>
            {profile.customization.displayName}{profile.tag}
          </p>
          <button type="button" className="btn btn-secondary" onClick={() => void handleSignOut()}>
            Sign Out
          </button>
        </div>
      </div>
    );
  }

  const handleToggleSound = () => {
    updateProfile((p) => {
      const enabled = !p.soundEnabled;
      sound.setEnabled(enabled);
      if (enabled) sound.click();
      return { ...p, soundEnabled: enabled };
    });
  };

  const handleChangeVolume = (vol: number) => {
    sound.setVolume(vol);
    updateProfile((p) => ({ ...p, soundVolume: vol }));
  };

  const handleChangeTurnTimer = (sec: number) => {
    updateProfile((p) => ({ ...p, turnTimerSec: sec }));
  };

  const handleUpdateCustomization = (patch: Partial<ProfileCustomization>) => {
    updateProfile((p) => ({
      ...p,
      customization: { ...p.customization, ...patch },
    }));
  };

  const handleUpdateCosmetics = (patch: Partial<CosmeticPreferences>) => {
    updateProfile((p) => ({
      ...p,
      cosmetics: { ...p.cosmetics, ...patch },
    }));
  };

  const handlePurchaseSupporterPack = () => {
    updateProfile((p) => unlockSupporterPack(p));
  };

  const handleResetAccount = () => {
    updateProfile((p) => {
      const fresh = createAccountProfile(
        p.customization.displayName,
        'email',
        p.email,
        p.accountId
      );
      fresh.tag = p.tag;
      fresh.role = p.role;
      fresh.supporterUnlocked = p.supporterUnlocked;
      fresh.redeemedCodes = p.redeemedCodes;
      fresh.customization = p.customization;
      fresh.cosmetics = p.cosmetics;
      fresh.friends = p.friends;
      return fresh;
    });
  };

  const handleAddFriend = (friend: FriendEntry) => {
    updateProfile((p) => {
      const nextFriends = [friend, ...p.friends];
      saveFriends(p.accountId, nextFriends);
      return { ...p, friends: nextFriends };
    });
  };

  const handleRemoveFriend = (friendId: string) => {
    updateProfile((p) => {
      const nextFriends = p.friends.filter((f) => f.id !== friendId);
      saveFriends(p.accountId, nextFriends);
      return { ...p, friends: nextFriends };
    });
  };

  const handleRedeemCode = (rawCode: string): { ok: boolean; message: string } => {
    const res = redeemCodeForProfile(profile, rawCode);
    if (res.ok) {
      setProfile(res.profile);
      if (rawCode.trim().toUpperCase() === 'PIT-DEV-9X4K-7Q2M-2026') {
        void claimCloudDevRole(rawCode.trim().toUpperCase());
      }
    }
    return { ok: res.ok, message: res.message };
  };

  const handleSubmitBug = (category: string, message: string) => {
    const entry: BugReportEntry = {
      id: `bug-${Date.now()}`,
      category,
      message,
      timestamp: Date.now(),
      context: `ThePit · ${profile.customization.displayName}${profile.tag} · ${profile.elo} ELO · ${activeGame?.title || 'Launcher'}`,
    };
    setBugReports((prev) => {
      const next = [entry, ...prev].slice(0, 25);
      try {
        window.localStorage.setItem(BUGS_KEY, JSON.stringify(next));
      } catch {
        // Ignore
      }
      return next;
    });
  };

  const launchGame = (
    game: GameModule,
    duel: ActiveDuelConfig | null = null,
    opponent: MatchmakingOpponent | null = null,
    roomId?: string,
    isDaily = false,
    nextRematchCount = 0
  ) => {
    const opp = duel
      ? {
          id: duel.friend.id,
          displayName: duel.friend.displayName,
          tag: duel.friend.tag,
          elo: duel.friend.elo,
        }
      : opponent;

    if (!opp) return;

    const finalRoom = duel
      ? `${duel.roomId}-g${duel.currentIndex}${nextRematchCount > 0 ? `-rm${nextRematchCount}` : ''}`
      : roomId || `pit-${Date.now()}`;

    const isBot = opp.id === 'bot-pit-001';
    const pvpCtx = buildPvpContext({
      roomId: finalRoom,
      gameId: game.id,
      myId: profile.accountId,
      myName: profile.customization.displayName,
      opponentId: opp.id,
      opponentName: opp.displayName,
      opponentTag: opp.tag,
      opponentElo: opp.elo,
      isBot,
    });

    matchStartRef.current = Date.now();
    runWithViewTransition(() => {
      setRouletteMode(null);
      setSearchingGame(null);
      setPendingBanPhase(null);
      setMatchEnd(null);
      setActiveDuel(duel);
      setMatchedOpponent(opponent);
      setActivePvp(pvpCtx);
      setActiveMatchIsDaily(isDaily);
      setRematchCount(nextRematchCount);
      setActiveGame(game);
      setLastGameId(game.id);
      setSessionKey((k) => k + 1);
    });
  };

  const startMatchmaking = (game: GameModule) => {
    setRouletteMode(null);
    setMatchEnd(null);
    setSearchingGame(game);
  };

  const handleStartDuel = (duel: ActiveDuelConfig) => {
    setActiveDuelInviteId(null);
    launchGame(duel.gamesQueue[duel.currentIndex], duel, null);
  };

  const handleAcceptIncomingDuel = async (invite: CloudDuelInvite) => {
    sound.rollSelect();
    await updateCloudDuelInvite(invite.id, { status: 'lobby' });
    setIncomingDuels((prev) => prev.filter((i) => i.id !== invite.id));
    setActiveDuelInviteId(invite.id);
  };

  const handleDeclineIncomingDuel = async (inviteId: string) => {
    sound.click();
    await updateCloudDuelInvite(inviteId, { status: 'declined' });
    setIncomingDuels((prev) => prev.filter((i) => i.id !== inviteId));
  };

  const handleGameFinish = (result: GameResult, eloPenaltyMultiplier = 1) => {
    if (!activeGame || matchEnd) return;

    if (result.outcome === 'win') sound.win();
    else if (result.outcome === 'loss') sound.lose();
    else sound.draw();

    const durationSec = Math.max(1, Math.round((Date.now() - matchStartRef.current) / 1000));

    let nextDuel = activeDuel;
    if (activeDuel) {
      nextDuel = {
        ...activeDuel,
        playerScore: activeDuel.playerScore + (result.outcome === 'win' ? 1 : 0),
        friendScore: activeDuel.friendScore + (result.outcome === 'loss' ? 1 : 0),
      };
      setActiveDuel(nextDuel);
    }

    const { profile: updated, reward } = applyMatchResult(profile, {
      gameId: activeGame.id,
      gameTitle: activeGame.title,
      outcome: result.outcome,
      reason: activeMatchIsDaily ? `[Daily Play · XP Only] ${result.reason}` : result.reason,
      opponentName: activeDuel
        ? activeDuel.friend.displayName
        : matchedOpponent
        ? matchedOpponent.displayName
        : 'Opponent',
      opponentElo: activeDuel
        ? activeDuel.friend.elo
        : matchedOpponent
        ? matchedOpponent.elo
        : undefined,
      duelMode: activeDuel?.mode,
      durationSec,
      isFriendDuel: Boolean(activeDuel),
      isDailyMatch: activeMatchIsDaily,
      isBotMatch: Boolean(activePvp?.isBot),
      eloPenaltyMultiplier,
    });

    if (activeMatchIsDaily) {
      const { state: nextDaily } = markDailyGameDone(profile.accountId, activeGame.id);
      setDailyProgress(nextDaily);
    }

    setProfile(updated);
    setMatchEnd({ result, reward });
  };

  const handleSimulateMatch = (kind: 'win' | 'loss' | 'levelup') => {
    const sampleGame = activeGame || GAMES[0];
    if (kind === 'levelup') {
      sound.win();
      updateProfile((p) => ({
        ...p,
        level: p.level + 1,
        xp: 0,
      }));
      return;
    }

    const outcome = kind === 'win' ? 'win' : 'loss';
    if (outcome === 'win') sound.win();
    else sound.lose();

    const higherFriend = profile.friends.find((f) => f.elo > profile.elo);
    const { profile: updated, reward } = applyMatchResult(profile, {
      gameId: sampleGame.id,
      gameTitle: sampleGame.title,
      outcome,
      reason: outcome === 'win' ? 'Simulated victory (Test).' : 'Simulated defeat (Test).',
      opponentName: higherFriend ? higherFriend.displayName : 'Pit AI',
      opponentElo: higherFriend ? higherFriend.elo : undefined,
      isFriendDuel: Boolean(higherFriend),
      durationSec: 28,
    });
    setProfile(updated);
    setSettingsOpen(false);
    setActiveGame(sampleGame);
    setMatchEnd({
      result: {
        outcome,
        reason: outcome === 'win' ? 'Simulated victory (Test).' : 'Simulated defeat (Test).',
      },
      reward,
    });
  };

  const handleForfeit = () => {
    if (activePvp) {
      void reportPvpForfeit(activePvp, `${profile.customization.displayName} forfeited the match.`);
    }
    // Honorable surrender: reduced ELO penalty (65% of full loss)
    handleGameFinish({ outcome: 'loss', reason: 'Forfeited match (reduced ELO penalty).' }, 0.65);
  };

  const handleLeaveMidMatch = () => {
    if (activePvp) {
      void reportPvpForfeit(activePvp, `${profile.customization.displayName} abandoned the match.`);
    }
    // Abandoning mid-match counts as a full ELO loss (100%)
    handleGameFinish({ outcome: 'loss', reason: 'Abandoned match (full ELO loss).' }, 1.0);
  };

  const handleSelfCloudUpdated = (row: CloudProfileRow) => {
    setProfile((prev) => (prev ? rowToPlayerProfile(row, prev) : prev));
    void fetchCloudLeaderboard().then(setCloudAccounts);
  };

  const handleBackToHub = () => {
    sound.click();
    runWithViewTransition(() => {
      setMatchEnd(null);
      setActiveGame(null);
      setActivePvp(null);
      setActiveDuel(null);
      setMatchedOpponent(null);
      setSearchingGame(null);
    });
    void fetchCloudLeaderboard().then(setCloudAccounts);
  };

  const handleNextRandom = () => {
    sound.click();
    setMatchEnd(null);
    setActiveGame(null);
    setActivePvp(null);
    setActiveDuel(null);
    setSearchingGame('global');
  };

  const handleAcceptRematch = () => {
    if (!activeGame || !activePvp || rematchCount >= 1) return;
    sound.rollSelect();
    const opp: MatchmakingOpponent = {
      id: activePvp.opponentId,
      displayName: activePvp.opponentName,
      tag: activePvp.opponentTag,
      elo: activePvp.opponentElo,
    };
    launchGame(
      activeGame,
      activeDuel ? { ...activeDuel, playerScore: 0, friendScore: 0, currentIndex: 0 } : null,
      activeDuel ? null : opp,
      `${activePvp.roomId}-rm1`,
      activeMatchIsDaily,
      rematchCount + 1
    );
  };

  const handleNextBo3Game = () => {
    if (!activeDuel) return;
    const nextIdx = activeDuel.currentIndex + 1;
    const nextGame = activeDuel.gamesQueue[nextIdx];
    if (!nextGame) return;
    sound.click();
    launchGame(nextGame, { ...activeDuel, currentIndex: nextIdx });
  };

  return (
    <div
      data-board-skin={profile.cosmetics.boardSkin}
      data-card-deck={profile.cosmetics.cardDeck}
      data-tile-set={profile.cosmetics.tileSet}
      data-uno-skin={profile.cosmetics.unoSkin || 'classic'}
    >
      {activeGame && activePvp ? (
        <div key={`game-${activeGame.id}-${sessionKey}`} className="view-slide-in">
          <GameShell
            game={activeGame}
            roomId={activePvp.roomId}
            profile={profile}
            activeDuel={activeDuel}
            matchedOpponent={matchedOpponent}
            matchFinished={matchEnd !== null}
            onToggleSound={handleToggleSound}
            onOpenSettings={() => setSettingsOpen(true)}
            onForfeit={handleForfeit}
            onLeaveMatch={handleLeaveMidMatch}
            onExitToLobby={handleBackToHub}
          >
            <activeGame.Component
              key={`${activeGame.id}-${sessionKey}`}
              onFinish={handleGameFinish}
              soundEnabled={profile.soundEnabled}
              pvp={activePvp}
            />
          </GameShell>
        </div>
      ) : (
        <div key="hub-view" className="view-slide-back">
          <Hub
            profile={profile}
            allAccounts={[profile]}
            cloudAccounts={cloudAccounts}
            dailyProgress={dailyProgress}
            onLaunchGame={(g) => startMatchmaking(g)}
            onMatchReady={(game, opponent, roomId, isDaily) => {
              if (isDaily) {
                launchGame(game, null, opponent, roomId, true, 0);
              } else {
                setPendingBanPhase({ roomId, opponent });
              }
            }}
            onStartDuel={handleStartDuel}
            onOpenDuelLobby={(inviteId) => setActiveDuelInviteId(inviteId)}
            onAddFriend={handleAddFriend}
            onRemoveFriend={handleRemoveFriend}
            onToggleSound={handleToggleSound}
            onOpenSettings={() => {
              sound.click();
              setSettingsOpen(true);
            }}
            onOpenSupport={() => {
              sound.click();
              setSupportOpen(true);
            }}
            onUpdateCustomization={handleUpdateCustomization}
            onUpdateCosmetics={handleUpdateCosmetics}
            onSelfCloudUpdated={handleSelfCloudUpdated}
          />
        </div>
      )}

      {rouletteMode && (
        <RouletteModal
          mode={rouletteMode}
          excludeGameId={lastGameId}
          onLaunch={(g) => startMatchmaking(g)}
          onCancel={() => setRouletteMode(null)}
        />
      )}

      {searchingGame && (
        <MatchmakingModal
          game={searchingGame === 'global' ? null : searchingGame}
          profile={profile}
          onMatched={(opponent, roomId) => {
            setSearchingGame(null);
            if (searchingGame === 'global') {
              setPendingBanPhase({ roomId, opponent });
            } else {
              launchGame(searchingGame, null, opponent, roomId, false, 0);
            }
          }}
          onCancel={() => setSearchingGame(null)}
        />
      )}

      {activeDuelInviteId && (
        <DuelLobbyModal
          inviteId={activeDuelInviteId}
          profile={profile}
          onStartDuel={handleStartDuel}
          onClose={() => setActiveDuelInviteId(null)}
        />
      )}

      {/* Floating Incoming Duel Notification Banner */}
      {!activeGame && !activeDuelInviteId && incomingDuels.length > 0 && (
        <div
          style={{
            position: 'fixed',
            top: 20,
            right: 20,
            zIndex: 1200,
            display: 'flex',
            flexDirection: 'column',
            gap: 10,
            maxWidth: 380,
            width: 'calc(100vw - 32px)',
          }}
        >
          {incomingDuels.map((inv) => (
            <div
              key={inv.id}
              className="editorial-card"
              style={{
                padding: '16px 18px',
                borderColor: 'var(--accent)',
                boxShadow: '0 12px 32px rgba(0, 0, 0, 0.55)',
                background: 'var(--surface)',
              }}
            >
              <div style={{ fontSize: '0.72rem', color: 'var(--accent)', fontWeight: 800, letterSpacing: '0.06em', textTransform: 'uppercase' }}>
                ⚔️ Incoming 1v1 Duel Challenge
              </div>
              <div style={{ fontWeight: 800, fontSize: '1rem', marginTop: 4 }}>
                {inv.sender?.displayName || 'Friend'}{' '}
                <span className="mono" style={{ fontSize: '0.82rem', color: 'var(--accent)' }}>
                  {inv.sender?.tag || ''}
                </span>
              </div>
              <div style={{ fontSize: '0.82rem', color: 'var(--ink-2)', marginTop: 2, marginBottom: 12 }}>
                Mode: <strong style={{ textTransform: 'uppercase' }}>{inv.mode}</strong> ·{' '}
                <span className="mono">{inv.sender?.elo ?? 1000} ELO</span>
              </div>
              <div style={{ display: 'flex', gap: 8 }}>
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  style={{ flex: 1 }}
                  onClick={() => void handleAcceptIncomingDuel(inv)}
                >
                  Accept &amp; Ready
                </button>
                <button
                  type="button"
                  className="btn btn-danger btn-sm"
                  onClick={() => void handleDeclineIncomingDuel(inv.id)}
                >
                  Decline
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {pendingBanPhase && (
        <MatchBanModal
          roomId={pendingBanPhase.roomId}
          profile={profile}
          opponent={pendingBanPhase.opponent}
          onResolved={(resolvedGame) =>
            launchGame(resolvedGame, null, pendingBanPhase.opponent, pendingBanPhase.roomId, false, 0)
          }
        />
      )}

      {activeGame && activePvp && matchEnd && (
        <MatchSummaryModal
          profile={profile}
          game={activeGame}
          roomId={activePvp.roomId}
          rematchCount={rematchCount}
          result={matchEnd.result}
          reward={matchEnd.reward}
          activeDuel={activeDuel}
          onNextBo3Game={handleNextBo3Game}
          onNextRandom={handleNextRandom}
          onAcceptRematch={handleAcceptRematch}
          onBackToHub={handleBackToHub}
        />
      )}

      {settingsOpen && (
        <SettingsModal
          profile={profile}
          bugReports={bugReports}
          onClose={() => setSettingsOpen(false)}
          onToggleSound={handleToggleSound}
          onChangeVolume={handleChangeVolume}
          onChangeTurnTimer={handleChangeTurnTimer}
          onCloudSignOut={handleSignOut}
          onRedeemCode={handleRedeemCode}
          onSubmitBug={handleSubmitBug}
          onSimulateMatch={handleSimulateMatch}
          onResetAccount={handleResetAccount}
        />
      )}

      {supportOpen && (
        <SupportModal
          profile={profile}
          onClose={() => setSupportOpen(false)}
          onPurchaseSupporterPack={handlePurchaseSupporterPack}
          onRedeemCode={handleRedeemCode}
        />
      )}
    </div>
  );
};
