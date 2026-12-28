import React, { useMemo, useRef, useState } from 'react';
import { ArrowDownToLine, Search } from 'lucide-react';
import { getFrameById, type PlayerProfile } from '../core/ranking';
import { getGlobalTop100, getPerGameTop100 } from '../core/leaderboard';
import { GAMES } from '../games/registry';

interface LeaderboardViewProps {
  profile: PlayerProfile;
  allAccounts: PlayerProfile[];
}

export const LeaderboardView: React.FC<LeaderboardViewProps> = ({ profile, allAccounts }) => {
  const [boardTab, setBoardTab] = useState<'global' | string>('global');
  const [query, setQuery] = useState('');
  const userRowRef = useRef<HTMLTableRowElement | null>(null);
  const tableScrollRef = useRef<HTMLDivElement | null>(null);

  const handleSelectBoardTab = (tab: 'global' | string) => {
    setBoardTab(tab);
    if (tableScrollRef.current) {
      tableScrollRef.current.scrollTop = 0;
    }
  };

  const entries = useMemo(() => {
    if (boardTab === 'global') {
      return getGlobalTop100(profile, allAccounts);
    }
    return getPerGameTop100(boardTab, profile, allAccounts);
  }, [boardTab, profile, allAccounts]);

  const userEntry = useMemo(() => entries.find((e) => e.isUser), [entries]);

  const filteredEntries = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return entries;
    return entries.filter(
      (e) =>
        e.displayName.toLowerCase().includes(q) ||
        e.titleLabel.toLowerCase().includes(q) ||
        e.tier.name.toLowerCase().includes(q)
    );
  }, [entries, query]);

  const activeGame = GAMES.find((g) => g.id === boardTab);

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
            {boardTab === 'global'
              ? 'Global Top 100'
              : `${activeGame?.title ?? 'Game'} · Top 100`}
          </h2>
          <p style={{ margin: 0, color: 'var(--ink-2)', fontSize: '0.9rem' }}>
            {boardTab === 'global'
              ? 'Live standings across all 7 games ranked by Global ELO.'
              : `Dedicated ladder for ${activeGame?.title} based on game rating and wins.`}
          </p>
        </div>

        {userEntry && (
          <div style={{ display: 'flex', alignItems: 'center', gap: 18, flexWrap: 'wrap' }}>
            <div className="rank-metric">
              <span className="rank-metric-label">Your Position</span>
              <span className="rank-metric-value" style={{ fontSize: '1.25rem' }}>
                #{userEntry.rank}{' '}
                <span style={{ color: 'var(--ink-3)', fontWeight: 500, fontSize: '0.88rem' }}>
                  / {entries.length}
                </span>
              </span>
            </div>
            <div className="rank-metric">
              <span className="rank-metric-label">{boardTab === 'global' ? 'Global ELO' : 'Game Rating'}</span>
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

      {/* Board Selector: Global + Each of the 7 Games */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 14,
          flexWrap: 'wrap',
        }}
      >
        <div className="filter-pills">
          <button
            type="button"
            className={`filter-pill ${boardTab === 'global' ? 'active' : ''}`}
            onClick={() => handleSelectBoardTab('global')}
          >
            Global Top 100
          </button>
          {GAMES.map((g) => (
            <button
              key={g.id}
              type="button"
              className={`filter-pill ${boardTab === g.id ? 'active' : ''}`}
              onClick={() => handleSelectBoardTab(g.id)}
            >
              {g.title}
            </button>
          ))}
        </div>

        <div style={{ position: 'relative', width: 220 }}>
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
            placeholder="Filter player or tier..."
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
                <th style={{ textAlign: 'right' }}>{boardTab === 'global' ? 'ELO' : 'Rating'}</th>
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
    </div>
  );
};
