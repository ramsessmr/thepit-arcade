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
import {
  buildPvpContext,
  checkLiveMatchStatus,
  clearActiveMatchSession,
  loadActiveMatchSession,
  type PersistedMatchSession,
  type PvpContext,
  reportPvpForfeit,
  saveActiveMatchSession,
} from './core/pvp';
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
import { PartyLobbyModal } from './components/PartyLobbyModal';
import { PartyGameArena } from './components/PartyGameArena';
import {
  declinePartyInvite,
  fetchIncomingPartyInvites,
  fetchPartyLobby,
  joinPartyLobby,
  type PartyLobbyRow,
} from './core/party';
import { MatchSummaryModal } from './components/MatchSummaryModal';
import { SettingsModal } from './components/SettingsModal';
import { SupportModal } from './components/SupportModal';
import type { ActiveDuelConfig } from './components/FriendsView';

const REMEMBER_KEY = 'thepit_remember_me';
const SESSION_ALIVE_KEY = 'thepit_session_alive';
const BUGS_KEY = 'thepit_bug_reports_v1';
const FRIENDS_PREFIX = 'thepit_friends_';
const ACTIVE_PARTY_PREFIX = 'thepit_active_party_v1:';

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
  const [activePartyLobbyId, setActivePartyLobbyId] = useState<string | null>(null);
  const [activePartyMatch, setActivePartyMatch] = useState<PartyLobbyRow | null>(null);
  const [incomingPartyInvites, setIncomingPartyInvites] = useState<PartyLobbyRow[]>([]);
  const seenPartyIdsRef = useRef<Set<string>>(new Set());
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
  const [pendingLeave, setPendingLeave] = useState<{
    session: PersistedMatchSession;
    secondsLeft: number;
  } | null>(null);
  const [abandonNotice, setAbandonNotice] = useState<string | null>(null);
  const matchStartRef = useRef<number>(Date.now());
  const restoredMatchRef = useRef<string | null>(null);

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

  // Persist active Party Lobby / Party Match ID so page refresh jumps right back in
  useEffect(() => {
    if (!profile) return;
    const currentId = activePartyMatch?.id || activePartyLobbyId;
    try {
      if (currentId) {
        window.localStorage.setItem(`${ACTIVE_PARTY_PREFIX}${profile.accountId}`, currentId);
      }
    } catch {
      // Ignore
    }
  }, [profile?.accountId, activePartyLobbyId, activePartyMatch?.id]);

  // Auto-restore active match OR active 2-4P Party after page refresh
  useEffect(() => {
    if (!profile || restoredMatchRef.current === profile.accountId) return;
    restoredMatchRef.current = profile.accountId;

    // Check active 2-4P Party first
    let savedPartyId: string | null = null;
    try {
      savedPartyId = window.localStorage.getItem(`${ACTIVE_PARTY_PREFIX}${profile.accountId}`);
    } catch {
      savedPartyId = null;
    }
    if (savedPartyId) {
      let partyCancelled = false;
      void fetchPartyLobby(savedPartyId).then((lobby) => {
        if (partyCancelled) return;
        const amSeated = lobby?.players.some((p) => p.id === profile.accountId);
        if (lobby && amSeated && lobby.status === 'playing') {
          setActivePartyMatch(lobby);
        } else if (lobby && amSeated && lobby.status === 'lobby') {
          setActivePartyLobbyId(lobby.id);
        } else {
          try {
            window.localStorage.removeItem(`${ACTIVE_PARTY_PREFIX}${profile.accountId}`);
          } catch {
            // Ignore
          }
        }
      });
      return () => {
        partyCancelled = true;
      };
    }

    const saved = loadActiveMatchSession(profile.accountId);
    if (!saved) return;

    const gameObj = GAMES.find((g) => g.id === saved.gameId);
    if (!gameObj) {
      clearActiveMatchSession(profile.accountId);
      return;
    }

    // Case 1: Player clicked Leave Match (10s grace window)
    if (saved.leftAt) {
      const elapsedSec = Math.floor((Date.now() - saved.leftAt) / 1000);
      const rem = 10 - elapsedSec;
      if (rem > 0) {
        setPendingLeave({ session: saved, secondsLeft: rem });
      } else {
        // 10s expired while page was refreshed -> finalize abandon loss
        clearActiveMatchSession(profile.accountId);
        const pvpCtx = buildPvpContext({
          roomId: saved.roomId,
          gameId: saved.gameId,
          myId: profile.accountId,
          myName: profile.customization.displayName,
          opponentId: saved.opponent.id,
          opponentName: saved.opponent.displayName,
          opponentTag: saved.opponent.tag,
          opponentElo: saved.opponent.elo,
          isBot: saved.isBot,
        });
        void reportPvpForfeit(pvpCtx, `${profile.customization.displayName} left the match and did not reconnect within 10s.`);
        const { profile: updated } = applyMatchResult(profile, {
          gameId: gameObj.id,
          gameTitle: gameObj.title,
          outcome: 'loss',
          reason: 'Abandoned match (failed to reconnect within 10s).',
          opponentName: saved.opponent.displayName,
          opponentElo: saved.opponent.elo,
          durationSec: Math.max(1, Math.round((Date.now() - saved.startedAt) / 1000)),
          isDailyMatch: saved.isDaily,
          isBotMatch: Boolean(saved.isBot),
          eloPenaltyMultiplier: 1.0,
        });
        setProfile(updated);
        setAbandonNotice(`You did not reconnect to ${gameObj.title} within 10s — match counted as a loss.`);
      }
      return;
    }

    // Case 2: Page Refresh (F5) or Alt+F4 reopen -> verify live match is still active & jump straight back in!
    let cancelled = false;
    (async () => {
      if (!saved.isBot) {
        const live = await checkLiveMatchStatus(saved.roomId);
        if (cancelled) return;
        if (live.status === 'finished' || live.status === 'missing') {
          clearActiveMatchSession(profile.accountId);
          return;
        }
      }
      if (cancelled) return;
      const pvpCtx = buildPvpContext({
        roomId: saved.roomId,
        gameId: gameObj.id,
        myId: profile.accountId,
        myName: profile.customization.displayName,
        opponentId: saved.opponent.id,
        opponentName: saved.opponent.displayName,
        opponentTag: saved.opponent.tag,
        opponentElo: saved.opponent.elo,
        isBot: saved.isBot,
      });
      matchStartRef.current = saved.startedAt;
      setMatchedOpponent(saved.opponent);
      setActivePvp(pvpCtx);
      setActiveMatchIsDaily(saved.isDaily);
      setRematchCount(saved.rematchCount);
      setActiveGame(gameObj);
      setLastGameId(gameObj.id);
      setSessionKey((k) => k + 1);
    })();

    return () => {
      cancelled = true;
    };
  }, [profile?.accountId]);

  // 10-second live countdown when user clicked Leave Match
  useEffect(() => {
    if (!pendingLeave || !profile) return;
    const id = window.setInterval(() => {
      const elapsed = Math.floor((Date.now() - (pendingLeave.session.leftAt || Date.now())) / 1000);
      const rem = Math.max(0, 10 - elapsed);
      if (rem <= 0) {
        window.clearInterval(id);
        const sess = pendingLeave.session;
        setPendingLeave(null);
        clearActiveMatchSession(profile.accountId);
        const gameObj = GAMES.find((g) => g.id === sess.gameId);
        const pvpCtx = buildPvpContext({
          roomId: sess.roomId,
          gameId: sess.gameId,
          myId: profile.accountId,
          myName: profile.customization.displayName,
          opponentId: sess.opponent.id,
          opponentName: sess.opponent.displayName,
          opponentTag: sess.opponent.tag,
          opponentElo: sess.opponent.elo,
          isBot: sess.isBot,
        });
        void reportPvpForfeit(
          pvpCtx,
          `${profile.customization.displayName} left the match and did not reconnect within 10s.`
        );
        sound.lose();
        const { profile: updated, reward } = applyMatchResult(profile, {
          gameId: sess.gameId,
          gameTitle: gameObj?.title || sess.gameId,
          outcome: 'loss',
          reason: 'Abandoned match (did not reconnect within 10s).',
          opponentName: sess.opponent.displayName,
          opponentElo: sess.opponent.elo,
          durationSec: Math.max(1, Math.round((Date.now() - sess.startedAt) / 1000)),
          isDailyMatch: sess.isDaily,
          isBotMatch: Boolean(sess.isBot),
          eloPenaltyMultiplier: 1.0,
        });
        setProfile(updated);
        setAbandonNotice(
          `Reconnect window expired for ${gameObj?.title || 'match'} vs ${sess.opponent.displayName} (${reward.eloDelta} ELO).`
        );
      } else {
        setPendingLeave((prev) => (prev ? { ...prev, secondsLeft: rem } : null));
      }
    }, 300);
    return () => window.clearInterval(id);
  }, [pendingLeave?.session.roomId, pendingLeave?.session.leftAt, profile?.accountId]);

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

  // Poll Supabase for incoming real-player duel & party invites (every 2.5s while in Hub)
  useEffect(() => {
    if (!profile || activeGame || activePartyMatch || activeDuelInviteId || activePartyLobbyId) return;
    let active = true;
    const check = async () => {
      const [list, partyList] = await Promise.all([
        fetchPendingIncomingDuels(profile.accountId),
        fetchIncomingPartyInvites(profile.accountId),
      ]);
      if (!active) return;
      for (const inv of list) {
        if (!seenDuelIdsRef.current.has(inv.id)) {
          seenDuelIdsRef.current.add(inv.id);
          sound.rollSelect();
        }
      }
      for (const pinv of partyList) {
        if (!seenPartyIdsRef.current.has(pinv.id)) {
          seenPartyIdsRef.current.add(pinv.id);
          sound.rollSelect();
        }
      }
      setIncomingDuels(list);
      setIncomingPartyInvites(partyList);
    };
    void check();
    const interval = window.setInterval(() => void check(), 2500);
    return () => {
      active = false;
      window.clearInterval(interval);
    };
  }, [profile?.accountId, activeGame, activePartyMatch, activeDuelInviteId, activePartyLobbyId]);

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
      clearActiveMatchSession(profile.accountId);
      try {
        window.localStorage.removeItem(`${ACTIVE_PARTY_PREFIX}${profile.accountId}`);
      } catch {
        // Ignore
      }
      await setCloudOffline(profile.accountId);
    }
    await signOutCloud();
    window.sessionStorage.removeItem(SESSION_ALIVE_KEY);
    sound.click();
    setPendingLeave(null);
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
    saveActiveMatchSession(profile.accountId, {
      gameId: game.id,
      roomId: finalRoom,
      opponent: opp,
      isDaily,
      rematchCount: nextRematchCount,
      startedAt: matchStartRef.current,
      isBot,
    });
    setPendingLeave(null);
    setAbandonNotice(null);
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
    if (invite.mode === 'single' && invite.senderGameId) {
      // Single Match: sender already chose the game -> receiver's Accept starts immediately!
      await updateCloudDuelInvite(invite.id, {
        status: 'started',
        senderReady: true,
        receiverReady: true,
        receiverGameId: invite.senderGameId,
        finalGames: [invite.senderGameId],
      });
    } else {
      await updateCloudDuelInvite(invite.id, { status: 'lobby' });
    }
    setIncomingDuels((prev) => prev.filter((i) => i.id !== invite.id));
    setActiveDuelInviteId(invite.id);
  };

  const handleDeclineIncomingDuel = async (inviteId: string) => {
    sound.click();
    await updateCloudDuelInvite(inviteId, { status: 'declined' });
    setIncomingDuels((prev) => prev.filter((i) => i.id !== inviteId));
  };

  const handleJoinIncomingParty = async (lobby: PartyLobbyRow) => {
    sound.rollSelect();
    const joined = await joinPartyLobby(lobby.id, profile);
    setIncomingPartyInvites((prev) => prev.filter((p) => p.id !== lobby.id));
    if (joined) {
      setActivePartyLobbyId(joined.id);
    }
  };

  const handleDeclineIncomingParty = async (lobbyId: string) => {
    sound.click();
    await declinePartyInvite(lobbyId, profile.accountId);
    setIncomingPartyInvites((prev) => prev.filter((p) => p.id !== lobbyId));
  };

  const handleGameFinish = (result: GameResult, eloPenaltyMultiplier = 1) => {
    if (!activeGame || matchEnd) return;
    clearActiveMatchSession(profile.accountId);
    setPendingLeave(null);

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
    if (!activeGame || !activePvp) return;
    sound.click();
    const opp = {
      id: activePvp.opponentId,
      displayName: activePvp.opponentName,
      tag: activePvp.opponentTag,
      elo: activePvp.opponentElo,
    };
    const leftAt = Date.now();
    const session: PersistedMatchSession = {
      gameId: activeGame.id,
      roomId: activePvp.roomId,
      opponent: opp,
      isDaily: activeMatchIsDaily,
      rematchCount,
      startedAt: matchStartRef.current,
      isBot: Boolean(activePvp.isBot),
      leftAt,
    };
    saveActiveMatchSession(profile.accountId, session);
    setPendingLeave({ session, secondsLeft: 10 });
    runWithViewTransition(() => {
      setMatchEnd(null);
      setActiveGame(null);
      setActivePvp(null);
    });
  };

  const handleReconnectPendingLeave = () => {
    if (!pendingLeave) return;
    const sess = pendingLeave.session;
    const gameObj = GAMES.find((g) => g.id === sess.gameId);
    if (!gameObj) return;
    sound.rollSelect();
    const cleanedSession: PersistedMatchSession = { ...sess, leftAt: undefined };
    saveActiveMatchSession(profile.accountId, cleanedSession);
    const pvpCtx = buildPvpContext({
      roomId: sess.roomId,
      gameId: gameObj.id,
      myId: profile.accountId,
      myName: profile.customization.displayName,
      opponentId: sess.opponent.id,
      opponentName: sess.opponent.displayName,
      opponentTag: sess.opponent.tag,
      opponentElo: sess.opponent.elo,
      isBot: sess.isBot,
    });
    matchStartRef.current = sess.startedAt;
    setPendingLeave(null);
    runWithViewTransition(() => {
      setMatchedOpponent(sess.opponent);
      setActivePvp(pvpCtx);
      setActiveMatchIsDaily(sess.isDaily);
      setRematchCount(sess.rematchCount);
      setActiveGame(gameObj);
      setSessionKey((k) => k + 1);
    });
  };

  const handleDismissPendingLeave = () => {
    if (!pendingLeave) return;
    sound.click();
    const sess = pendingLeave.session;
    setPendingLeave(null);
    clearActiveMatchSession(profile.accountId);
    const gameObj = GAMES.find((g) => g.id === sess.gameId);
    const pvpCtx = buildPvpContext({
      roomId: sess.roomId,
      gameId: sess.gameId,
      myId: profile.accountId,
      myName: profile.customization.displayName,
      opponentId: sess.opponent.id,
      opponentName: sess.opponent.displayName,
      opponentTag: sess.opponent.tag,
      opponentElo: sess.opponent.elo,
      isBot: sess.isBot,
    });
    void reportPvpForfeit(
      pvpCtx,
      `${profile.customization.displayName} abandoned the match.`
    );
    const { profile: updated } = applyMatchResult(profile, {
      gameId: sess.gameId,
      gameTitle: gameObj?.title || sess.gameId,
      outcome: 'loss',
      reason: 'Abandoned match (dismissed reconnect).',
      opponentName: sess.opponent.displayName,
      opponentElo: sess.opponent.elo,
      durationSec: Math.max(1, Math.round((Date.now() - sess.startedAt) / 1000)),
      isDailyMatch: sess.isDaily,
      isBotMatch: Boolean(sess.isBot),
      eloPenaltyMultiplier: 1.0,
    });
    setProfile(updated);
  };

  const handleOpponentAbandoned = () => {
    if (!activePvp) return;
    handleGameFinish({
      outcome: 'win',
      reason: `${activePvp.opponentName} disconnected for 10 seconds — automatic victory!`,
    });
  };

  const handleSelfCloudUpdated = (row: CloudProfileRow) => {
    setProfile((prev) => (prev ? rowToPlayerProfile(row, prev) : prev));
    void fetchCloudLeaderboard().then(setCloudAccounts);
  };

  const handleBackToHub = () => {
    sound.click();
    clearActiveMatchSession(profile.accountId);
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
      {activePartyMatch ? (
        <div key={`party-${activePartyMatch.id}`} className="view-slide-in">
          <PartyGameArena
            initialLobby={activePartyMatch}
            profile={profile}
            onToggleSound={handleToggleSound}
            onBackToLobby={(lobbyId) => {
              setActivePartyMatch(null);
              setActivePartyLobbyId(lobbyId);
            }}
            onExitToHub={(xpReward) => {
              if (xpReward > 0) {
                updateProfile((p) => ({ ...p, xp: p.xp + xpReward }));
              }
              try {
                window.localStorage.removeItem(`${ACTIVE_PARTY_PREFIX}${profile.accountId}`);
              } catch {
                // Ignore
              }
              setActivePartyMatch(null);
              setActivePartyLobbyId(null);
            }}
          />
        </div>
      ) : activeGame && activePvp ? (
        <div key={`game-${activeGame.id}-${sessionKey}`} className="view-slide-in">
          <GameShell
            game={activeGame}
            roomId={activePvp.roomId}
            pvp={activePvp}
            profile={profile}
            activeDuel={activeDuel}
            matchedOpponent={matchedOpponent}
            matchFinished={matchEnd !== null}
            onToggleSound={handleToggleSound}
            onOpenSettings={() => setSettingsOpen(true)}
            onForfeit={handleForfeit}
            onLeaveMatch={handleLeaveMidMatch}
            onOpponentAbandoned={handleOpponentAbandoned}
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
            onOpenPartyLobby={(lobbyId) => setActivePartyLobbyId(lobbyId)}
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

      {activePartyLobbyId && !activePartyMatch && (
        <PartyLobbyModal
          lobbyId={activePartyLobbyId}
          profile={profile}
          onStartPartyGame={(lobby) => {
            setActivePartyLobbyId(null);
            setActivePartyMatch(lobby);
          }}
          onClose={() => {
            try {
              window.localStorage.removeItem(`${ACTIVE_PARTY_PREFIX}${profile.accountId}`);
            } catch {
              // Ignore
            }
            setActivePartyLobbyId(null);
          }}
        />
      )}

      {/* Floating Incoming Party Invites (2–4 Players) */}
      {!activeGame && !activePartyMatch && !activePartyLobbyId && incomingPartyInvites.length > 0 && (
        <div
          style={{
            position: 'fixed',
            bottom: 20,
            right: 20,
            zIndex: 1250,
            display: 'flex',
            flexDirection: 'column',
            gap: 10,
            maxWidth: 380,
            width: 'calc(100vw - 32px)',
          }}
        >
          {incomingPartyInvites.map((pinv) => {
            const hostPlayer = pinv.players.find((p) => p.id === pinv.host_id) || pinv.players[0];
            return (
              <div
                key={pinv.id}
                className="editorial-card"
                style={{
                  padding: '16px 18px',
                  borderColor: 'var(--accent)',
                  boxShadow: '0 12px 32px rgba(0, 0, 0, 0.55)',
                  background: 'var(--surface)',
                }}
              >
                <div style={{ fontSize: '0.72rem', color: 'var(--accent)', fontWeight: 800, letterSpacing: '0.06em', textTransform: 'uppercase' }}>
                  🎉 Friendly Party Invite (2–4P · 0 ELO)
                </div>
                <div style={{ fontWeight: 800, fontSize: '1rem', marginTop: 4 }}>
                  {hostPlayer?.displayName || 'Friend'}{' '}
                  <span className="mono" style={{ fontSize: '0.82rem', color: 'var(--accent)' }}>
                    {hostPlayer?.tag || ''}
                  </span>
                </div>
                <div style={{ fontSize: '0.82rem', color: 'var(--ink-2)', marginTop: 2, marginBottom: 12 }}>
                  Game: <strong>{pinv.game_id === 'blackjack' ? '🃏 Blackjack (2–4P)' : '🎴 UNO (2–4P)'}</strong> ·{' '}
                  {pinv.players.length}/4 players in lobby
                </div>
                <div style={{ display: 'flex', gap: 8 }}>
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    style={{ flex: 1 }}
                    onClick={() => void handleJoinIncomingParty(pinv)}
                  >
                    Join Party
                  </button>
                  <button
                    type="button"
                    className="btn btn-danger btn-sm"
                    onClick={() => void handleDeclineIncomingParty(pinv.id)}
                  >
                    Decline
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Floating 10-Second Reconnect Grace Banner (after clicking Leave Match) */}
      {!activeGame && pendingLeave && (
        <div
          style={{
            position: 'fixed',
            top: 20,
            left: '50%',
            transform: 'translateX(-50%)',
            zIndex: 1350,
            width: 'min(540px, calc(100vw - 24px))',
            padding: '14px 18px',
            borderRadius: 14,
            background: '#16181F',
            border: '2px solid #FACC15',
            boxShadow: '0 16px 40px rgba(0, 0, 0, 0.65)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 14,
            flexWrap: 'wrap',
          }}
        >
          <div>
            <div style={{ fontSize: '0.72rem', fontWeight: 800, color: '#FACC15', letterSpacing: '0.06em', textTransform: 'uppercase' }}>
              ⚠ Match In Progress · Reconnect Window
            </div>
            <div style={{ fontSize: '0.92rem', fontWeight: 800, color: '#F4F4F6', marginTop: 3 }}>
              {GAMES.find((g) => g.id === pendingLeave.session.gameId)?.title || 'Match'} vs{' '}
              {pendingLeave.session.opponent.displayName}
            </div>
            <div style={{ fontSize: '0.78rem', color: 'var(--ink-2)', marginTop: 2 }}>
              Auto-forfeit (full ELO loss) in{' '}
              <strong className="mono" style={{ color: '#FACC15' }}>
                {pendingLeave.secondsLeft}s
              </strong>
            </div>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={handleReconnectPendingLeave}
            >
              ⚡ Reconnect Now ({pendingLeave.secondsLeft}s)
            </button>
            <button
              type="button"
              className="icon-btn"
              onClick={handleDismissPendingLeave}
              title="Dismiss & forfeit match"
              aria-label="Dismiss reconnect banner"
              style={{ width: 32, height: 32, borderColor: 'rgba(248, 113, 113, 0.45)', color: '#FCA5A5' }}
            >
              ✕
            </button>
          </div>
        </div>
      )}

      {/* Abandonment Notice Toast (if 10s grace window expired) */}
      {!activeGame && abandonNotice && (
        <div
          style={{
            position: 'fixed',
            bottom: 20,
            left: '50%',
            transform: 'translateX(-50%)',
            zIndex: 1300,
            padding: '12px 18px',
            borderRadius: 12,
            background: '#1C1416',
            border: '1.5px solid var(--danger)',
            color: '#FCA5A5',
            fontSize: '0.84rem',
            fontWeight: 700,
            display: 'flex',
            alignItems: 'center',
            gap: 12,
            boxShadow: '0 12px 30px rgba(0, 0, 0, 0.5)',
          }}
        >
          <span>{abandonNotice}</span>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={() => setAbandonNotice(null)}
          >
            Dismiss
          </button>
        </div>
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
                ⚔️ Incoming Friendly 1v1 Duel (0 ELO)
              </div>
              <div style={{ fontWeight: 800, fontSize: '1rem', marginTop: 4 }}>
                {inv.sender?.displayName || 'Friend'}{' '}
                <span className="mono" style={{ fontSize: '0.82rem', color: 'var(--accent)' }}>
                  {inv.sender?.tag || ''}
                </span>
              </div>
              <div style={{ fontSize: '0.82rem', color: 'var(--ink-2)', marginTop: 2, marginBottom: 12 }}>
                {inv.mode === 'single' && inv.senderGameId ? (
                  <>
                    Single Match:{' '}
                    <strong style={{ color: 'var(--ink)' }}>
                      {GAMES.find((g) => g.id === inv.senderGameId)?.icon}{' '}
                      {GAMES.find((g) => g.id === inv.senderGameId)?.title || inv.senderGameId}
                    </strong>
                  </>
                ) : (
                  <>
                    Mode: <strong style={{ textTransform: 'uppercase' }}>{inv.mode}</strong>
                  </>
                )}{' '}
                · <span className="mono">{inv.sender?.elo ?? 1000} ELO</span>
              </div>
              <div style={{ display: 'flex', gap: 8 }}>
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  style={{ flex: 1 }}
                  onClick={() => void handleAcceptIncomingDuel(inv)}
                >
                  {inv.mode === 'single' ? 'Accept & Start' : 'Accept & Ready'}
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
