import React, { useEffect, useMemo, useState } from 'react';
import { Swords, Trophy } from 'lucide-react';
import { getRankTier, type PerGameStats, type PlayerProfile } from '../core/ranking';
import { type MatchmakingOpponent, supabase } from '../core/supabase';
import { GAMES } from '../games/registry';

interface MatchFoundCardProps {
  profile: PlayerProfile;
  opponent: MatchmakingOpponent;
  subtitle?: string;
}

export const MatchFoundCard: React.FC<MatchFoundCardProps> = ({
  profile,
  opponent,
  subtitle = 'Entering 5s Blind Ban phase...',
}) => {
  const [topGames, setTopGames] = useState<Array<{ id: string; icon: string; title: string; wins: number; played: number }>>([]);
  const [loaded, setLoaded] = useState(false);

  const oppTier = getRankTier(opponent.elo);

  // Compute personal Head-to-Head W-L-D record vs this opponent from player's match history
  const h2h = useMemo(() => {
    const oppLower = opponent.displayName.trim().toLowerCase();
    let wins = 0;
    let losses = 0;
    let draws = 0;
    for (const h of profile.history) {
      if (h.opponentName.trim().toLowerCase() === oppLower) {
        if (h.outcome === 'win') wins++;
        else if (h.outcome === 'loss') losses++;
        else draws++;
      }
    }
    return { wins, losses, draws, total: wins + losses + draws };
  }, [profile.history, opponent.displayName]);

  useEffect(() => {
    let active = true;
    (async () => {
      if (!supabase) {
        setLoaded(true);
        return;
      }
      const { data } = await supabase
        .from('profiles')
        .select('game_stats')
        .eq('id', opponent.id)
        .maybeSingle();

      if (!active) return;
      const statsMap = (data?.game_stats || {}) as Record<string, PerGameStats>;
      const ranked = GAMES.map((g) => {
        const s = statsMap[g.id];
        return {
          id: g.id,
          icon: g.icon,
          title: g.title,
          wins: s?.wins ?? 0,
          played: s?.played ?? 0,
        };
      })
        .filter((g) => g.wins > 0)
        .sort((a, b) => b.wins - a.wins || b.played - a.played)
        .slice(0, 3);

      setTopGames(ranked);
      setLoaded(true);
    })();
    return () => {
      active = false;
    };
  }, [opponent.id]);

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Match Found">
      <div
        className="modal-card"
        style={{
          maxWidth: 440,
          textAlign: 'center',
          padding: 26,
          borderColor: 'var(--accent)',
          boxShadow: '0 0 42px rgba(198, 241, 53, 0.22)',
        }}
      >
        <div
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 6,
            fontSize: '0.74rem',
            fontWeight: 800,
            letterSpacing: '0.1em',
            color: 'var(--accent)',
            textTransform: 'uppercase',
            marginBottom: 8,
          }}
        >
          <Swords size={14} /> MATCH FOUND
        </div>

        <div
          style={{
            fontFamily: 'var(--font-display)',
            fontSize: '1.7rem',
            fontWeight: 800,
            lineHeight: 1.15,
          }}
        >
          {opponent.displayName}
        </div>
        <div className="mono" style={{ fontSize: '0.92rem', color: 'var(--accent)', fontWeight: 700, marginTop: 2 }}>
          {opponent.tag}
        </div>

        <div className="mono" style={{ fontSize: '0.92rem', color: 'var(--ink-2)', marginTop: 8, marginBottom: 16 }}>
          <span
            className={oppTier.isTopFlame ? 'rank-top-flame' : undefined}
            style={{ color: oppTier.isTopFlame ? undefined : oppTier.color, fontWeight: 700 }}
          >
            {oppTier.isTopFlame ? '🔥 TOP' : oppTier.name}
          </span>{' '}
          · <strong>{opponent.elo} ELO</strong>
        </div>

        {/* Head-to-Head vs You */}
        <div
          style={{
            padding: '10px 14px',
            borderRadius: 11,
            background: h2h.total > 0 ? 'rgba(198, 241, 53, 0.08)' : 'var(--surface-subtle)',
            border: h2h.total > 0 ? '1px solid rgba(198, 241, 53, 0.35)' : '1px solid var(--border)',
            marginBottom: 14,
            fontSize: '0.84rem',
          }}
        >
          {h2h.total > 0 ? (
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ color: 'var(--ink-2)', fontWeight: 600 }}>Your Record vs {opponent.displayName}</span>
              <span className="mono" style={{ fontWeight: 800, color: 'var(--accent)' }}>
                {h2h.wins}W – {h2h.losses}L{h2h.draws > 0 ? ` – ${h2h.draws}D` : ''}
              </span>
            </div>
          ) : (
            <span style={{ color: 'var(--ink-3)', fontWeight: 600 }}>
              First time facing {opponent.displayName} — no previous matches
            </span>
          )}
        </div>

        {/* Opponent's Top 3 Most-Won Games (Scouting Intel for Blind Ban!) */}
        <div
          style={{
            padding: 12,
            borderRadius: 11,
            background: 'var(--surface-subtle)',
            border: '1px solid var(--border)',
            marginBottom: 14,
            textAlign: 'left',
          }}
        >
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 6,
              fontSize: '0.72rem',
              fontWeight: 700,
              color: 'var(--ink-3)',
              textTransform: 'uppercase',
              letterSpacing: '0.05em',
              marginBottom: 8,
            }}
          >
            <Trophy size={12} style={{ color: '#FACC15' }} /> Opponent&apos;s Top 3 Games (Most Wins)
          </div>

          {!loaded ? (
            <div style={{ fontSize: '0.8rem', color: 'var(--ink-3)' }}>Loading scouting report...</div>
          ) : topGames.length === 0 ? (
            <div style={{ fontSize: '0.8rem', color: 'var(--ink-3)' }}>No recorded game wins yet.</div>
          ) : (
            <div style={{ display: 'grid', gridTemplateColumns: `repeat(${topGames.length}, minmax(0, 1fr))`, gap: 8 }}>
              {topGames.map((g, idx) => (
                <div
                  key={g.id}
                  style={{
                    padding: '8px 6px',
                    borderRadius: 9,
                    background: 'var(--surface)',
                    border: idx === 0 ? '1px solid rgba(250, 204, 21, 0.45)' : '1px solid var(--border)',
                    textAlign: 'center',
                  }}
                >
                  <div style={{ fontSize: '1.25rem' }}>{g.icon}</div>
                  <div
                    style={{
                      fontSize: '0.72rem',
                      fontWeight: 700,
                      marginTop: 2,
                      whiteSpace: 'nowrap',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                    }}
                  >
                    {g.title}
                  </div>
                  <div className="mono" style={{ fontSize: '0.74rem', fontWeight: 800, color: 'var(--success)', marginTop: 2 }}>
                    {g.wins}W
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div style={{ fontSize: '0.78rem', color: 'var(--ink-3)' }}>{subtitle}</div>
      </div>
    </div>
  );
};
