import React, { useEffect, useRef, useState } from 'react';
import { Bot, Radar, Users, X } from 'lucide-react';
import type { GameModule } from '../core/types';
import { getRankTier, type PlayerProfile } from '../core/ranking';
import {
  cancelMatchmakingQueue,
  joinMatchmakingQueue,
  type MatchmakingOpponent,
  pollMatchmakingQueue,
} from '../core/supabase';
import { sound } from '../core/sound';

const SEARCH_TIMEOUT_SEC = 15;

interface MatchmakingModalProps {
  game: GameModule;
  profile: PlayerProfile;
  onMatched: (opponent: MatchmakingOpponent | null, roomId?: string) => void;
  onCancel: () => void;
}

export const MatchmakingModal: React.FC<MatchmakingModalProps> = ({
  game,
  profile,
  onMatched,
  onCancel,
}) => {
  const [elapsed, setElapsed] = useState(0);
  const [phase, setPhase] = useState<'searching' | 'found' | 'ai_fallback'>('searching');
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
        if (!cancelled) onMatched(opp, roomId);
      }, 1150);
    };

    const triggerAiFallback = () => {
      if (settledRef.current || cancelled) return;
      settledRef.current = true;
      if (pollTimer) window.clearInterval(pollTimer);
      if (tickTimer) window.clearInterval(tickTimer);
      if (queueIdRef.current) {
        void cancelMatchmakingQueue(queueIdRef.current);
        queueIdRef.current = null;
      }
      setPhase('ai_fallback');
      sound.click();
      launchTimer = window.setTimeout(() => {
        if (!cancelled) onMatched(null);
      }, 900);
    };

    (async () => {
      const joinRes = await joinMatchmakingQueue(game.id);
      if (cancelled || settledRef.current) return;

      if (joinRes.ok && joinRes.matched && joinRes.opponent) {
        triggerFound(joinRes.opponent, joinRes.roomId);
        return;
      }

      if (joinRes.queueId) {
        queueIdRef.current = joinRes.queueId;
      }

      // Poll Supabase every 1.5s for a real player match
      pollTimer = window.setInterval(async () => {
        if (settledRef.current || cancelled || !queueIdRef.current) return;
        const pollRes = await pollMatchmakingQueue(queueIdRef.current);
        if (pollRes.ok && pollRes.matched && pollRes.opponent) {
          triggerFound(pollRes.opponent, pollRes.roomId);
        }
      }, 1500);
    })();

    // 1-second visual timer up to 15 seconds
    tickTimer = window.setInterval(() => {
      setElapsed((prev) => {
        const next = prev + 1;
        if (next >= SEARCH_TIMEOUT_SEC) {
          triggerAiFallback();
          return SEARCH_TIMEOUT_SEC;
        }
        return next;
      });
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
  }, [game.id]);

  const handleCancelClick = () => {
    sound.click();
    settledRef.current = true;
    if (queueIdRef.current) {
      void cancelMatchmakingQueue(queueIdRef.current);
      queueIdRef.current = null;
    }
    onCancel();
  };

  const remaining = Math.max(0, SEARCH_TIMEOUT_SEC - elapsed);
  const progressPct = Math.min(100, Math.round((elapsed / SEARCH_TIMEOUT_SEC) * 100));
  const oppTier = foundOpponent ? getRankTier(foundOpponent.elo) : null;

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Matchmaking">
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
          <span>{game.icon}</span>
          <span>{game.title}</span>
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
              Looking for an online opponent near your ELO. AI fallback triggers after {SEARCH_TIMEOUT_SEC}s.
            </p>

            <div
              className="mono"
              style={{
                fontSize: '1.65rem',
                fontWeight: 800,
                color: 'var(--accent)',
                marginBottom: 10,
              }}
            >
              00:{String(elapsed).padStart(2, '0')} / 00:{SEARCH_TIMEOUT_SEC}
            </div>

            <div
              style={{
                height: 7,
                borderRadius: 999,
                background: 'var(--surface-subtle)',
                border: '1px solid var(--border)',
                overflow: 'hidden',
                marginBottom: 12,
              }}
            >
              <div
                style={{
                  width: `${progressPct}%`,
                  height: '100%',
                  background: 'var(--accent)',
                  transition: 'width 0.35s ease',
                }}
              />
            </div>

            <div style={{ fontSize: '0.76rem', color: 'var(--ink-3)', marginBottom: 18 }}>
              {remaining > 0
                ? `Pit AI fallback in ${remaining}s if no player joins`
                : 'Switching to Pit AI...'}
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
            <div style={{ fontSize: '0.78rem', color: 'var(--ink-3)' }}>Entering arena...</div>
          </>
        )}

        {phase === 'ai_fallback' && (
          <>
            <div
              style={{
                width: 68,
                height: 68,
                margin: '4px auto 14px',
                borderRadius: '50%',
                background: 'var(--surface-subtle)',
                border: '1.5px solid var(--border-strong)',
                display: 'grid',
                placeItems: 'center',
                color: 'var(--ink-2)',
              }}
            >
              <Bot size={30} />
            </div>
            <h3 style={{ margin: '0 0 6px', fontFamily: 'var(--font-display)', fontSize: '1.22rem' }}>
              No Real Player Found (15s)
            </h3>
            <p style={{ margin: 0, fontSize: '0.84rem', color: 'var(--ink-2)' }}>
              Launching match against <strong style={{ color: 'var(--accent)' }}>Pit AI</strong>...
            </p>
          </>
        )}
      </div>
    </div>
  );
};
