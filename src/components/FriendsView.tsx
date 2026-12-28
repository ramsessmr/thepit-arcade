import React, { useEffect, useMemo, useState } from 'react';
import { Check, Copy, Dices, RefreshCw, Swords, Trash2, UserCheck, UserPlus, Users, X } from 'lucide-react';
import { createPartyLobby } from '../core/party';
import {
  type DuelMode,
  type FriendEntry,
  getFrameById,
  getNameColorById,
  getRankTier,
  type PlayerProfile,
} from '../core/ranking';
import {
  type CloudFriendRequestItem,
  createCloudDuelInvite,
  deleteCloudFriendRequest,
  fetchCloudFriendsAndRequests,
  respondCloudFriendRequest,
  sendCloudFriendRequest,
} from '../core/supabase';
import type { GameModule } from '../core/types';
import { GAMES } from '../games/registry';
import { sound } from '../core/sound';

export interface ActiveDuelConfig {
  roomId: string;
  friend: FriendEntry;
  mode: DuelMode;
  gamesQueue: GameModule[];
  currentIndex: number;
  playerScore: number;
  friendScore: number;
  blindRevealed?: boolean;
}

interface FriendsViewProps {
  profile: PlayerProfile;
  onStartDuel: (duel: ActiveDuelConfig) => void;
  onOpenDuelLobby: (inviteId: string) => void;
  onOpenPartyLobby: (lobbyId: string) => void;
}

export const FriendsView: React.FC<FriendsViewProps> = ({
  profile,
  onOpenDuelLobby,
  onOpenPartyLobby,
}) => {
  const [inputVal, setInputVal] = useState('');
  const [sending, setSending] = useState(false);
  const [feedback, setFeedback] = useState<{ ok: boolean; message: string } | null>(null);
  const [copiedTag, setCopiedTag] = useState(false);
  const [loading, setLoading] = useState(false);

  const [accepted, setAccepted] = useState<CloudFriendRequestItem[]>([]);
  const [incoming, setIncoming] = useState<CloudFriendRequestItem[]>([]);
  const [outgoing, setOutgoing] = useState<CloudFriendRequestItem[]>([]);
  const [hoveredDuelId, setHoveredDuelId] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());

  // Duel modal state
  const [duelTarget, setDuelTarget] = useState<FriendEntry | null>(null);
  const [duelMode, setDuelMode] = useState<DuelMode>('single');
  const [pickedGameId, setPickedGameId] = useState<string>(GAMES[0].id);
  const [sendingDuel, setSendingDuel] = useState(false);
  const [duelError, setDuelError] = useState<string | null>(null);

  const refreshFriends = async () => {
    setLoading(true);
    const data = await fetchCloudFriendsAndRequests(profile.accountId);
    setAccepted(data.accepted);
    setIncoming(data.incoming);
    setOutgoing(data.outgoing);
    setLoading(false);
  };

  useEffect(() => {
    void refreshFriends();
    const pollId = window.setInterval(() => {
      void fetchCloudFriendsAndRequests(profile.accountId).then((data) => {
        setAccepted(data.accepted);
        setIncoming(data.incoming);
        setOutgoing(data.outgoing);
      });
    }, 10000);
    const tickId = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => {
      window.clearInterval(pollId);
      window.clearInterval(tickId);
    };
  }, [profile.accountId]);

  const acceptedAsFriends: FriendEntry[] = useMemo(
    () =>
      accepted.map((item) => ({
        id: item.otherPlayer.id,
        displayName: item.otherPlayer.displayName,
        tag: item.otherPlayer.tag,
        avatar: item.otherPlayer.avatar,
        frameId: item.otherPlayer.frameId,
        nameColorId: item.otherPlayer.nameColorId,
        elo: item.otherPlayer.elo,
        status: 'online',
        favoriteGame: 'Chess Blitz',
      })),
    [accepted]
  );

  const friendLeaderboard = useMemo(() => {
    const me = {
      id: profile.accountId,
      displayName: profile.customization.displayName,
      tag: profile.tag,
      elo: profile.elo,
      isMe: true,
    };
    return [
      me,
      ...acceptedAsFriends.map((f) => ({
        id: f.id,
        displayName: f.displayName,
        tag: f.tag,
        elo: f.elo,
        isMe: false,
      })),
    ].sort((a, b) => b.elo - a.elo);
  }, [profile, acceptedAsFriends]);

  const closestRival = useMemo(() => {
    if (acceptedAsFriends.length === 0) return null;
    let best = acceptedAsFriends[0];
    let minDiff = Math.abs(best.elo - profile.elo);
    for (const f of acceptedAsFriends) {
      const d = Math.abs(f.elo - profile.elo);
      if (d < minDiff) {
        minDiff = d;
        best = f;
      }
    }
    return { friend: best, diff: best.elo - profile.elo };
  }, [profile.elo, acceptedAsFriends]);

  const handleCopyTag = () => {
    void navigator.clipboard?.writeText(`${profile.customization.displayName}${profile.tag}`);
    sound.click();
    setCopiedTag(true);
    window.setTimeout(() => setCopiedTag(false), 1600);
  };

  const handleSendRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inputVal.trim() || sending) return;
    setSending(true);
    setFeedback(null);
    const res = await sendCloudFriendRequest(profile.accountId, inputVal);
    setSending(false);
    if (res.ok) {
      sound.rollSelect();
      setInputVal('');
      void refreshFriends();
    } else {
      sound.error();
    }
    setFeedback(res);
  };

  const handleRespond = async (requestId: string, action: 'accepted' | 'denied') => {
    sound.click();
    const res = await respondCloudFriendRequest(requestId, action);
    if (res.ok) {
      if (action === 'accepted') sound.win();
      void refreshFriends();
    } else {
      sound.error();
    }
  };

  const handleRemove = async (requestId: string) => {
    sound.click();
    await deleteCloudFriendRequest(requestId);
    void refreshFriends();
  };

  const openDuelModal = (friend: FriendEntry) => {
    sound.click();
    setDuelTarget(friend);
    setDuelMode('single');
    setPickedGameId(GAMES[0].id);
    setDuelError(null);
  };

  const handleLaunchDuel = async () => {
    if (!duelTarget || sendingDuel) return;
    setSendingDuel(true);
    setDuelError(null);
    const res = await createCloudDuelInvite(
      profile.accountId,
      duelTarget.id,
      duelMode,
      pickedGameId
    );
    setSendingDuel(false);
    if (!res.ok || !res.invite) {
      sound.error();
      setDuelError(res.error || 'Could not send duel invite.');
      return;
    }
    sound.rollSelect();
    setDuelTarget(null);
    onOpenDuelLobby(res.invite.id);
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 22 }}>
      {/* Top Row: Your Tag + Send Friend Request */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))',
          gap: 16,
        }}
      >
        <div className="editorial-card" style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: 14 }}>
          <div>
            <div style={{ fontSize: '0.78rem', color: 'var(--ink-3)', fontWeight: 600 }}>Your ThePit Tag</div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginTop: 6, flexWrap: 'wrap' }}>
              <span style={{ fontFamily: 'var(--font-display)', fontSize: '1.45rem', fontWeight: 800 }}>
                {profile.customization.displayName}
              </span>
              <span className="mono" style={{ fontSize: '1.15rem', fontWeight: 700, color: 'var(--accent)' }}>
                {profile.tag}
              </span>
            </div>
            <div style={{ fontSize: '0.82rem', color: 'var(--ink-2)', marginTop: 4 }}>
              Share your tag with friends so they can send you a friend request.
            </div>
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button type="button" className="btn btn-secondary btn-sm" onClick={handleCopyTag}>
              {copiedTag ? <Check size={14} /> : <Copy size={14} />}
              {copiedTag ? 'Copied!' : 'Copy Tag'}
            </button>
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => void refreshFriends()} disabled={loading}>
              <RefreshCw size={13} /> {loading ? 'Refreshing...' : 'Refresh'}
            </button>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              disabled={sendingDuel}
              onClick={async () => {
                sound.rollSelect();
                setSendingDuel(true);
                const lobby = await createPartyLobby(profile, 'uno', []);
                setSendingDuel(false);
                if (lobby) onOpenPartyLobby(lobby.id);
              }}
            >
              <Users size={14} /> Create Party (2–4P)
            </button>
          </div>
        </div>

        <div className="editorial-card">
          <div style={{ fontSize: '0.78rem', color: 'var(--ink-3)', fontWeight: 600, marginBottom: 8 }}>
            Send Friend Request by Name or #TAG
          </div>
          <form onSubmit={handleSendRequest} style={{ display: 'flex', gap: 8 }}>
            <input
              type="text"
              className="text-input"
              placeholder="e.g. Alex#F88X or PlayerName"
              value={inputVal}
              onChange={(e) => {
                setInputVal(e.target.value);
                setFeedback(null);
              }}
            />
            <button type="submit" className="btn btn-primary btn-sm" style={{ flexShrink: 0 }} disabled={sending}>
              <UserPlus size={15} /> {sending ? 'Checking...' : 'Send'}
            </button>
          </form>
          <div style={{ marginTop: 6, fontSize: '0.74rem', color: 'var(--ink-3)' }}>
            Verified directly against the ThePit player database — only registered players can be added.
          </div>
          {feedback && (
            <div
              style={{
                marginTop: 10,
                fontSize: '0.82rem',
                color: feedback.ok ? 'var(--accent)' : 'var(--danger)',
                fontWeight: 600,
              }}
            >
              {feedback.message}
            </div>
          )}
        </div>
      </div>

      {/* Incoming Friend Requests */}
      {incoming.length > 0 && (
        <div
          className="editorial-card"
          style={{ borderColor: 'rgba(198, 241, 53, 0.4)', display: 'flex', flexDirection: 'column', gap: 12 }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 700, fontSize: '0.95rem' }}>
            <UserCheck size={16} style={{ color: 'var(--accent)' }} />
            Incoming Friend Requests ({incoming.length})
          </div>
          {incoming.map((req) => (
            <div
              key={req.requestId}
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 12,
                padding: '10px 14px',
                borderRadius: 10,
                background: 'var(--surface-subtle)',
                border: '1px solid var(--border)',
                flexWrap: 'wrap',
              }}
            >
              <div>
                <strong>{req.otherPlayer.displayName}</strong>{' '}
                <span className="mono" style={{ fontSize: '0.8rem', color: 'var(--accent)' }}>
                  {req.otherPlayer.tag}
                </span>{' '}
                <span className="mono" style={{ fontSize: '0.8rem', color: 'var(--ink-3)', marginLeft: 8 }}>
                  {req.otherPlayer.elo} ELO
                </span>
              </div>
              <div style={{ display: 'flex', gap: 8 }}>
                <button
                  type="button"
                  className="btn btn-success btn-sm"
                  onClick={() => void handleRespond(req.requestId, 'accepted')}
                >
                  <Check size={14} /> Accept
                </button>
                <button
                  type="button"
                  className="btn btn-danger btn-sm"
                  onClick={() => void handleRespond(req.requestId, 'denied')}
                >
                  <X size={14} /> Deny
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Closest ELO Rival */}
      {closestRival && (
        <div
          className="editorial-card"
          style={{
            padding: '16px 22px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 16,
            flexWrap: 'wrap',
            borderColor: 'rgba(198, 241, 53, 0.35)',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
            <span className="tier-chip" style={{ background: 'var(--accent-muted)', color: 'var(--accent)' }}>
              Closest ELO Rival
            </span>
            <span style={{ fontWeight: 700 }}>{closestRival.friend.displayName}</span>
            <span className="mono" style={{ fontSize: '0.82rem', color: 'var(--ink-3)' }}>
              {closestRival.friend.tag} · {closestRival.friend.elo} ELO (
              {closestRival.diff >= 0 ? `+${closestRival.diff}` : closestRival.diff} vs you)
            </span>
          </div>
          <button
            type="button"
            className="btn btn-primary btn-sm"
            onClick={() => openDuelModal(closestRival.friend)}
          >
            <Swords size={14} /> Duel Rival
          </button>
        </div>
      )}

      {/* Main Split: Accepted Friends + Friend Ladder */}
      <div className="friends-main-split">
        {/* Friends Roster */}
        <div className="editorial-card" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div className="section-head" style={{ marginBottom: 4 }}>
            <h3>Friends ({accepted.length})</h3>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {accepted.length === 0 ? (
              <div
                style={{
                  padding: '28px 16px',
                  borderRadius: 12,
                  background: 'var(--surface-subtle)',
                  border: '1px dashed var(--border-strong)',
                  textAlign: 'center',
                  color: 'var(--ink-3)',
                  fontSize: '0.86rem',
                }}
              >
                No friends yet. Send a friend request by name or <span className="mono">#TAG</span> above!
              </div>
            ) : (
              accepted.map((item) => {
                const p = item.otherPlayer;
                const frame = getFrameById(p.frameId);
                const color = getNameColorById(p.nameColorId);
                const tier = getRankTier(p.elo);
                const isOnline =
                  Boolean(p.lastSeenAt) &&
                  nowMs - new Date(p.lastSeenAt!).getTime() <= 45000;
                const isInDuel = isOnline && Boolean(p.currentGameTitle);
                const elapsedSec =
                  isInDuel && p.matchStartedAt
                    ? Math.max(0, Math.floor((nowMs - new Date(p.matchStartedAt).getTime()) / 1000))
                    : 0;
                const elapsedLabel = `${String(Math.floor(elapsedSec / 60)).padStart(2, '0')}:${String(
                  elapsedSec % 60
                ).padStart(2, '0')}`;
                const friendObj: FriendEntry = {
                  id: p.id,
                  displayName: p.displayName,
                  tag: p.tag,
                  avatar: p.avatar,
                  frameId: p.frameId,
                  nameColorId: p.nameColorId,
                  elo: p.elo,
                  status: isInDuel ? 'in-match' : isOnline ? 'online' : 'away',
                  favoriteGame: p.currentGameTitle || 'Chess Blitz',
                };
                return (
                  <div
                    key={item.requestId}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 12,
                      padding: '12px 14px',
                      borderRadius: 12,
                      background: 'var(--surface-subtle)',
                      border: '1px solid var(--border)',
                      flexWrap: 'wrap',
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                      <div
                        className="avatar-badge sm"
                        style={{
                          overflow: 'hidden',
                          border: frame.border,
                          background: frame.bg,
                          color: '#F4F4F6',
                        }}
                      >
                        {p.customAvatarUrl ? (
                          <img
                            src={p.customAvatarUrl}
                            alt="Avatar"
                            style={{ width: '100%', height: '100%', objectFit: 'cover', borderRadius: 'inherit', display: 'block' }}
                          />
                        ) : (
                          p.avatar
                        )}
                      </div>
                      <div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 7, flexWrap: 'wrap' }}>
                          <span
                            className="presence-dot"
                            style={{
                              background: isInDuel
                                ? '#F59E0B'
                                : isOnline
                                ? '#34D399'
                                : '#52525B',
                              boxShadow: isInDuel
                                ? '0 0 8px rgba(245, 158, 11, 0.7)'
                                : isOnline
                                ? '0 0 8px rgba(52, 211, 153, 0.55)'
                                : undefined,
                            }}
                          />
                          <span
                            className={color.cssClass}
                            style={{ fontWeight: 700, color: color.cssClass ? undefined : color.hex }}
                          >
                            {p.displayName}
                          </span>
                          <span className="mono" style={{ fontSize: '0.76rem', color: 'var(--ink-3)' }}>
                            {p.tag}
                          </span>

                          {/* Live Presence Status Pill (Online / In Duel with hover tooltip / Offline) */}
                          {isInDuel ? (
                            <span
                              style={{ position: 'relative', display: 'inline-flex', alignItems: 'center' }}
                              onMouseEnter={() => setHoveredDuelId(item.requestId)}
                              onMouseLeave={() => setHoveredDuelId((cur) => (cur === item.requestId ? null : cur))}
                            >
                              <span
                                style={{
                                  fontSize: '0.68rem',
                                  fontWeight: 700,
                                  padding: '2px 8px',
                                  borderRadius: 999,
                                  background: 'rgba(245, 158, 11, 0.16)',
                                  border: '1px solid rgba(245, 158, 11, 0.45)',
                                  color: '#FBBF24',
                                  cursor: 'help',
                                }}
                              >
                                In Duel
                              </span>
                              {hoveredDuelId === item.requestId && (
                                <div
                                  role="tooltip"
                                  style={{
                                    position: 'absolute',
                                    bottom: 'calc(100% + 8px)',
                                    left: '50%',
                                    transform: 'translateX(-50%)',
                                    zIndex: 50,
                                    whiteSpace: 'nowrap',
                                    padding: '8px 12px',
                                    borderRadius: 10,
                                    background: '#111116',
                                    border: '1px solid rgba(245, 158, 11, 0.55)',
                                    boxShadow: '0 10px 24px rgba(0, 0, 0, 0.55)',
                                    fontSize: '0.76rem',
                                    color: 'var(--ink)',
                                  }}
                                >
                                  <div style={{ fontWeight: 700, color: '#FBBF24' }}>
                                    ⚔️ Playing: {p.currentGameTitle}
                                  </div>
                                  <div className="mono" style={{ fontSize: '0.72rem', color: 'var(--ink-2)', marginTop: 2 }}>
                                    ⏱ In match: {elapsedLabel}
                                  </div>
                                </div>
                              )}
                            </span>
                          ) : (
                            <span
                              style={{
                                fontSize: '0.68rem',
                                fontWeight: 700,
                                padding: '2px 8px',
                                borderRadius: 999,
                                background: isOnline ? 'rgba(52, 211, 153, 0.12)' : 'rgba(113, 113, 122, 0.16)',
                                color: isOnline ? '#34D399' : '#A1A1AA',
                              }}
                            >
                              {isOnline ? 'Online' : 'Offline'}
                            </span>
                          )}
                        </div>
                        <div style={{ fontSize: '0.78rem', color: 'var(--ink-3)', marginTop: 2 }}>
                          <span
                            className={tier.isTopFlame ? 'rank-top-flame' : undefined}
                            style={{ color: tier.isTopFlame ? undefined : tier.color, fontWeight: 600 }}
                          >
                            {tier.isTopFlame ? '🔥 TOP' : tier.name}
                          </span>{' '}
                          <span className="mono">{p.elo}</span>
                        </div>
                      </div>
                    </div>

                    <div style={{ display: 'flex', gap: 8 }}>
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        onClick={() => openDuelModal(friendObj)}
                      >
                        <Swords size={14} /> Duel
                      </button>
                      <button
                        type="button"
                        className="icon-btn"
                        style={{ width: 32, height: 32 }}
                        aria-label={`Remove ${p.displayName}`}
                        onClick={() => void handleRemove(item.requestId)}
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>

          {/* Pending Outgoing Requests */}
          {outgoing.length > 0 && (
            <div style={{ borderTop: '1px solid var(--border)', paddingTop: 12 }}>
              <div style={{ fontSize: '0.78rem', color: 'var(--ink-3)', fontWeight: 600, marginBottom: 8 }}>
                Sent Requests ({outgoing.length})
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                {outgoing.map((req) => (
                  <div
                    key={req.requestId}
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
                    <span>
                      <strong>{req.otherPlayer.displayName}</strong>{' '}
                      <span className="mono" style={{ color: 'var(--ink-3)' }}>{req.otherPlayer.tag}</span> · Pending
                    </span>
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      onClick={() => void handleRemove(req.requestId)}
                    >
                      Cancel
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Friend Leaderboard */}
        <div className="editorial-card">
          <div className="section-head" style={{ marginBottom: 12 }}>
            <h3>Friend Ladder</h3>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {friendLeaderboard.map((entry, idx) => {
              const tier = getRankTier(entry.elo);
              return (
                <div
                  key={entry.id}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    padding: '9px 12px',
                    borderRadius: 10,
                    background: entry.isMe ? 'rgba(198, 241, 53, 0.08)' : 'var(--surface-subtle)',
                    border: entry.isMe ? '1px solid rgba(198, 241, 53, 0.35)' : '1px solid var(--border)',
                    fontSize: '0.86rem',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <span className="mono" style={{ width: 22, color: 'var(--ink-3)', fontWeight: 700 }}>
                      #{idx + 1}
                    </span>
                    <span style={{ fontWeight: 700 }}>
                      {entry.displayName} {entry.isMe ? '(You)' : ''}
                    </span>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <span
                      className={tier.isTopFlame ? 'rank-top-flame' : undefined}
                      style={{ fontSize: '0.74rem', color: tier.isTopFlame ? undefined : tier.color, fontWeight: 700 }}
                    >
                      {tier.badge}
                    </span>
                    <span className="mono" style={{ fontWeight: 700 }}>{entry.elo}</span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Duel Mode Setup Modal */}
      {duelTarget && (
        <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Configure Duel">
          <div className="modal-card" style={{ maxWidth: 500, textAlign: 'left' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
              <div>
                <h3 style={{ margin: 0, fontFamily: 'var(--font-display)', fontSize: '1.2rem' }}>
                  Duel vs {duelTarget.displayName}
                </h3>
                <div className="mono" style={{ fontSize: '0.8rem', color: 'var(--ink-3)' }}>
                  {duelTarget.tag} · {duelTarget.elo} ELO
                </div>
              </div>
              <button type="button" className="icon-btn" onClick={() => setDuelTarget(null)} aria-label="Close">
                <X size={16} />
              </button>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginBottom: 10 }}>
              {(
                [
                  { id: 'single', label: 'Single Match', sub: 'Friendly (0 ELO) · You pick, friend accepts' },
                  { id: 'bo3', label: 'Best of 3', sub: 'Friendly (0 ELO) · 3 rotating games' },
                  { id: 'draft', label: 'Draft / Coin-Flip', sub: 'Friendly (0 ELO) · Coin decides' },
                  { id: 'blind', label: 'Blind Pick', sub: 'Friendly (0 ELO) · Mystery wheel' },
                ] as const
              ).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => {
                    sound.click();
                    setDuelMode(m.id);
                  }}
                  style={{
                    padding: 12,
                    borderRadius: 10,
                    textAlign: 'left',
                    background: duelMode === m.id ? 'var(--accent-muted)' : 'var(--surface-subtle)',
                    border: duelMode === m.id ? '1.5px solid var(--accent)' : '1px solid var(--border)',
                  }}
                >
                  <div style={{ fontWeight: 700, fontSize: '0.88rem', color: duelMode === m.id ? 'var(--accent)' : 'var(--ink)' }}>
                    {m.label}
                  </div>
                  <div style={{ fontSize: '0.75rem', color: 'var(--ink-3)', marginTop: 2 }}>{m.sub}</div>
                </button>
              ))}
            </div>

            {/* Multiplayer Party (2-4 Players · UNO or Blackjack) */}
            <button
              type="button"
              disabled={sendingDuel}
              onClick={async () => {
                sound.rollSelect();
                setSendingDuel(true);
                const lobby = await createPartyLobby(profile, 'uno', [duelTarget.id]);
                setSendingDuel(false);
                if (lobby) {
                  setDuelTarget(null);
                  onOpenPartyLobby(lobby.id);
                } else {
                  setDuelError('Could not create Party Lobby. Please try again.');
                }
              }}
              style={{
                width: '100%',
                padding: '12px 14px',
                borderRadius: 10,
                textAlign: 'left',
                marginBottom: 16,
                background: 'rgba(198, 241, 53, 0.08)',
                border: '1.5px solid rgba(198, 241, 53, 0.45)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 10,
                cursor: 'pointer',
              }}
            >
              <div>
                <div style={{ fontWeight: 800, fontSize: '0.88rem', color: 'var(--accent)', display: 'flex', alignItems: 'center', gap: 6 }}>
                  <Users size={15} /> Multiplayer Party (2–4 Players)
                </div>
                <div style={{ fontSize: '0.75rem', color: 'var(--ink-2)', marginTop: 2 }}>
                  Friendly (0 ELO) · Host picks UNO or Blackjack &amp; invites up to 4 players
                </div>
              </div>
              <span style={{ fontSize: '0.76rem', fontWeight: 800, color: 'var(--accent)', whiteSpace: 'nowrap' }}>
                Open Lobby →
              </span>
            </button>

            {duelMode !== 'blind' && (
              <div style={{ marginBottom: 16 }}>
                <div style={{ fontSize: '0.78rem', color: 'var(--ink-3)', fontWeight: 600, marginBottom: 8 }}>
                  {duelMode === 'draft'
                    ? 'Your Draft Pick'
                    : duelMode === 'bo3'
                    ? 'Game 1 Selection (Games 2 & 3 auto-rotate)'
                    : 'Choose Arena'}
                </div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                  {GAMES.map((g) => (
                    <button
                      key={g.id}
                      type="button"
                      className={`btn btn-sm ${pickedGameId === g.id ? 'btn-primary' : 'btn-secondary'}`}
                      onClick={() => {
                        sound.click();
                        setPickedGameId(g.id);
                      }}
                    >
                      {g.icon} {g.title}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {duelMode === 'blind' && (
              <div
                style={{
                  padding: 16,
                  borderRadius: 12,
                  background: 'var(--surface-subtle)',
                  border: '1px solid var(--border)',
                  textAlign: 'center',
                  marginBottom: 16,
                  color: 'var(--ink-2)',
                  fontSize: '0.86rem',
                }}
              >
                <Dices size={18} style={{ color: 'var(--accent)', marginBottom: 4 }} />
                <div>Mystery game will be revealed once both players click Ready in the Duel Lobby!</div>
              </div>
            )}

            {duelError && (
              <div style={{ marginBottom: 12, fontSize: '0.82rem', color: 'var(--danger)', fontWeight: 600 }}>
                {duelError}
              </div>
            )}

            <button
              type="button"
              className="btn btn-primary"
              style={{ width: '100%' }}
              disabled={sendingDuel}
              onClick={() => void handleLaunchDuel()}
            >
              <Swords size={16} />
              {sendingDuel ? 'Sending Invite...' : `Send Duel Invite to ${duelTarget.displayName}`}
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
