import React, { useEffect, useRef, useState } from 'react';
import type { GameModule, GameResult } from './core/types';
import {
  applyMatchResult,
  type CosmeticPreferences,
  createAccountProfile,
  type FriendEntry,
  loadStore,
  type MatchRewardSummary,
  type PlayerProfile,
  type ProfileCustomization,
  redeemCodeForProfile,
  saveStore,
  type ThePitStore,
  unlockSupporterPack,
} from './core/ranking';
import {
  claimCloudDevRole,
  fetchCloudLeaderboard,
  fetchCurrentCloudSession,
  signInWithEmail,
  signOutCloud,
  signUpWithEmail,
  syncProfileToCloud,
} from './core/supabase';
import { sound } from './core/sound';
import { GAMES, pickRandomGame } from './games/registry';
import { Hub } from './components/Hub';
import { GameShell } from './components/GameShell';
import { RouletteModal } from './components/RouletteModal';
import { MatchSummaryModal } from './components/MatchSummaryModal';
import { SettingsModal } from './components/SettingsModal';
import { SupportModal } from './components/SupportModal';
import type { ActiveDuelConfig } from './components/FriendsView';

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
  const [store, setStore] = useState<ThePitStore>(() => loadStore());
  const [cloudAccounts, setCloudAccounts] = useState<PlayerProfile[]>([]);
  const [activeGame, setActiveGame] = useState<GameModule | null>(null);
  const [activeDuel, setActiveDuel] = useState<ActiveDuelConfig | null>(null);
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

  const profile = store.accounts[store.activeAccountId];
  const allAccounts = Object.values(store.accounts);

  useEffect(() => {
    sound.setEnabled(profile.soundEnabled);
    sound.setVolume(profile.soundVolume);
    sound.setPack(profile.cosmetics.soundPack);
  }, [profile.soundEnabled, profile.soundVolume, profile.cosmetics.soundPack]);

  // Hydrate Supabase Cloud session & global leaderboard on startup
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const [cloudUser, lb] = await Promise.all([
        fetchCurrentCloudSession(profile),
        fetchCloudLeaderboard(),
      ]);
      if (cancelled) return;
      if (lb.length > 0) setCloudAccounts(lb);
      if (cloudUser) {
        mutateStore((prev) => ({
          ...prev,
          activeAccountId: cloudUser.accountId,
          accounts: {
            ...prev.accounts,
            [cloudUser.accountId]: cloudUser,
          },
        }));
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  // Auto-sync active cloud account to Supabase whenever profile updates
  useEffect(() => {
    if (profile.authProvider === 'email') {
      const t = window.setTimeout(() => {
        void syncProfileToCloud(profile);
      }, 450);
      return () => window.clearTimeout(t);
    }
  }, [profile]);

  const mutateStore = (updater: (prev: ThePitStore) => ThePitStore) => {
    setStore((prev) => {
      const next = updater(prev);
      saveStore(next);
      return next;
    });
  };

  const updateActiveProfile = (updater: (p: PlayerProfile) => PlayerProfile) => {
    mutateStore((prev) => {
      const current = prev.accounts[prev.activeAccountId];
      const updated = updater(current);
      return {
        ...prev,
        accounts: {
          ...prev.accounts,
          [prev.activeAccountId]: updated,
        },
      };
    });
  };

  const handleToggleSound = () => {
    updateActiveProfile((p) => {
      const enabled = !p.soundEnabled;
      sound.setEnabled(enabled);
      if (enabled) sound.click();
      return { ...p, soundEnabled: enabled };
    });
  };

  const handleChangeVolume = (vol: number) => {
    sound.setVolume(vol);
    updateActiveProfile((p) => ({ ...p, soundVolume: vol }));
  };

  const handleChangeTurnTimer = (sec: number) => {
    updateActiveProfile((p) => ({ ...p, turnTimerSec: sec }));
  };

  const handleUpdateCustomization = (patch: Partial<ProfileCustomization>) => {
    updateActiveProfile((p) => ({
      ...p,
      customization: { ...p.customization, ...patch },
    }));
  };

  const handleUpdateCosmetics = (patch: Partial<CosmeticPreferences>) => {
    updateActiveProfile((p) => ({
      ...p,
      cosmetics: { ...p.cosmetics, ...patch },
    }));
  };

  const handlePurchaseSupporterPack = () => {
    updateActiveProfile((p) => unlockSupporterPack(p));
  };

  const handleSwitchAccount = (accountId: string) => {
    mutateStore((prev) => {
      if (!prev.accounts[accountId]) return prev;
      return { ...prev, activeAccountId: accountId };
    });
  };

  const handleCreateAccount = (displayName: string, provider: 'local' | 'google', email?: string) => {
    const fresh = createAccountProfile(displayName, provider, email);
    mutateStore((prev) => ({
      ...prev,
      activeAccountId: fresh.accountId,
      accounts: {
        ...prev.accounts,
        [fresh.accountId]: fresh,
      },
    }));
  };

  const handleResetAccount = () => {
    updateActiveProfile((p) => {
      const fresh = createAccountProfile(
        p.customization.displayName,
        p.authProvider,
        p.email,
        p.accountId
      );
      fresh.tag = p.tag;
      fresh.customization = p.customization;
      fresh.friends = p.friends;
      return fresh;
    });
  };

  const handleAddFriend = (friend: FriendEntry) => {
    updateActiveProfile((p) => ({
      ...p,
      friends: [friend, ...p.friends],
    }));
  };

  const handleRemoveFriend = (friendId: string) => {
    updateActiveProfile((p) => ({
      ...p,
      friends: p.friends.filter((f) => f.id !== friendId),
    }));
  };

  const handleCloudSignUp = async (
    email: string,
    password: string,
    displayName: string
  ): Promise<{ ok: boolean; message: string }> => {
    const res = await signUpWithEmail(email, password, displayName, profile);
    if (res.ok && res.profile) {
      const p = res.profile;
      mutateStore((prev) => ({
        ...prev,
        activeAccountId: p.accountId,
        accounts: { ...prev.accounts, [p.accountId]: p },
      }));
      void fetchCloudLeaderboard().then(setCloudAccounts);
    }
    return { ok: res.ok, message: res.message };
  };

  const handleCloudSignIn = async (
    email: string,
    password: string
  ): Promise<{ ok: boolean; message: string }> => {
    const res = await signInWithEmail(email, password, profile);
    if (res.ok && res.profile) {
      const p = res.profile;
      mutateStore((prev) => ({
        ...prev,
        activeAccountId: p.accountId,
        accounts: { ...prev.accounts, [p.accountId]: p },
      }));
      void fetchCloudLeaderboard().then(setCloudAccounts);
    }
    return { ok: res.ok, message: res.message };
  };

  const handleCloudSignOut = async () => {
    await signOutCloud();
    sound.click();
    const fallback = createAccountProfile('Player', 'local');
    mutateStore((prev) => {
      const otherLocal = Object.values(prev.accounts).find(
        (a) => a.authProvider !== 'email' && a.accountId !== prev.activeAccountId
      );
      if (otherLocal) {
        return { ...prev, activeAccountId: otherLocal.accountId };
      }
      return {
        ...prev,
        activeAccountId: fallback.accountId,
        accounts: { ...prev.accounts, [fallback.accountId]: fallback },
      };
    });
  };

  const handleLocalAdminPatch = (
    accountId: string,
    patch: {
      isBanned?: boolean;
      banReason?: string;
      supporterUnlocked?: boolean;
      role?: 'player' | 'dev';
      elo?: number;
      addXp?: number;
      grantTitleId?: string;
    }
  ) => {
    mutateStore((prev) => {
      const target = prev.accounts[accountId];
      if (!target) return prev;
      return {
        ...prev,
        accounts: {
          ...prev.accounts,
          [accountId]: {
            ...target,
            isBanned: patch.isBanned ?? target.isBanned,
            banReason: patch.isBanned === false ? undefined : patch.banReason ?? target.banReason,
            supporterUnlocked: patch.supporterUnlocked ?? target.supporterUnlocked,
            role: patch.role ?? target.role,
            elo: patch.elo !== undefined ? Math.max(0, patch.elo) : target.elo,
            xp: patch.addXp !== undefined ? target.xp + patch.addXp : target.xp,
          },
        },
      };
    });
  };

  const handleRedeemCode = (rawCode: string): { ok: boolean; message: string } => {
    const res = redeemCodeForProfile(profile, rawCode);
    if (res.ok) {
      updateActiveProfile(() => res.profile);
      if (rawCode.trim().toUpperCase() === 'PIT-DEV-9X4K-7Q2M-2026' && profile.authProvider === 'email') {
        void claimCloudDevRole(rawCode.trim().toUpperCase());
      }
    }
    return { ok: res.ok, message: res.message };
  };

  const handleSubmitBug = (category: string, message: string) => {
    mutateStore((prev) => ({
      ...prev,
      bugReports: [
        {
          id: `bug-${Date.now()}`,
          category,
          message,
          timestamp: Date.now(),
          context: `ThePit · ${profile.customization.displayName}${profile.tag} · ${profile.elo} ELO · ${activeGame?.title || 'Launcher'}`,
        },
        ...prev.bugReports,
      ].slice(0, 25),
    }));
  };

  const launchGame = (game: GameModule, duel: ActiveDuelConfig | null = null) => {
    matchStartRef.current = Date.now();
    runWithViewTransition(() => {
      setRouletteMode(null);
      setMatchEnd(null);
      setActiveDuel(duel);
      setActiveGame(game);
      setLastGameId(game.id);
      setSessionKey((k) => k + 1);
    });
  };

  const handleStartDuel = (duel: ActiveDuelConfig) => {
    launchGame(duel.gamesQueue[duel.currentIndex], duel);
  };

  const handleGameFinish = (result: GameResult) => {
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
      reason: result.reason,
      opponentName: activeDuel ? activeDuel.friend.displayName : 'Pit AI',
      opponentElo: activeDuel ? activeDuel.friend.elo : undefined,
      duelMode: activeDuel?.mode,
      durationSec,
      isFriendDuel: Boolean(activeDuel),
    });

    updateActiveProfile(() => updated);
    setMatchEnd({ result, reward });
  };

  const handleSimulateMatch = (kind: 'win' | 'loss' | 'levelup') => {
    const sampleGame = activeGame || GAMES[0];
    if (kind === 'levelup') {
      sound.win();
      updateActiveProfile((p) => ({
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
      reason: outcome === 'win' ? 'Simulated victory (Dev test).' : 'Simulated defeat (Dev test).',
      opponentName: higherFriend ? higherFriend.displayName : 'Pit AI',
      opponentElo: higherFriend ? higherFriend.elo : undefined,
      isFriendDuel: Boolean(higherFriend),
      durationSec: 28,
    });
    updateActiveProfile(() => updated);
    setSettingsOpen(false);
    setActiveGame(sampleGame);
    setMatchEnd({
      result: {
        outcome,
        reason: outcome === 'win' ? 'Simulated victory (Dev test).' : 'Simulated defeat (Dev test).',
      },
      reward,
    });
  };

  const handleSurrender = () => {
    handleGameFinish({ outcome: 'loss', reason: 'Forfeited match.' });
  };

  const handleBackToHub = () => {
    sound.click();
    runWithViewTransition(() => {
      setMatchEnd(null);
      setActiveGame(null);
      setActiveDuel(null);
    });
  };

  const handleNextRandom = () => {
    sound.click();
    const next = pickRandomGame(activeGame?.id);
    launchGame(next, null);
  };

  const handlePlayAgain = () => {
    if (!activeGame) return;
    sound.click();
    launchGame(activeGame, activeDuel ? { ...activeDuel, playerScore: 0, friendScore: 0, currentIndex: 0 } : null);
  };

  const handleSwapGame = (nextGame: GameModule) => {
    sound.click();
    const nextDuel = activeDuel
      ? { ...activeDuel, gamesQueue: [nextGame], currentIndex: 0, playerScore: 0, friendScore: 0 }
      : null;
    launchGame(nextGame, nextDuel);
  };

  const handleNextBo3Game = () => {
    if (!activeDuel) return;
    const nextIdx = activeDuel.currentIndex + 1;
    const nextGame = activeDuel.gamesQueue[nextIdx];
    if (!nextGame) return;
    sound.click();
    launchGame(nextGame, { ...activeDuel, currentIndex: nextIdx });
  };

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
          <p className="mono" style={{ fontSize: '0.8rem', color: 'var(--ink-3)', marginBottom: 18 }}>
            {profile.customization.displayName}{profile.tag}
          </p>
          <button type="button" className="btn btn-secondary" onClick={() => void handleCloudSignOut()}>
            Sign Out
          </button>
        </div>
      </div>
    );
  }

  return (
    <div
      data-board-skin={profile.cosmetics.boardSkin}
      data-card-deck={profile.cosmetics.cardDeck}
      data-tile-set={profile.cosmetics.tileSet}
    >
      {activeGame ? (
        <div key={`game-${activeGame.id}-${sessionKey}`} className="view-slide-in">
          <GameShell
            game={activeGame}
            profile={profile}
            activeDuel={activeDuel}
            matchFinished={matchEnd !== null}
            onToggleSound={handleToggleSound}
            onOpenSettings={() => setSettingsOpen(true)}
            onSurrender={handleSurrender}
            onExitToLobby={handleBackToHub}
          >
            <activeGame.Component
              key={`${activeGame.id}-${sessionKey}`}
              onFinish={handleGameFinish}
              soundEnabled={profile.soundEnabled}
            />
          </GameShell>
        </div>
      ) : (
        <div key="hub-view" className="view-slide-back">
          <Hub
            profile={profile}
            allAccounts={allAccounts}
            cloudAccounts={cloudAccounts}
            onLaunchGame={(g) => launchGame(g, null)}
            onPlayRandomPreview={() => {
              sound.click();
              setRouletteMode('preview');
            }}
            onStartDuel={handleStartDuel}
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
            onLocalAdminPatch={handleLocalAdminPatch}
          />
        </div>
      )}

      {rouletteMode && (
        <RouletteModal
          mode={rouletteMode}
          excludeGameId={lastGameId}
          onLaunch={(g) => launchGame(g, null)}
          onCancel={() => setRouletteMode(null)}
        />
      )}

      {activeGame && matchEnd && (
        <MatchSummaryModal
          profile={profile}
          game={activeGame}
          result={matchEnd.result}
          reward={matchEnd.reward}
          activeDuel={activeDuel}
          onNextBo3Game={handleNextBo3Game}
          onNextRandom={handleNextRandom}
          onPlayAgain={handlePlayAgain}
          onSwapGame={handleSwapGame}
          onBackToHub={handleBackToHub}
        />
      )}

      {settingsOpen && (
        <SettingsModal
          profile={profile}
          allAccounts={allAccounts}
          bugReports={store.bugReports}
          onClose={() => setSettingsOpen(false)}
          onToggleSound={handleToggleSound}
          onChangeVolume={handleChangeVolume}
          onChangeTurnTimer={handleChangeTurnTimer}
          onSwitchAccount={handleSwitchAccount}
          onCreateAccount={handleCreateAccount}
          onCloudSignUp={handleCloudSignUp}
          onCloudSignIn={handleCloudSignIn}
          onCloudSignOut={handleCloudSignOut}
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
