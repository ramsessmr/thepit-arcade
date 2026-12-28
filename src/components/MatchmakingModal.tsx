import React, { useEffect, useRef, useState } from 'react';
import { Radar, Users, X } from 'lucide-react';
import type { GameModule } from '../core/types';
import { getRankTier, type PlayerProfile } from '../core/ranking';
import {
  cancelMatchmakingQueue,
  joinMatchmakingQueue,
  type MatchmakingOpponent,
  pollMatchmakingQueue,
} from '../core/supabase';
import { sound } from '../core/sound';

interface MatchmakingModalProps {
  game?: GameModule | null;
  profile: PlayerProfile;
  onMatched: (opponent: MatchmakingOpponent, roomId: string) => void;
  onCancel: () => void;
}

export const MatchmakingModal: React.FC<MatchmakingModalProps> = ({
  game,
  profile,
  onMatched,
  onCancel,
}) => {
  const [elapsed, setElapsed] = useState(0);
  const [phase, setPhase] = useState<'searching' | 'found'>('searching');
  const [foundOpponent, setFoundOpponent] = useState<MatchmakingOpponent | null>(null);
  const queueIdRef = useRef<string | null>(null);
  const settledRef = useRef(false);

  useEffect(() => {
    let cancelled = false;
    let pollTimer: number | null = null;
    let tickTimer: number | null = null;
    let launchTimer: number | null = null;

    const triggerFound = (opp: MatchmakingOpponent, roomId?: string) => {
      if (settledRef.current || cancelled) return;
      settledRef.current = true;
      if (pollTimer) window.clearInterval(pollTimer);
      if (tickTimer) window.clearInterval(tickTimer);
      setFoundOpponent(opp);
      setPhase('found');
      sound.rollSelect();
      launchTimer = window.setTimeout(() => {
        if (!cancelled) onMatched(opp, roomId || `pit-${Date.now()}`);
      }, 1100);
    };

    (async () => {
      const joinRes = await joinMatchmakingQueue(game ? game.id : 'any');
      if (cancelled || settledRef.current) return;

      if (joinRes.ok && joinRes.matched && joinRes.opponent) {
        triggerFound(joinRes.opponent, joinRes.roomId);
        return;
      }

      if (joinRes.queueId) {
        queueIdRef.current = joinRes.queueId;
      }

      pollTimer = window.setInterval(async () => {
        if (settledRef.current || cancelled || !queueIdRef.current) return;
        const pollRes = await pollMatchmakingQueue(queueIdRef.current);
        if (pollRes.ok && pollRes.matched && pollRes.opponent) {
          triggerFound(pollRes.opponent, pollRes.roomId);
        }
      }, 1500);
    })();

    tickTimer = window.setInterval(() => {
      setElapsed((prev) => prev + 1);
    }, 1000);

    return () => {
      cancelled = true;
      if (pollTimer) window.clearInterval(pollTimer);
      if (tickTimer) window.clearInterval(tickTimer);
      if (launchTimer) window.clearTimeout(launchTimer);
      if (!settledRef.current && queueIdRef.current) {
        void cancelMatchmakingQueue(queueIdRef.current);
      }
    };
  }, [game?.id]);

  const handleCancelClick = () => {
    sound.click();
    settledRef.current = true;
    if (queueIdRef.current) {
      void cancelMatchmakingQueue(queueIdRef.current);
      queueIdRef.current = null;
    }
    onCancel();
  };

  const oppTier = foundOpponent ? getRankTier(foundOpponent.elo) : null;

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="1v1 Matchmaking">
      <div className="modal-card" style={{ maxWidth: 440, textAlign: 'center', position: 'relative' }}>
        {phase === 'searching' && (
          <button
            type="button"
            className="icon-btn"
            onClick={handleCancelClick}
            aria-label="Cancel search"
            style={{ position: 'absolute', top: 14, right: 14, width: 32, height: 32 }}
          >
            <X size={15} />
          </button>
        )}

        <div
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 8,
            padding: '5px 12px',
            borderRadius: 999,
            background: 'var(--surface-subtle)',
            border: '1px solid var(--border)',
            fontSize: '0.8rem',
            fontWeight: 600,
            marginBottom: 16,
          }}
        >
          <span>{game ? game.icon : '⚔️'}</span>
          <span>{game ? game.title : 'Global 1v1 Pool'}</span>
          <span style={{ color: 'var(--ink-3)' }}>·</span>
          <span className="mono" style={{ color: 'var(--accent)' }}>
            {profile.elo} ELO
          </span>
        </div>

        {phase === 'searching' && (
          <>
            <div
              style={{
                width: 68,
                height: 68,
                margin: '4px auto 14px',
                borderRadius: '50%',
                background: 'var(--accent-muted)',
                border: '1.5px solid var(--accent)',
                display: 'grid',
                placeItems: 'center',
                color: 'var(--accent)',
                boxShadow: '0 0 24px rgba(198, 241, 53, 0.22)',
              }}
            >
              <Radar size={30} />
            </div>

            <h3 style={{ margin: '0 0 6px', fontFamily: 'var(--font-display)', fontSize: '1.25rem' }}>
              Searching for Real Player...
            </h3>
            <p style={{ margin: '0 0 18px', fontSize: '0.84rem', color: 'var(--ink-2)' }}>
              Live 1v1 PvP Queue — matching by ELO first, then 5s Blind Ban &amp; game wheel.
            </p>

            <div
              className="mono"
              style={{
                fontSize: '1.65rem',
                fontWeight: 800,
                color: 'var(--accent)',
                marginBottom: 18,
              }}
            >
              {String(Math.floor(elapsed / 60)).padStart(2, '0')}:{String(elapsed % 60).padStart(2, '0')}
            </div>

            <button
              type="button"
              className="btn btn-secondary"
              style={{ width: '100%' }}
              onClick={handleCancelClick}
            >
              Cancel Search
            </button>
          </>
        )}

        {phase === 'found' && foundOpponent && oppTier && (
          <>
            <div
              style={{
                width: 68,
                height: 68,
                margin: '4px auto 14px',
                borderRadius: '50%',
                background: 'rgba(52, 211, 153, 0.16)',
                border: '1.5px solid var(--success)',
                display: 'grid',
                placeItems: 'center',
                color: 'var(--success)',
              }}
            >
              <Users size={30} />
            </div>
            <h3 style={{ margin: '0 0 6px', fontFamily: 'var(--font-display)', fontSize: '1.3rem', color: 'var(--success)' }}>
              Opponent Found!
            </h3>
            <div style={{ fontSize: '1.05rem', fontWeight: 700, marginBottom: 4 }}>
              {foundOpponent.displayName}{' '}
              <span className="mono" style={{ color: 'var(--accent)', fontSize: '0.9rem' }}>
                {foundOpponent.tag}
              </span>
            </div>
            <div className="mono" style={{ fontSize: '0.86rem', color: 'var(--ink-2)', marginBottom: 6 }}>
              <span
                className={oppTier.isTopFlame ? 'rank-top-flame' : undefined}
                style={{ color: oppTier.isTopFlame ? undefined : oppTier.color, fontWeight: 700 }}
              >
                {oppTier.isTopFlame ? '🔥 TOP' : oppTier.name}
              </span>{' '}
              · {foundOpponent.elo} ELO
            </div>
            <div style={{ fontSize: '0.78rem', color: 'var(--ink-3)' }}>Entering live 1v1 arena...</div>
          </>
        )}
      </div>
    </div>
  );
};
