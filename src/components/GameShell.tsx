import React, { useEffect, useState } from 'react';
import { Flag, Home, Settings, Swords, Timer, Volume2, VolumeX } from 'lucide-react';
import type { GameModule } from '../core/types';
import {
  getFrameById,
  getNameColorById,
  getRankTier,
  type PlayerProfile,
} from '../core/ranking';
import type { ActiveDuelConfig } from './FriendsView';
import type { MatchmakingOpponent } from '../core/supabase';

interface GameShellProps {
  game: GameModule;
  profile: PlayerProfile;
  activeDuel: ActiveDuelConfig | null;
  matchedOpponent: MatchmakingOpponent | null;
  matchFinished: boolean;
  onToggleSound: () => void;
  onOpenSettings: () => void;
  onForfeit: () => void;
  onLeaveMatch: () => void;
  onExitToLobby: () => void;
  children: React.ReactNode;
}

export const GameShell: React.FC<GameShellProps> = ({
  game,
  profile,
  activeDuel,
  matchedOpponent,
  matchFinished,
  onToggleSound,
  onOpenSettings,
  onForfeit,
  onLeaveMatch,
  onExitToLobby,
  children,
}) => {
  const [confirmExit, setConfirmExit] = useState(false);
  const [turnCountdown, setTurnCountdown] = useState<number>(profile.turnTimerSec);
  const tier = getRankTier(profile.elo);
  const frame = getFrameById(profile.customization.frameId);
  const nameColor = getNameColorById(profile.customization.nameColorId);

  // Esc key toggles shell Surrender/Lobby menu
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !matchFinished) {
        setConfirmExit((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [matchFinished]);

  // Optional Turn Timer / AFK Guard (resets on pointer/key activity inside game stage)
  useEffect(() => {
    if (profile.turnTimerSec <= 0 || matchFinished) return;
    setTurnCountdown(profile.turnTimerSec);

    const resetTimer = () => setTurnCountdown(profile.turnTimerSec);
    window.addEventListener('pointerdown', resetTimer);
    window.addEventListener('keydown', resetTimer);

    const interval = window.setInterval(() => {
      setTurnCountdown((prev) => {
        if (prev <= 1) {
          onForfeit();
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    return () => {
      window.removeEventListener('pointerdown', resetTimer);
      window.removeEventListener('keydown', resetTimer);
      window.clearInterval(interval);
    };
  }, [profile.turnTimerSec, matchFinished]);

  return (
    <div>
      <header className="shell-topbar">
        <div className="shell-topbar-inner">
          <div className="shell-topbar-left">
            <div className="game-badge-pill">
              <img src="/thepit-logo.jpg" alt="ThePit" className="brand-logo-img sm" />
              <span style={{ color: 'var(--accent)', fontWeight: 800, fontSize: '0.78rem' }}>ThePit</span>
              <span style={{ color: 'var(--ink-3)' }}>·</span>
              <span>{game.icon}</span>
              <span>{game.title}</span>
            </div>

            {activeDuel && (
              <div className="elo-pill" style={{ borderColor: 'rgba(198, 241, 53, 0.38)' }}>
                <Swords size={13} style={{ color: 'var(--accent)' }} />
                <span>vs {activeDuel.friend.displayName}</span>
                {activeDuel.mode === 'bo3' && (
                  <span className="mono" style={{ color: 'var(--accent)' }}>
                    Bo3 ({activeDuel.playerScore}–{activeDuel.friendScore})
                  </span>
                )}
              </div>
            )}

            {!activeDuel && matchedOpponent && (
              <div className="elo-pill" style={{ borderColor: 'rgba(52, 211, 153, 0.4)' }}>
                <Swords size={13} style={{ color: 'var(--success)' }} />
                <span>vs {matchedOpponent.displayName}</span>
                <span className="mono" style={{ color: 'var(--ink-3)', fontSize: '0.74rem' }}>
                  {matchedOpponent.tag} · {matchedOpponent.elo}
                </span>
              </div>
            )}

            {profile.turnTimerSec > 0 && !matchFinished && (
              <div
                className="elo-pill mono"
                style={{
                  color: turnCountdown <= 7 ? 'var(--danger)' : 'var(--ink-2)',
                  borderColor: turnCountdown <= 7 ? 'rgba(248,113,113,0.45)' : undefined,
                }}
                title="AFK Guard / Turn Timer (resets on move)"
              >
                <Timer size={13} /> {turnCountdown}s
              </div>
            )}
          </div>

          <div className="shell-topbar-right">
            <div className="elo-pill">
              <span
                className="avatar-badge sm"
                style={{
                  width: 22,
                  height: 22,
                  fontSize: '0.62rem',
                  overflow: 'hidden',
                  border: frame.border,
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
              </span>
              <span
                className={nameColor.cssClass}
                style={{ color: nameColor.cssClass ? undefined : nameColor.hex }}
              >
                {profile.customization.displayName.trim() || 'Player'}
              </span>
              <span style={{ color: 'var(--ink-3)' }}>·</span>
              <span
                className={tier.isTopFlame ? 'rank-top-flame' : undefined}
                style={{ color: tier.isTopFlame ? undefined : tier.color }}
              >
                {tier.isTopFlame ? '🔥 TOP' : tier.name}
              </span>
              <span className="mono">{profile.elo}</span>
            </div>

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
              title="Settings"
            >
              <Settings size={16} />
            </button>

            {matchFinished ? (
              <button type="button" className="btn btn-secondary btn-sm" onClick={onExitToLobby}>
                <Home size={14} /> Launcher
              </button>
            ) : confirmExit ? (
              <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => {
                    setConfirmExit(false);
                    onForfeit();
                  }}
                  title="Honorable surrender — slightly smaller ELO loss than abandoning"
                >
                  <Flag size={13} /> Forfeit (Reduced ELO)
                </button>
                <button
                  type="button"
                  className="btn btn-danger btn-sm"
                  onClick={() => {
                    setConfirmExit(false);
                    onLeaveMatch();
                  }}
                  title="Abandon match — counts as a full ELO loss"
                >
                  Leave (Full Loss)
                </button>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={() => setConfirmExit(false)}
                >
                  Cancel
                </button>
              </div>
            ) : (
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => setConfirmExit(true)}
                title="Forfeit or Leave match (Esc)"
              >
                <Flag size={13} /> Leave / Forfeit
              </button>
            )}
          </div>
        </div>
      </header>

      <main className="game-stage">{children}</main>
    </div>
  );
};
