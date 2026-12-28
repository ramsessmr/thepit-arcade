import React, { useEffect, useState } from 'react';
import { Ban, Check, ShieldOff, UserPlus, X } from 'lucide-react';
import {
  createEmptyGameStats,
  getFrameById,
  getNameColorById,
  getRankTier,
  getTitleById,
  type PlayerProfile,
} from '../core/ranking';
import {
  blockCloudUser,
  fetchBlockedUserIds,
  sendCloudFriendRequest,
  unblockCloudUser,
} from '../core/supabase';
import { GAMES } from '../games/registry';
import { sound } from '../core/sound';

interface PlayerProfileModalProps {
  viewer: PlayerProfile;
  target: PlayerProfile;
  globalRank?: number;
  onClose: () => void;
}

export const PlayerProfileModal: React.FC<PlayerProfileModalProps> = ({
  viewer,
  target,
  globalRank,
  onClose,
}) => {
  const [isBlocked, setIsBlocked] = useState(false);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ ok: boolean; message: string } | null>(null);

  const isMe = viewer.accountId === target.accountId;
  const frame = getFrameById(target.customization.frameId);
  const titleObj = getTitleById(target.customization.titleId);
  const nameColor = getNameColorById(target.customization.nameColorId);
  const tier = getRankTier(target.elo);
  const winRate =
    target.totalPlayed > 0 ? Math.round((target.totalWins / target.totalPlayed) * 100) : 0;

  useEffect(() => {
    if (isMe) return;
    let active = true;
    void fetchBlockedUserIds(viewer.accountId).then((ids) => {
      if (active) setIsBlocked(ids.includes(target.accountId));
    });
    return () => {
      active = false;
    };
  }, [viewer.accountId, target.accountId, isMe]);

  const handleAddFriend = async () => {
    if (busy || isMe) return;
    setBusy(true);
    setFeedback(null);
    const res = await sendCloudFriendRequest(
      viewer.accountId,
      `${target.customization.displayName}${target.tag}`
    );
    setBusy(false);
    if (res.ok) sound.rollSelect();
    else sound.error();
    setFeedback(res);
  };

  const handleToggleBlock = async () => {
    if (busy || isMe) return;
    setBusy(true);
    setFeedback(null);
    if (isBlocked) {
      const res = await unblockCloudUser(viewer.accountId, target.accountId);
      setBusy(false);
      if (res.ok) {
        sound.click();
        setIsBlocked(false);
        setFeedback({ ok: true, message: `Unblocked ${target.customization.displayName}.` });
      } else {
        sound.error();
        setFeedback({ ok: false, message: res.error || 'Failed to unblock.' });
      }
    } else {
      const res = await blockCloudUser(viewer.accountId, target.accountId);
      setBusy(false);
      if (res.ok) {
        sound.click();
        setIsBlocked(true);
        setFeedback({
          ok: true,
          message: `Blocked ${target.customization.displayName}. Any friendship/requests removed.`,
        });
      } else {
        sound.error();
        setFeedback({ ok: false, message: res.error || 'Failed to block.' });
      }
    }
  };

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Player Profile">
      <div className="modal-card" style={{ maxWidth: 540, textAlign: 'left', padding: 24 }}>
        {/* Header */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 14, marginBottom: 16 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
            <div
              className="avatar-badge"
              style={{
                width: 56,
                height: 56,
                fontSize: '1.1rem',
                overflow: 'hidden',
                border: frame.border,
                boxShadow: frame.ring,
                background: frame.bg,
                color: '#F4F4F6',
              }}
            >
              {target.customization.customAvatarUrl ? (
                <img
                  src={target.customization.customAvatarUrl}
                  alt="Avatar"
                  style={{ width: '100%', height: '100%', objectFit: 'cover', borderRadius: 'inherit', display: 'block' }}
                />
              ) : (
                target.customization.avatar
              )}
            </div>
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <span
                  className={nameColor.cssClass}
                  style={{
                    fontFamily: 'var(--font-display)',
                    fontSize: '1.25rem',
                    fontWeight: 800,
                    color: nameColor.cssClass ? undefined : nameColor.hex,
                  }}
                >
                  {target.customization.displayName}
                </span>
                <span className="mono" style={{ fontSize: '0.84rem', color: 'var(--accent)', fontWeight: 700 }}>
                  {target.tag}
                </span>
              </div>
              <div style={{ fontSize: '0.8rem', color: titleObj.id === 'dev' ? 'var(--accent)' : 'var(--ink-3)', fontWeight: 600, marginTop: 2 }}>
                {titleObj.id === 'dev' ? '[DEV]' : titleObj.label} · Level {target.level}
                {globalRank ? ` · Global #${globalRank}` : ''}
              </div>
              <div style={{ marginTop: 6, display: 'flex', alignItems: 'center', gap: 8 }}>
                <span
                  className={`tier-chip ${tier.isTopFlame ? 'rank-top-flame' : ''}`}
                  style={{ background: tier.bg, color: tier.isTopFlame ? undefined : tier.color }}
                >
                  {tier.isTopFlame ? '🔥 TOP' : tier.name}
                </span>
                <span className="mono" style={{ fontWeight: 800, fontSize: '0.96rem' }}>
                  {target.elo} ELO
                </span>
              </div>
            </div>
          </div>

          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">
            <X size={16} />
          </button>
        </div>

        {/* Overview Stats */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(4, minmax(0, 1fr))',
            gap: 8,
            marginBottom: 16,
          }}
        >
          {[
            { label: 'Played', value: String(target.totalPlayed) },
            { label: 'W–L', value: `${target.totalWins}–${target.totalLosses}` },
            { label: 'Win %', value: `${winRate}%` },
            { label: 'Best Streak', value: String(target.bestWinStreak) },
          ].map((s) => (
            <div
              key={s.label}
              style={{
                padding: '10px 8px',
                borderRadius: 10,
                background: 'var(--surface-subtle)',
                border: '1px solid var(--border)',
                textAlign: 'center',
              }}
            >
              <div style={{ fontSize: '0.68rem', color: 'var(--ink-3)', fontWeight: 600 }}>{s.label}</div>
              <div className="mono" style={{ fontSize: '0.98rem', fontWeight: 800, marginTop: 2 }}>{s.value}</div>
            </div>
          ))}
        </div>

        {/* Per-Game Stats Breakdown */}
        <div style={{ marginBottom: 16 }}>
          <div style={{ fontSize: '0.76rem', color: 'var(--ink-3)', fontWeight: 700, marginBottom: 8, textTransform: 'uppercase', letterSpacing: '0.04em' }}>
            Per-Game Stats
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6, maxHeight: 220, overflowY: 'auto', paddingRight: 2 }}>
            {GAMES.map((g) => {
              const gs = target.gameStats[g.id] || createEmptyGameStats();
              const gWr = gs.played > 0 ? Math.round((gs.wins / gs.played) * 100) : 0;
              return (
                <div
                  key={g.id}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    padding: '8px 12px',
                    borderRadius: 9,
                    background: 'var(--surface-subtle)',
                    border: '1px solid var(--border)',
                    fontSize: '0.82rem',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <span>{g.icon}</span>
                    <strong>{g.title}</strong>
                  </div>
                  <div className="mono" style={{ display: 'flex', gap: 14, color: 'var(--ink-2)', fontSize: '0.78rem' }}>
                    <span>{gs.played} played</span>
                    <span style={{ color: 'var(--ink)', fontWeight: 700 }}>
                      {gs.wins}W–{gs.losses}L
                    </span>
                    <span>{gWr}%</span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Actions: Add Friend & Block/Unblock */}
        {!isMe && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div style={{ display: 'flex', gap: 8 }}>
              <button
                type="button"
                className="btn btn-primary"
                style={{ flex: 1 }}
                disabled={busy || isBlocked}
                onClick={() => void handleAddFriend()}
              >
                <UserPlus size={15} /> {isBlocked ? 'Blocked' : 'Add Friend'}
              </button>
              <button
                type="button"
                className={`btn ${isBlocked ? 'btn-secondary' : 'btn-danger'}`}
                disabled={busy}
                onClick={() => void handleToggleBlock()}
              >
                {isBlocked ? (
                  <>
                    <ShieldOff size={15} /> Unblock
                  </>
                ) : (
                  <>
                    <Ban size={15} /> Block
                  </>
                )}
              </button>
            </div>

            {feedback && (
              <div
                style={{
                  fontSize: '0.82rem',
                  fontWeight: 600,
                  color: feedback.ok ? 'var(--success)' : 'var(--danger)',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 6,
                }}
              >
                {feedback.ok && <Check size={14} />}
                <span>{feedback.message}</span>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
