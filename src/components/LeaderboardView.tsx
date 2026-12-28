import React, { useMemo, useRef, useState } from 'react';
import { ArrowDownToLine, Search } from 'lucide-react';
import { getFrameById, type PlayerProfile } from '../core/ranking';
import { getAllRankedPlayers } from '../core/leaderboard';
import { PlayerProfileModal } from './PlayerProfileModal';
import { sound } from '../core/sound';

interface LeaderboardViewProps {
  profile: PlayerProfile;
  allAccounts: PlayerProfile[];
}

export const LeaderboardView: React.FC<LeaderboardViewProps> = ({ profile, allAccounts }) => {
  const [query, setQuery] = useState('');
  const [selectedPlayer, setSelectedPlayer] = useState<{ profile: PlayerProfile; rank: number } | null>(null);
  const userRowRef = useRef<HTMLTableRowElement | null>(null);
  const tableScrollRef = useRef<HTMLDivElement | null>(null);

  const allEntries = useMemo(() => getAllRankedPlayers(profile, allAccounts), [profile, allAccounts]);
  const accountById = useMemo(() => {
    const map = new Map<string, PlayerProfile>();
    for (const acc of allAccounts) map.set(acc.accountId, acc);
    map.set(profile.accountId, profile);
    return map;
  }, [allAccounts, profile]);

  const userEntry = useMemo(() => allEntries.find((e) => e.isUser), [allEntries]);

  // Default view = Top 100; searching filters across ALL registered players!
  const filteredEntries = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return allEntries.slice(0, 100);
    return allEntries.filter(
      (e) =>
        e.displayName.toLowerCase().includes(q) ||
        e.tag.toLowerCase().includes(q) ||
        e.titleLabel.toLowerCase().includes(q) ||
        e.tier.name.toLowerCase().includes(q)
    );
  }, [allEntries, query]);

  const scrollToUser = () => {
    setQuery('');
    window.setTimeout(() => {
      userRowRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 30);
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 24, width: '100%' }}>
      {/* Header Strip */}
      <div
        className="editorial-card"
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 20,
          flexWrap: 'wrap',
        }}
      >
        <div>
          <h2
            style={{
              margin: '0 0 6px',
              fontFamily: 'var(--font-display)',
              fontSize: '1.55rem',
              fontWeight: 800,
              letterSpacing: '-0.03em',
            }}
          >
            Global Top 100
          </h2>
          <p style={{ margin: 0, color: 'var(--ink-2)', fontSize: '0.9rem' }}>
            Showing Top 100 by ELO — search to find any of the {allEntries.length} registered players. Click any player to view profile.
          </p>
        </div>

        {userEntry && (
          <div style={{ display: 'flex', alignItems: 'center', gap: 18, flexWrap: 'wrap' }}>
            <div className="rank-metric">
              <span className="rank-metric-label">Your Position</span>
              <span className="rank-metric-value" style={{ fontSize: '1.25rem' }}>
                #{userEntry.rank}{' '}
                <span style={{ color: 'var(--ink-3)', fontWeight: 500, fontSize: '0.88rem' }}>
                  / {allEntries.length}
                </span>
              </span>
            </div>
            <div className="rank-metric">
              <span className="rank-metric-label">Global ELO</span>
              <span className="rank-metric-value" style={{ fontSize: '1.25rem' }}>
                {userEntry.elo}
              </span>
            </div>
            <button type="button" className="btn btn-secondary btn-sm" onClick={scrollToUser}>
              <ArrowDownToLine size={14} /> Jump to Me
            </button>
          </div>
        )}
      </div>

      {/* Clean Search Bar */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'flex-end',
          gap: 14,
          flexWrap: 'wrap',
        }}
      >
        <div style={{ position: 'relative', width: 260 }}>
          <Search
            size={14}
            style={{
              position: 'absolute',
              left: 11,
              top: '50%',
              transform: 'translateY(-50%)',
              color: 'var(--ink-3)',
              pointerEvents: 'none',
            }}
          />
          <input
            type="text"
            className="text-input"
            placeholder="Search any player, #TAG or tier..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            style={{ padding: '7px 11px 7px 32px', fontSize: '0.84rem' }}
          />
        </div>
      </div>

      {/* Top 100 Table */}
      <div
        className="editorial-card"
        style={{ padding: 0, overflow: 'hidden' }}
      >
        <div ref={tableScrollRef} style={{ maxHeight: 580, overflowY: 'auto' }}>
          <table className="data-table">
            <thead>
              <tr>
                <th style={{ width: 64 }}>Rank</th>
                <th>Player</th>
                <th>Tier</th>
                <th style={{ textAlign: 'right' }}>ELO</th>
                <th style={{ textAlign: 'right' }}>W–L</th>
                <th style={{ textAlign: 'right' }}>Win %</th>
                <th style={{ textAlign: 'right' }}>Best Streak</th>
              </tr>
            </thead>
            <tbody>
              {filteredEntries.map((entry) => {
                const frame = getFrameById(entry.frameId);
                return (
                  <tr
                    key={entry.id}
                    ref={entry.isUser ? userRowRef : undefined}
                    className={entry.isUser ? 'row-user' : undefined}
                    onClick={() => {
                      const target = accountById.get(entry.id);
                      if (target) {
                        sound.click();
                        setSelectedPlayer({ profile: target, rank: entry.rank });
                      }
                    }}
                    style={{ cursor: 'pointer' }}
                    title="Click to inspect full player profile"
                  >
                    <td className="mono" style={{ fontWeight: entry.rank <= 3 || entry.isUser ? 700 : 500 }}>
                      {entry.rank <= 3 ? `#${entry.rank}` : entry.rank}
                    </td>
                    <td>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                        <div
                          className="avatar-badge sm"
                          style={{
                            overflow: 'hidden',
                            border: frame.border,
                            boxShadow: frame.ring,
                            background: frame.bg,
                            color: '#F4F4F6',
                          }}
                        >
                          {entry.customAvatarUrl ? (
                            <img
                              src={entry.customAvatarUrl}
                              alt="Avatar"
                              style={{ width: '100%', height: '100%', objectFit: 'cover', borderRadius: 'inherit', display: 'block' }}
                            />
                          ) : (
                            entry.avatar
                          )}
                        </div>
                        <div>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                            <span
                              className={entry.nameColorClass}
                              style={{ fontWeight: 700, color: entry.nameColorClass ? undefined : entry.nameColorHex }}
                            >
                              {entry.displayName}
                            </span>
                            {entry.isUser && (
                              <span
                                style={{
                                  fontSize: '0.7rem',
                                  fontWeight: 600,
                                  padding: '1px 6px',
                                  borderRadius: 5,
                                  background: '#F4F4F6',
                                  color: '#0B0B0D',
                                }}
                              >
                                You
                              </span>
                            )}
                          </div>
                          <div style={{ fontSize: '0.75rem', color: 'var(--ink-3)' }}>
                            {entry.titleLabel}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td>
                      <span
                        className={`tier-chip ${entry.tier.isTopFlame ? 'rank-top-flame' : ''}`}
                        style={{ background: entry.tier.bg, color: entry.tier.isTopFlame ? undefined : entry.tier.color }}
                      >
                        {entry.tier.isTopFlame ? '🔥 TOP' : entry.tier.name}
                      </span>
                    </td>
                    <td className="mono" style={{ textAlign: 'right', fontWeight: 700 }}>
                      {entry.elo}
                    </td>
                    <td className="mono" style={{ textAlign: 'right', color: 'var(--ink-2)' }}>
                      {entry.wins}–{entry.losses}
                    </td>
                    <td className="mono" style={{ textAlign: 'right', color: 'var(--ink-2)' }}>
                      {entry.winRate}%
                    </td>
                    <td className="mono" style={{ textAlign: 'right', color: 'var(--ink-2)' }}>
                      {entry.bestStreak}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {selectedPlayer && (
        <PlayerProfileModal
          viewer={profile}
          target={selectedPlayer.profile}
          globalRank={selectedPlayer.rank}
          onClose={() => setSelectedPlayer(null)}
        />
      )}
    </div>
  );
};
