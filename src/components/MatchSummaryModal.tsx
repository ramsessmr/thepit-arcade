import React, { useEffect, useRef, useState } from 'react';
import {
  Award,
  Check,
  Copy,
  Dices,
  Download,
  Home,
  Lock,
  RotateCcw,
  Swords,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import type { GameModule, GameResult } from '../core/types';
import type { MatchRewardSummary, PlayerProfile } from '../core/ranking';
import type { ActiveDuelConfig } from './FriendsView';
import { supabase } from '../core/supabase';
import { VictoryEffectsOverlay } from './VictoryEffectsOverlay';
import { sound } from '../core/sound';

interface MatchSummaryModalProps {
  profile: PlayerProfile;
  game: GameModule;
  roomId: string;
  rematchCount: number;
  result: GameResult;
  reward: MatchRewardSummary;
  activeDuel: ActiveDuelConfig | null;
  onNextBo3Game?: () => void;
  onNextRandom: () => void;
  onAcceptRematch: () => void;
  onBackToHub: () => void;
}

function downloadMatchCardPng(
  profile: PlayerProfile,
  game: GameModule,
  result: GameResult,
  reward: MatchRewardSummary
) {
  const theme = profile.cosmetics.matchCardTheme;
  const canvas = document.createElement('canvas');
  canvas.width = 720;
  canvas.height = 380;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const deltaStr = `${reward.eloDelta >= 0 ? '+' : ''}${reward.eloDelta} ELO`;
  const outcomeWord =
    result.outcome === 'win' ? 'VICTORY' : result.outcome === 'loss' ? 'DEFEAT' : 'DRAW';

  if (theme === 'receipt') {
    // Thermal Arcade Receipt Theme
    ctx.fillStyle = '#F5F2EA';
    ctx.fillRect(0, 0, 720, 380);
    ctx.strokeStyle = '#18181B';
    ctx.setLineDash([6, 6]);
    ctx.lineWidth = 2;
    ctx.strokeRect(26, 22, 668, 336);
    ctx.setLineDash([]);

    ctx.fillStyle = '#111111';
    ctx.font = '800 22px "JetBrains Mono", monospace';
    ctx.fillText('THEPIT // OFFICIAL MATCH RECEIPT', 54, 66);
    ctx.font = '500 14px "JetBrains Mono", monospace';
    ctx.fillStyle = '#52525B';
    ctx.fillText('----------------------------------------------------------', 54, 92);

    ctx.fillStyle = '#111111';
    ctx.font = '800 36px "JetBrains Mono", monospace';
    ctx.fillText(`${outcomeWord}   ${deltaStr}`, 54, 146);

    ctx.font = '600 17px "JetBrains Mono", monospace';
    ctx.fillText(`ARENA      : ${game.title}`, 54, 192);
    ctx.fillText(`OPPONENT   : ${reward.matchEntry.opponentName} (${reward.opponentEloUsed} ELO)`, 54, 222);
    ctx.fillText(`PLAYER     : ${profile.customization.displayName}${profile.tag}`, 54, 252);
    ctx.fillText(`NEW RATING : ${reward.newTier.name.toUpperCase()} ${reward.newElo}  (+${reward.xpGain} XP)`, 54, 282);
    ctx.fillStyle = '#52525B';
    ctx.font = '500 14px "JetBrains Mono", monospace';
    ctx.fillText('----------------------------------------------------------', 54, 314);
    ctx.fillText(`DURATION ${reward.matchEntry.durationSec}s   ·   ${reward.matchupLabel.toUpperCase()}`, 54, 338);
  } else if (theme === 'club-ticket') {
    // Antique Brass & Charcoal VIP Club Ticket Theme
    ctx.fillStyle = '#0D0C0A';
    ctx.fillRect(0, 0, 720, 380);
    ctx.fillStyle = '#15130F';
    ctx.strokeStyle = '#C5A059';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.roundRect(22, 22, 676, 336, 16);
    ctx.fill();
    ctx.stroke();

    // Ticket perforation divider
    ctx.strokeStyle = 'rgba(197, 160, 89, 0.4)';
    ctx.setLineDash([5, 5]);
    ctx.beginPath();
    ctx.moveTo(510, 26);
    ctx.lineTo(510, 354);
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.fillStyle = '#C5A059';
    ctx.font = '700 14px "JetBrains Mono", monospace';
    ctx.fillText('THEPIT CLUB · ADMIT ONE DUEL', 52, 64);

    ctx.fillStyle = '#FAF7F0';
    ctx.font = '800 42px "Plus Jakarta Sans", Inter, sans-serif';
    ctx.fillText(outcomeWord, 52, 126);

    ctx.fillStyle = '#D4C5A3';
    ctx.font = '600 20px Inter, sans-serif';
    ctx.fillText(`${game.title} vs ${reward.matchEntry.opponentName}`, 52, 170);

    ctx.fillStyle = '#9A8F77';
    ctx.font = '500 15px Inter, sans-serif';
    ctx.fillText(result.reason.slice(0, 50), 52, 204);

    ctx.fillStyle = '#C5A059';
    ctx.font = '800 28px "JetBrains Mono", monospace';
    ctx.fillText(`${deltaStr}  ·  ${reward.newTier.name} ${reward.newElo}`, 52, 274);

    ctx.fillStyle = '#9A8F77';
    ctx.font = '600 14px "JetBrains Mono", monospace';
    ctx.fillText(`${profile.customization.displayName}${profile.tag}  ·  +${reward.xpGain} XP`, 52, 318);

    // Right stub
    ctx.fillStyle = '#C5A059';
    ctx.font = '800 18px "JetBrains Mono", monospace';
    ctx.fillText('STUB', 568, 92);
    ctx.fillStyle = '#FAF7F0';
    ctx.font = '700 26px "JetBrains Mono", monospace';
    ctx.fillText(`${reward.newElo}`, 558, 168);
    ctx.fillStyle = '#9A8F77';
    ctx.font = '600 13px "JetBrains Mono", monospace';
    ctx.fillText(`ELO RATING`, 554, 194);
    ctx.fillText(`${reward.matchEntry.durationSec}s MATCH`, 554, 244);
    ctx.fillText(`#${reward.matchEntry.id.slice(-6).toUpperCase()}`, 554, 310);
  } else {
    // Minimal Dark (Default)
    ctx.fillStyle = '#0A0A0C';
    ctx.fillRect(0, 0, 720, 380);

    ctx.fillStyle = '#121216';
    ctx.strokeStyle = '#2B2B35';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(24, 24, 672, 332, 20);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#C6F135';
    ctx.fillRect(48, 24, 140, 4);

    ctx.fillStyle = '#C6F135';
    ctx.font = '800 20px "Plus Jakarta Sans", Inter, sans-serif';
    ctx.fillText('ThePit', 52, 68);
    ctx.fillStyle = '#71717A';
    ctx.font = '600 14px "JetBrains Mono", monospace';
    ctx.fillText('1v1 / ELO MATCH CARD', 132, 68);

    const outcomeColor =
      result.outcome === 'win' ? '#34D399' : result.outcome === 'loss' ? '#F87171' : '#FBBF24';
    ctx.fillStyle = outcomeColor;
    ctx.font = '800 44px "Plus Jakarta Sans", Inter, sans-serif';
    ctx.fillText(outcomeWord, 52, 136);

    ctx.fillStyle = '#F5F5F7';
    ctx.font = '700 22px Inter, sans-serif';
    ctx.fillText(`${game.title}  vs  ${reward.matchEntry.opponentName}`, 52, 178);

    ctx.fillStyle = '#A1A1AA';
    ctx.font = '500 16px Inter, sans-serif';
    ctx.fillText(result.reason.slice(0, 62), 52, 210);

    ctx.fillStyle = '#18181E';
    ctx.strokeStyle = '#2A2A34';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.roundRect(52, 240, 616, 86, 14);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = outcomeColor;
    ctx.font = '800 28px "JetBrains Mono", monospace';
    ctx.fillText(deltaStr, 76, 292);

    ctx.fillStyle = '#F5F5F7';
    ctx.font = '700 22px "JetBrains Mono", monospace';
    ctx.fillText(`${reward.newTier.name} · ${reward.newElo}`, 270, 290);

    ctx.fillStyle = '#A1A1AA';
    ctx.font = '600 15px "JetBrains Mono", monospace';
    ctx.fillText(`${profile.customization.displayName}${profile.tag}`, 480, 278);
    ctx.fillText(`Duration: ${reward.matchEntry.durationSec}s · +${reward.xpGain} XP`, 480, 304);
  }

  const link = document.createElement('a');
  link.download = `thepit-match-${game.id}-${theme}.png`;
  link.href = canvas.toDataURL('image/png');
  link.click();
}

export const MatchSummaryModal: React.FC<MatchSummaryModalProps> = ({
  profile,
  game,
  roomId,
  rematchCount,
  result,
  reward,
  activeDuel,
  onNextBo3Game,
  onNextRandom,
  onAcceptRematch,
  onBackToHub,
}) => {
  const [copied, setCopied] = useState(false);
  const [iRequestedRematch, setIRequestedRematch] = useState(false);
  const [oppRequestedRematch, setOppRequestedRematch] = useState(false);
  const rematchChannelRef = useRef<ReturnType<NonNullable<typeof supabase>['channel']> | null>(null);
  const rematchLaunchedRef = useRef(false);

  const rematchLocked = rematchCount >= 1;

  useEffect(() => {
    if (!supabase || !roomId || rematchLocked) return;
    const ch = supabase
      .channel(`rematch:${roomId}`, { config: { broadcast: { self: false } } })
      .on('broadcast', { event: 'rematch_req' }, () => {
        sound.rollSelect();
        setOppRequestedRematch(true);
      })
      .on('broadcast', { event: 'rematch_go' }, () => {
        if (rematchLaunchedRef.current) return;
        rematchLaunchedRef.current = true;
        sound.rollSelect();
        onAcceptRematch();
      })
      .subscribe();
    rematchChannelRef.current = ch;
    return () => {
      if (supabase && rematchChannelRef.current) {
        void supabase.removeChannel(rematchChannelRef.current);
      }
      rematchChannelRef.current = null;
    };
  }, [roomId, rematchLocked]);

  const handleRematchClick = () => {
    if (rematchLocked || rematchLaunchedRef.current) return;
    sound.click();
    if (oppRequestedRematch) {
      rematchLaunchedRef.current = true;
      if (rematchChannelRef.current) {
        void rematchChannelRef.current.send({ type: 'broadcast', event: 'rematch_go', payload: {} });
      }
      onAcceptRematch();
      return;
    }
    setIRequestedRematch(true);
    if (rematchChannelRef.current) {
      void rematchChannelRef.current.send({ type: 'broadcast', event: 'rematch_req', payload: {} });
    }
  };

  const isWin = result.outcome === 'win';
  const isLoss = result.outcome === 'loss';
  const xpPct = Math.min(100, Math.round((reward.xpIntoLevel / reward.xpForNextLevel) * 100));

  const bo3Continues =
    activeDuel &&
    activeDuel.mode === 'bo3' &&
    activeDuel.playerScore < 2 &&
    activeDuel.friendScore < 2 &&
    activeDuel.currentIndex + 1 < activeDuel.gamesQueue.length;

  const handleCopyText = () => {
    const summary = [
      `[ThePit 1v1] ${result.outcome.toUpperCase()} — ${game.title} vs ${reward.matchEntry.opponentName}`,
      `${reward.eloDelta >= 0 ? '+' : ''}${reward.eloDelta} ELO (${reward.newTier.name} ${reward.newElo}) · +${reward.xpGain} XP · ${reward.matchEntry.durationSec}s`,
      `${profile.customization.displayName}${profile.tag} — ${result.reason}`,
    ].join('\n');
    void navigator.clipboard?.writeText(summary);
    sound.click();
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Match summary">
      {isWin && profile.cosmetics.victoryEffect && profile.cosmetics.victoryEffect !== 'none' && (
        <VictoryEffectsOverlay effect={profile.cosmetics.victoryEffect} />
      )}
      <div className="modal-card" style={{ maxWidth: 490 }}>
        <div style={{ fontSize: '0.78rem', fontWeight: 600, color: 'var(--ink-3)', marginBottom: 4 }}>
          ThePit · {game.title} vs {reward.matchEntry.opponentName}
          {activeDuel && activeDuel.mode === 'bo3' && (
            <span className="mono" style={{ marginLeft: 8, color: 'var(--accent)' }}>
              (Bo3: {activeDuel.playerScore}–{activeDuel.friendScore})
            </span>
          )}
        </div>

        <h2
          style={{
            margin: '0 0 6px',
            fontFamily: 'var(--font-display)',
            fontSize: '1.9rem',
            fontWeight: 800,
            letterSpacing: '-0.03em',
            color: isWin ? 'var(--success)' : isLoss ? 'var(--danger)' : 'var(--warning)',
          }}
        >
          {isWin ? 'Victory' : isLoss ? 'Defeat' : 'Draw'}
        </h2>

        <p style={{ margin: '0 0 4px', color: 'var(--ink)', fontSize: '0.94rem', fontWeight: 500 }}>
          {result.reason}
        </p>
        <p className="mono" style={{ margin: '0 0 12px', color: 'var(--ink-3)', fontSize: '0.78rem' }}>
          Duration {reward.matchEntry.durationSec}s{result.details ? ` · ${result.details}` : ''}
        </p>

        {/* ELO & XP Panel */}
        <div
          style={{
            margin: '14px 0',
            padding: 16,
            borderRadius: 12,
            background: 'var(--surface-subtle)',
            border: '1px solid var(--border)',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 10, flexWrap: 'wrap' }}>
            <span
              className={`elo-delta-badge ${
                reward.eloDelta > 0
                  ? 'elo-delta-pos'
                  : reward.eloDelta < 0
                  ? 'elo-delta-neg'
                  : 'elo-delta-neu'
              }`}
            >
              {reward.eloDelta > 0 ? <TrendingUp size={15} /> : reward.eloDelta < 0 ? <TrendingDown size={15} /> : null}
              {reward.eloDelta >= 0 ? `+${reward.eloDelta}` : reward.eloDelta} ELO
            </span>
            <span className="elo-pill mono">
              <span style={{ color: reward.newTier.color }}>{reward.newTier.name}</span> · {reward.newElo}
            </span>
          </div>

          <div style={{ marginTop: 8, fontSize: '0.76rem', color: 'var(--ink-3)' }} className="mono">
            {reward.matchupLabel} · Opp {reward.opponentEloUsed} ELO (Win odds {reward.expectedWinPct}%)
          </div>

          {reward.tierChanged === 'up' && (
            <div style={{ marginTop: 8, color: 'var(--accent)', fontWeight: 700, fontSize: '0.86rem' }}>
              Promoted to {reward.newTier.name}!
            </div>
          )}

          <div style={{ marginTop: 14 }}>
            <div className="xp-bar-header">
              <span>
                Level {reward.newLevel} {reward.leveledUp ? '· Level Up!' : ''}
              </span>
              <span className="tabular">
                +{reward.xpGain} XP ({reward.xpIntoLevel}/{reward.xpForNextLevel})
              </span>
            </div>
            <div className="xp-bar-track">
              <div className="xp-bar-fill" style={{ width: `${xpPct}%` }} />
            </div>
          </div>

          {/* Quests & Badges Callout */}
          {(reward.completedQuests.length > 0 || reward.unlockedBadges.length > 0) && (
            <div
              style={{
                marginTop: 12,
                paddingTop: 10,
                borderTop: '1px solid var(--border)',
                display: 'flex',
                flexWrap: 'wrap',
                justifyContent: 'center',
                gap: 6,
              }}
            >
              {reward.completedQuests.map((q) => (
                <span key={q.id} className="tier-chip" style={{ background: 'var(--accent-muted)', color: 'var(--accent)' }}>
                  Quest Done: {q.title} (+{q.xpReward} XP)
                </span>
              ))}
              {reward.unlockedBadges.map((b) => (
                <span key={b.id} className="tier-chip" style={{ background: 'var(--success-bg)', color: 'var(--success)' }}>
                  <Award size={12} /> Badge: {b.label}
                </span>
              ))}
            </div>
          )}
        </div>

        {/* Shareable Match Card Row */}
        <div style={{ display: 'flex', gap: 8, justifyContent: 'center', marginBottom: 14, flexWrap: 'wrap' }}>
          <button type="button" className="btn btn-secondary btn-sm" onClick={handleCopyText}>
            {copied ? <Check size={13} /> : <Copy size={13} />}
            {copied ? 'Copied Summary' : 'Copy Share Text'}
          </button>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => {
              sound.click();
              downloadMatchCardPng(profile, game, result, reward);
            }}
          >
            <Download size={13} /> Save Match Card PNG
          </button>
        </div>

        {/* Primary Action Stack */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {bo3Continues && onNextBo3Game ? (
            <button type="button" className="btn btn-primary" onClick={onNextBo3Game}>
              <Swords size={16} /> Next Bo3 Game ({activeDuel.gamesQueue[activeDuel.currentIndex + 1].title}) →
            </button>
          ) : (
            <button type="button" className="btn btn-primary" onClick={onNextRandom}>
              <Dices size={16} /> Find Next 1v1 Match
            </button>
          )}

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
            <button
              type="button"
              className={`btn btn-sm ${
                rematchLocked
                  ? 'btn-secondary'
                  : oppRequestedRematch
                  ? 'btn-success'
                  : 'btn-secondary'
              }`}
              disabled={rematchLocked || iRequestedRematch}
              onClick={handleRematchClick}
              title={
                rematchLocked
                  ? 'Anti-ELO farm protection: max 1 rematch per opponent matchup'
                  : 'Request a 1v1 rematch (max 1 rematch per matchup)'
              }
            >
              {rematchLocked ? (
                <>
                  <Lock size={13} /> Rematch Locked (1/1)
                </>
              ) : oppRequestedRematch ? (
                <>
                  <RotateCcw size={13} /> Accept Rematch!
                </>
              ) : iRequestedRematch ? (
                <>
                  <RotateCcw size={13} /> Waiting for Opponent...
                </>
              ) : (
                <>
                  <RotateCcw size={13} /> Rematch (1/1)
                </>
              )}
            </button>
            <button type="button" className="btn btn-secondary btn-sm" onClick={onBackToHub}>
              <Home size={13} /> Launcher
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
