import React, { useEffect, useState } from 'react';
import {
  Ban,
  CheckCircle2,
  Crown,
  Gift,
  RefreshCw,
  Search,
  ShieldAlert,
} from 'lucide-react';
import {
  adminUpdateCloudPlayer,
  type CloudProfileRow,
  isCloudEnabled,
  searchCloudPlayers,
} from '../core/supabase';
import { getRankTier, type PlayerProfile } from '../core/ranking';
import { sound } from '../core/sound';

interface AdminDevPanelProps {
  profile: PlayerProfile;
  onSelfCloudUpdated: (row: CloudProfileRow) => void;
}

const BAN_DURATIONS = [
  { id: '15m', label: '15 min', ms: 15 * 60 * 1000 },
  { id: '1h', label: '1 hour', ms: 60 * 60 * 1000 },
  { id: '24h', label: '24 hours', ms: 24 * 60 * 60 * 1000 },
  { id: '7d', label: '7 days', ms: 7 * 24 * 60 * 60 * 1000 },
  { id: '30d', label: '30 days', ms: 30 * 24 * 60 * 60 * 1000 },
  { id: 'perm', label: 'Permanent', ms: null },
] as const;

export const AdminDevPanel: React.FC<AdminDevPanelProps> = ({
  profile,
  onSelfCloudUpdated,
}) => {
  const [query, setQuery] = useState('');
  const [cloudPlayers, setCloudPlayers] = useState<CloudProfileRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const [banReasonDraft, setBanReasonDraft] = useState('Violation of fair play rules');
  const [banDurationId, setBanDurationId] = useState<string>('24h');

  // Per-row manual ELO & Level drafts
  const [eloDrafts, setEloDrafts] = useState<Record<string, string>>({});
  const [levelDrafts, setLevelDrafts] = useState<Record<string, string>>({});

  const loadPlayers = async (q = query) => {
    if (!isCloudEnabled) return;
    setLoading(true);
    const rows = await searchCloudPlayers(q);
    setCloudPlayers(rows);
    setLoading(false);
  };

  useEffect(() => {
    void loadPlayers('');
  }, []);

  const handleCloudAction = async (
    target: CloudProfileRow,
    patch: Parameters<typeof adminUpdateCloudPlayer>[1],
    successLabel: string
  ) => {
    sound.click();
    setStatusMsg(null);
    const res = await adminUpdateCloudPlayer(target.id, patch);
    if (!res.ok) {
      sound.error();
      setStatusMsg(`Error: ${res.error}`);
      return;
    }
    sound.move();
    setStatusMsg(`${successLabel} (${target.display_name}${target.tag})`);
    if (res.row) {
      const updated = res.row;
      setCloudPlayers((prev) => prev.map((r) => (r.id === target.id ? updated : r)));
      if (updated.id === profile.accountId) {
        onSelfCloudUpdated(updated);
      }
    }
  };

  const computeBannedUntil = (): string | null => {
    const dur = BAN_DURATIONS.find((d) => d.id === banDurationId);
    if (!dur || dur.ms === null) return null;
    return new Date(Date.now() + dur.ms).toISOString();
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      {/* Header & Search */}
      <div
        className="editorial-card"
        style={{
          borderColor: 'rgba(198, 241, 53, 0.4)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 16,
          flexWrap: 'wrap',
        }}
      >
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <ShieldAlert size={18} style={{ color: 'var(--accent)' }} />
            <h2 style={{ margin: 0, fontFamily: 'var(--font-display)', fontSize: '1.35rem' }}>
              DEV Database Console
            </h2>
          </div>
          <p style={{ margin: '4px 0 0', fontSize: '0.86rem', color: 'var(--ink-2)' }}>
            Search any player in Supabase by name, #TAG, or email to set ELO/Level, grant Supporter Pack, or issue timed bans.
          </p>
        </div>

        <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
          <div style={{ position: 'relative', width: 250 }}>
            <Search
              size={14}
              style={{
                position: 'absolute',
                left: 11,
                top: '50%',
                transform: 'translateY(-50%)',
                color: 'var(--ink-3)',
              }}
            />
            <input
              type="text"
              className="text-input"
              placeholder="Search name, #TAG, or email..."
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') void loadPlayers(query);
              }}
              style={{ padding: '8px 11px 8px 32px', fontSize: '0.84rem' }}
            />
          </div>
          <button
            type="button"
            className="btn btn-primary btn-sm"
            onClick={() => void loadPlayers(query)}
            disabled={loading}
          >
            <RefreshCw size={14} /> {loading ? 'Searching...' : 'Search DB'}
          </button>
        </div>
      </div>

      {/* Ban Controls (Duration + Reason) */}
      <div
        className="editorial-card"
        style={{
          padding: '16px 20px',
          display: 'flex',
          flexDirection: 'column',
          gap: 12,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
          <span style={{ fontSize: '0.82rem', color: 'var(--ink-3)', fontWeight: 600 }}>
            Ban Duration:
          </span>
          <div className="filter-pills">
            {BAN_DURATIONS.map((d) => (
              <button
                key={d.id}
                type="button"
                className={`filter-pill ${banDurationId === d.id ? 'active' : ''}`}
                onClick={() => setBanDurationId(d.id)}
              >
                {d.label}
              </button>
            ))}
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
          <span style={{ fontSize: '0.82rem', color: 'var(--ink-3)', fontWeight: 600 }}>
            Ban Reason:
          </span>
          <input
            type="text"
            className="text-input"
            value={banReasonDraft}
            onChange={(e) => setBanReasonDraft(e.target.value)}
            style={{ maxWidth: 380, padding: '6px 10px', fontSize: '0.84rem' }}
          />
          {statusMsg && (
            <span
              style={{
                marginLeft: 'auto',
                fontSize: '0.82rem',
                fontWeight: 600,
                color: statusMsg.startsWith('Error') ? 'var(--danger)' : 'var(--accent)',
              }}
            >
              {statusMsg}
            </span>
          )}
        </div>
      </div>

      {/* Players List */}
      <div className="editorial-card" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        <div style={{ fontSize: '0.82rem', color: 'var(--ink-3)', fontWeight: 600 }}>
          Supabase Cloud Players ({cloudPlayers.length})
        </div>

        {cloudPlayers.length === 0 ? (
          <div style={{ padding: 24, textAlign: 'center', color: 'var(--ink-3)', fontSize: '0.88rem' }}>
            No players found matching &quot;{query}&quot;.
          </div>
        ) : (
          cloudPlayers.map((row) => {
            const tier = getRankTier(row.elo);
            const eloVal = eloDrafts[row.id] ?? String(row.elo);
            const lvlVal = levelDrafts[row.id] ?? String(row.level);
            const isActivelyBanned =
              row.is_banned && (!row.banned_until || new Date(row.banned_until).getTime() > Date.now());

            return (
              <div
                key={row.id}
                style={{
                  padding: '16px 18px',
                  borderRadius: 12,
                  background: isActivelyBanned ? 'rgba(248, 113, 113, 0.08)' : 'var(--surface-subtle)',
                  border: isActivelyBanned
                    ? '1px solid rgba(248, 113, 113, 0.35)'
                    : '1px solid var(--border)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 12,
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                    <strong>{row.display_name}</strong>
                    <span className="mono" style={{ color: 'var(--accent)', fontSize: '0.82rem' }}>
                      {row.tag}
                    </span>
                    <span style={{ fontSize: '0.78rem', color: 'var(--ink-3)' }}>{row.email}</span>
                    {row.role === 'dev' && (
                      <span className="tier-chip" style={{ background: 'var(--accent-muted)', color: 'var(--accent)' }}>
                        [DEV]
                      </span>
                    )}
                    {row.supporter_unlocked && (
                      <span className="tier-chip" style={{ background: 'rgba(197, 160, 89, 0.16)', color: '#D4AF6A' }}>
                        Supporter
                      </span>
                    )}
                    {isActivelyBanned && (
                      <span className="tier-chip" style={{ background: 'var(--danger-bg)', color: 'var(--danger)' }}>
                        BANNED {row.banned_until ? `until ${new Date(row.banned_until).toLocaleString()}` : '(Permanent)'}
                      </span>
                    )}
                  </div>
                  <div className="mono" style={{ fontSize: '0.84rem' }}>
                    <span style={{ color: tier.color, fontWeight: 700 }}>{tier.name}</span> {row.elo} ELO · Lv.{row.level} ({row.xp} XP)
                  </div>
                </div>

                {/* Manual ELO & Level Controls */}
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <span style={{ fontSize: '0.76rem', color: 'var(--ink-3)' }}>ELO</span>
                    <input
                      type="number"
                      min={0}
                      max={9999}
                      className="text-input mono"
                      value={eloVal}
                      onChange={(e) => setEloDrafts((p) => ({ ...p, [row.id]: e.target.value }))}
                      style={{ width: 84, padding: '5px 8px', fontSize: '0.82rem' }}
                    />
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() => {
                        const num = Math.max(0, parseInt(eloVal, 10) || 0);
                        void handleCloudAction(row, { elo: num }, `Set ELO to ${num}`);
                      }}
                    >
                      Set ELO
                    </button>
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <span style={{ fontSize: '0.76rem', color: 'var(--ink-3)' }}>Level</span>
                    <input
                      type="number"
                      min={1}
                      max={999}
                      className="text-input mono"
                      value={lvlVal}
                      onChange={(e) => setLevelDrafts((p) => ({ ...p, [row.id]: e.target.value }))}
                      style={{ width: 70, padding: '5px 8px', fontSize: '0.82rem' }}
                    />
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() => {
                        const lvl = Math.max(1, parseInt(lvlVal, 10) || 1);
                        void handleCloudAction(row, { level: lvl, xp: 0 }, `Set Level to ${lvl}`);
                      }}
                    >
                      Set Level
                    </button>
                  </div>
                </div>

                {/* Role, Supporter & Timed Ban Actions */}
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() =>
                      void handleCloudAction(
                        row,
                        { supporterUnlocked: !row.supporter_unlocked },
                        row.supporter_unlocked ? 'Revoked Supporter Pack' : 'Granted Supporter Pack'
                      )
                    }
                  >
                    <Gift size={13} /> {row.supporter_unlocked ? 'Revoke Supporter' : 'Grant Supporter Pack'}
                  </button>

                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() =>
                      void handleCloudAction(
                        row,
                        {
                          role: row.role === 'dev' ? 'player' : 'dev',
                          grantTitleId: row.role === 'dev' ? 'challenger' : 'dev',
                        },
                        row.role === 'dev' ? 'Removed DEV role' : 'Granted DEV role & title'
                      )
                    }
                  >
                    <Crown size={13} /> {row.role === 'dev' ? 'Remove DEV' : 'Make DEV'}
                  </button>

                  <button
                    type="button"
                    className={`btn btn-sm ${isActivelyBanned ? 'btn-success' : 'btn-danger'}`}
                    onClick={() => {
                      const until = isActivelyBanned ? null : computeBannedUntil();
                      const durLabel = BAN_DURATIONS.find((d) => d.id === banDurationId)?.label || 'Permanent';
                      void handleCloudAction(
                        row,
                        {
                          isBanned: !isActivelyBanned,
                          banReason: isActivelyBanned ? null : banReasonDraft,
                          bannedUntil: until,
                        },
                        isActivelyBanned ? 'Unbanned player' : `Banned player (${durLabel})`
                      );
                    }}
                  >
                    {isActivelyBanned ? <CheckCircle2 size={13} /> : <Ban size={13} />}
                    {isActivelyBanned ? 'Unban' : `Ban (${BAN_DURATIONS.find((d) => d.id === banDurationId)?.label})`}
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};
