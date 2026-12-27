import React, { useEffect, useState } from 'react';
import {
  Ban,
  CheckCircle2,
  Crown,
  Gift,
  RefreshCw,
  Search,
  ShieldAlert,
  Sparkles,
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
  localAccounts: PlayerProfile[];
  onLocalAdminPatch: (
    accountId: string,
    patch: {
      isBanned?: boolean;
      banReason?: string;
      supporterUnlocked?: boolean;
      role?: 'player' | 'dev';
      elo?: number;
      addXp?: number;
      grantTitleId?: string;
    }
  ) => void;
}

export const AdminDevPanel: React.FC<AdminDevPanelProps> = ({
  profile,
  localAccounts,
  onLocalAdminPatch,
}) => {
  const [query, setQuery] = useState('');
  const [cloudPlayers, setCloudPlayers] = useState<CloudProfileRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [banReasonDraft, setBanReasonDraft] = useState('Violation of fair play rules');

  const isCloudSignedIn = isCloudEnabled && profile.authProvider === 'email';

  const loadPlayers = async (q = query) => {
    if (!isCloudSignedIn) return;
    setLoading(true);
    const rows = await searchCloudPlayers(q);
    setCloudPlayers(rows);
    setLoading(false);
  };

  useEffect(() => {
    if (isCloudSignedIn) {
      void loadPlayers('');
    }
  }, [isCloudSignedIn]);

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
      setCloudPlayers((prev) => prev.map((r) => (r.id === target.id ? res.row! : r)));
    }
  };

  // Fallback list for local accounts if not signed into Supabase Cloud
  const filteredLocal = localAccounts.filter((a) => {
    const q = query.trim().toLowerCase();
    if (!q) return true;
    return (
      a.customization.displayName.toLowerCase().includes(q) ||
      a.tag.toLowerCase().includes(q) ||
      (a.email || '').toLowerCase().includes(q)
    );
  });

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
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
            {isCloudSignedIn
              ? 'Connected to Supabase Cloud — search any player by name, #TAG, or email to grant items, adjust ELO, or ban.'
              : 'Sign in with your Email & Password account in Settings to manage live Supabase Cloud players (currently showing local accounts).'}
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
                if (e.key === 'Enter' && isCloudSignedIn) void loadPlayers(query);
              }}
              style={{ padding: '8px 11px 8px 32px', fontSize: '0.84rem' }}
            />
          </div>
          {isCloudSignedIn && (
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={() => void loadPlayers(query)}
              disabled={loading}
            >
              <RefreshCw size={14} /> {loading ? 'Searching...' : 'Search DB'}
            </button>
          )}
        </div>
      </div>

      {/* Ban Reason Input */}
      <div
        className="editorial-card"
        style={{
          padding: '14px 20px',
          display: 'flex',
          alignItems: 'center',
          gap: 12,
          flexWrap: 'wrap',
        }}
      >
        <span style={{ fontSize: '0.82rem', color: 'var(--ink-3)', fontWeight: 600 }}>
          Default Ban Reason:
        </span>
        <input
          type="text"
          className="text-input"
          value={banReasonDraft}
          onChange={(e) => setBanReasonDraft(e.target.value)}
          style={{ maxWidth: 340, padding: '6px 10px', fontSize: '0.84rem' }}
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

      {/* Cloud Players List */}
      {isCloudSignedIn ? (
        <div className="editorial-card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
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
              return (
                <div
                  key={row.id}
                  style={{
                    padding: '14px 16px',
                    borderRadius: 12,
                    background: row.is_banned ? 'rgba(248, 113, 113, 0.08)' : 'var(--surface-subtle)',
                    border: row.is_banned
                      ? '1px solid rgba(248, 113, 113, 0.35)'
                      : '1px solid var(--border)',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 10,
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
                      {row.is_banned && (
                        <span className="tier-chip" style={{ background: 'var(--danger-bg)', color: 'var(--danger)' }}>
                          BANNED
                        </span>
                      )}
                    </div>
                    <div className="mono" style={{ fontSize: '0.84rem' }}>
                      <span style={{ color: tier.color, fontWeight: 700 }}>{tier.name}</span> {row.elo} ELO · Lv.{row.level}
                    </div>
                  </div>

                  {/* Admin Action Buttons */}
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
                      className="btn btn-secondary btn-sm"
                      onClick={() =>
                        void handleCloudAction(row, { elo: row.elo + 100 }, 'Added +100 ELO')
                      }
                    >
                      +100 ELO
                    </button>

                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() =>
                        void handleCloudAction(row, { addXp: 250 }, 'Granted +250 XP')
                      }
                    >
                      <Sparkles size={13} /> +250 XP
                    </button>

                    <button
                      type="button"
                      className={`btn btn-sm ${row.is_banned ? 'btn-success' : 'btn-danger'}`}
                      onClick={() =>
                        void handleCloudAction(
                          row,
                          {
                            isBanned: !row.is_banned,
                            banReason: row.is_banned ? null : banReasonDraft,
                          },
                          row.is_banned ? 'Unbanned player' : 'Banned player'
                        )
                      }
                    >
                      {row.is_banned ? <CheckCircle2 size={13} /> : <Ban size={13} />}
                      {row.is_banned ? 'Unban' : 'Ban Player'}
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      ) : (
        <div className="editorial-card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div style={{ fontSize: '0.82rem', color: 'var(--ink-3)', fontWeight: 600 }}>
            Local Accounts ({filteredLocal.length})
          </div>
          {filteredLocal.map((acc) => (
            <div
              key={acc.accountId}
              style={{
                padding: '12px 14px',
                borderRadius: 10,
                background: 'var(--surface-subtle)',
                border: '1px solid var(--border)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 10,
                flexWrap: 'wrap',
              }}
            >
              <div>
                <strong>{acc.customization.displayName}</strong>{' '}
                <span className="mono" style={{ color: 'var(--accent)', fontSize: '0.8rem' }}>
                  {acc.tag}
                </span>{' '}
                <span className="mono" style={{ color: 'var(--ink-3)', fontSize: '0.8rem' }}>
                  · {acc.elo} ELO
                </span>
              </div>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() =>
                    onLocalAdminPatch(acc.accountId, { supporterUnlocked: !acc.supporterUnlocked })
                  }
                >
                  {acc.supporterUnlocked ? 'Revoke Supporter' : 'Grant Supporter'}
                </button>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => onLocalAdminPatch(acc.accountId, { elo: acc.elo + 100 })}
                >
                  +100 ELO
                </button>
                <button
                  type="button"
                  className={`btn btn-sm ${acc.isBanned ? 'btn-success' : 'btn-danger'}`}
                  onClick={() =>
                    onLocalAdminPatch(acc.accountId, {
                      isBanned: !acc.isBanned,
                      banReason: acc.isBanned ? undefined : banReasonDraft,
                    })
                  }
                >
                  {acc.isBanned ? 'Unban' : 'Ban'}
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
