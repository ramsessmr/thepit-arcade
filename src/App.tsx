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

  const handleRedeemCode = (rawCode: string): { ok: boolean; message: string } => {
    const res = redeemCodeForProfile(profile, rawCode);
    if (res.ok) {
      updateActiveProfile(() => res.profile);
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
