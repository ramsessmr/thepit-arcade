import React, { useEffect, useRef, useState } from 'react';
import { Flag, HelpCircle, Home, Settings, Smile, Swords, Timer, Volume2, VolumeX, X } from 'lucide-react';
import type { GameModule } from '../core/types';
import {
  getFrameById,
  getNameColorById,
  getRankTier,
  type PlayerProfile,
} from '../core/ranking';
import { GAME_QUICK_TIPS } from '../core/gameTips';
import { supabase, type MatchmakingOpponent } from '../core/supabase';
import { type PvpContext, useOpponentPresence } from '../core/pvp';
import { WinterSnowfall } from './WinterSnowfall';
import { sound } from '../core/sound';
import type { ActiveDuelConfig } from './FriendsView';

const ARENA_QUOTES = [
  'Control the center, command ThePit.',
  'Every move is a promise. Every blunder is a lesson.',
  'Patience beats speed. Precision beats both.',
  'Play the board, not the ego.',
  'One clean move can flip an entire match.',
];

const QUICK_EMOTES = [
  'gg',
  'lucky',
  'oops',
  'rematch',
  'skill issue',
  'bomboclat lucky',
  'ballright',
  'gooor aim',
] as const;

interface GameShellProps {
  game: GameModule;
  roomId: string;
  pvp: PvpContext;
  profile: PlayerProfile;
  activeDuel: ActiveDuelConfig | null;
  matchedOpponent: MatchmakingOpponent | null;
  matchFinished: boolean;
  onToggleSound: () => void;
  onOpenSettings: () => void;
  onForfeit: () => void;
  onLeaveMatch: () => void;
  onOpponentAbandoned: () => void;
  onExitToLobby: () => void;
  children: React.ReactNode;
}

export const GameShell: React.FC<GameShellProps> = ({
  game,
  roomId,
  pvp,
  profile,
  activeDuel,
  matchedOpponent,
  matchFinished,
  onToggleSound,
  onOpenSettings,
  onForfeit,
  onLeaveMatch,
  onOpponentAbandoned,
  onExitToLobby,
  children,
}) => {
  const { opponentDisconnected, secondsLeft, reconnectedFlash } = useOpponentPresence(
    pvp,
    matchFinished,
    onOpponentAbandoned
  );
  const discMin = String(Math.floor(secondsLeft / 60)).padStart(2, '0');
  const discSec = String(secondsLeft % 60).padStart(2, '0');
  const [confirmExit, setConfirmExit] = useState(false);
  const [showTip, setShowTip] = useState(true);
  const [emoteToast, setEmoteToast] = useState<{ sender: string; text: string; isMe: boolean } | null>(null);
  const [emoteCooldown, setEmoteCooldown] = useState(false);
  const emoteChannelRef = useRef<ReturnType<NonNullable<typeof supabase>['channel']> | null>(null);
  const emoteTimerRef = useRef<number | null>(null);
  const [turnCountdown, setTurnCountdown] = useState<number>(profile.turnTimerSec);
  const tier = getRankTier(profile.elo);
  const frame = getFrameById(profile.customization.frameId);
  const nameColor = getNameColorById(profile.customization.nameColorId);
  const tip = GAME_QUICK_TIPS[game.id];
  const arenaQuote =
    ARENA_QUOTES[
      Math.abs(roomId.split('').reduce((acc, ch) => acc + ch.charCodeAt(0), 0)) %
        ARENA_QUOTES.length
    ];

  // Auto-hide the 1-sentence rules tip + mini diagram after 4 seconds (always reopenable via ?)
  useEffect(() => {
    setShowTip(true);
    const t = window.setTimeout(() => setShowTip(false), 4000);
    return () => window.clearTimeout(t);
  }, [game.id, roomId]);

  // Live Quick Emotes Realtime channel (no free-text chat)
  useEffect(() => {
    if (!supabase || !roomId) return;
    const ch = supabase
      .channel(`emotes:${roomId}`, { config: { broadcast: { self: false } } })
      .on('broadcast', { event: 'emote' }, ({ payload }) => {
        if (!payload) return;
        const { sender, text } = payload as { sender: string; text: string };
        sound.click();
        setEmoteToast({ sender, text, isMe: false });
        if (emoteTimerRef.current) window.clearTimeout(emoteTimerRef.current);
        emoteTimerRef.current = window.setTimeout(() => setEmoteToast(null), 2800);
      })
      .subscribe();
    emoteChannelRef.current = ch;
    return () => {
      if (emoteTimerRef.current) window.clearTimeout(emoteTimerRef.current);
      if (supabase && emoteChannelRef.current) {
        void supabase.removeChannel(emoteChannelRef.current);
      }
      emoteChannelRef.current = null;
    };
  }, [roomId]);

  const handleSendEmote = (text: string) => {
    if (emoteCooldown) return;
    sound.click();
    setEmoteCooldown(true);
    window.setTimeout(() => setEmoteCooldown(false), 2000);
    const sender = profile.customization.displayName.trim() || 'Player';
    setEmoteToast({ sender, text, isMe: true });
    if (emoteTimerRef.current) window.clearTimeout(emoteTimerRef.current);
    emoteTimerRef.current = window.setTimeout(() => setEmoteToast(null), 2600);
    if (emoteChannelRef.current) {
      void emoteChannelRef.current.send({
        type: 'broadcast',
        event: 'emote',
        payload: { sender, text },
      });
    }
  };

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
    <div style={{ position: 'relative', minHeight: '100vh' }}>
      <WinterSnowfall />

      {/* Subtle PC Side Border Decorations (Visible on wide screens >= 1320px) */}
      <aside className="arena-side-rail left" aria-hidden="true">
        <div className="arena-rail-emblems">
          <span>♞</span>
          <span>⛀</span>
          <span>◉</span>
          <span>🃏</span>
        </div>
        <div className="arena-rail-divider" />
        <p className="arena-rail-quote">&ldquo;{arenaQuote}&rdquo;</p>
      </aside>

      <aside className="arena-side-rail right" aria-hidden="true">
        <div className="arena-rail-tag mono">THEPIT · 1v1</div>
        <div className="arena-rail-divider" />
        <div className="arena-rail-emblems">
          <span>🎴</span>
          <span>💣</span>
          <span>🔴</span>
          <span>♛</span>
        </div>
        <div className="arena-rail-divider" />
        <div className="arena-rail-sub mono">WINTER SEASON</div>
      </aside>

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
              onClick={() => {
                sound.click();
                setShowTip((s) => !s);
              }}
              aria-label="Game Rules Tip"
              title="How to Play (?)"
              style={{
                borderColor: showTip ? 'var(--accent)' : undefined,
                color: showTip ? 'var(--accent)' : undefined,
              }}
            >
              <HelpCircle size={16} />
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
                  title="Leave to lobby — you have 10 seconds to reconnect before full ELO loss"
                >
                  Leave (10s Reconnect)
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

      <main className="game-stage" style={{ position: 'relative' }}>
        {/* Live Opponent Disconnect Detection (Alt+F4 / Tab Close -> 10:00 Auto-Win) */}
        {opponentDisconnected && !matchFinished && (
          <div
            style={{
              maxWidth: 680,
              margin: '0 auto 14px',
              padding: '10px 16px',
              borderRadius: 12,
              background: 'rgba(245, 158, 11, 0.14)',
              border: '1.5px solid rgba(245, 158, 11, 0.6)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 12,
              flexWrap: 'wrap',
              fontSize: '0.84rem',
              fontWeight: 700,
              color: '#FDE68A',
            }}
          >
            <span>
              ⚠ {pvp.opponentName} disconnected — waiting for reconnect...
            </span>
            <span className="mono" style={{ color: '#FACC15', fontSize: '0.9rem' }}>
              Auto-Win in {discMin}:{discSec}
            </span>
          </div>
        )}

        {reconnectedFlash && !opponentDisconnected && !matchFinished && (
          <div
            style={{
              maxWidth: 680,
              margin: '0 auto 14px',
              padding: '9px 16px',
              borderRadius: 12,
              background: 'rgba(52, 211, 153, 0.14)',
              border: '1.5px solid rgba(52, 211, 153, 0.55)',
              fontSize: '0.84rem',
              fontWeight: 700,
              color: '#6EE7B7',
              textAlign: 'center',
            }}
          >
            ✓ {pvp.opponentName} reconnected to the match!
          </div>
        )}

        {/* 4-Second Quick Rules Tip + Mini Diagram (always reopenable via ?) */}
        {showTip && tip && (
          <div
            style={{
              maxWidth: 680,
              margin: '0 auto 14px',
              padding: '10px 14px',
              borderRadius: 12,
              background: 'rgba(20, 20, 25, 0.96)',
              border: '1px solid rgba(198, 241, 53, 0.4)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 14,
              flexWrap: 'wrap',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 14, flex: 1, minWidth: 240 }}>
              <div style={{ flexShrink: 0 }}>{tip.diagram}</div>
              <div style={{ fontSize: '0.84rem', color: 'var(--ink)', lineHeight: 1.4 }}>
                <strong style={{ color: 'var(--accent)' }}>{game.title}:</strong> {tip.sentence}
              </div>
            </div>
            <button
              type="button"
              className="icon-btn"
              style={{ width: 26, height: 26 }}
              onClick={() => setShowTip(false)}
              aria-label="Dismiss tip"
            >
              <X size={13} />
            </button>
          </div>
        )}

        {/* Live Quick Emote Toast */}
        {emoteToast && (
          <div
            style={{
              position: 'fixed',
              bottom: 76,
              right: 22,
              zIndex: 900,
              padding: '10px 16px',
              borderRadius: 12,
              background: emoteToast.isMe ? 'var(--surface)' : 'rgba(198, 241, 53, 0.14)',
              border: emoteToast.isMe ? '1px solid var(--border-strong)' : '1.5px solid var(--accent)',
              boxShadow: '0 10px 26px rgba(0,0,0,0.45)',
              fontSize: '0.88rem',
              fontWeight: 700,
            }}
          >
            <span style={{ color: emoteToast.isMe ? 'var(--ink-3)' : 'var(--accent)', marginRight: 6 }}>
              {emoteToast.sender}:
            </span>
            <span>&ldquo;{emoteToast.text}&rdquo;</span>
          </div>
        )}

        {children}

        {/* Quick Emotes Bar (Zero free-text chat) */}
        <div
          style={{
            maxWidth: 820,
            margin: '16px auto 0',
            padding: '8px 12px',
            borderRadius: 12,
            background: 'var(--surface)',
            border: '1px solid var(--border)',
            display: 'flex',
            alignItems: 'center',
            gap: 6,
            flexWrap: 'wrap',
            justifyContent: 'center',
          }}
        >
          <span
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 5,
              fontSize: '0.74rem',
              color: 'var(--ink-3)',
              fontWeight: 700,
              marginRight: 4,
            }}
          >
            <Smile size={14} /> Quick Emotes:
          </span>
          {QUICK_EMOTES.map((em) => (
            <button
              key={em}
              type="button"
              disabled={emoteCooldown}
              onClick={() => handleSendEmote(em)}
              className="btn btn-secondary btn-sm"
              style={{
                padding: '4px 10px',
                fontSize: '0.76rem',
                borderRadius: 999,
              }}
            >
              {em}
            </button>
          ))}
        </div>
      </main>
    </div>
  );
};
