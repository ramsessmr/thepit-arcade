import React, { useEffect, useState } from 'react';
import { Check, Crown, Play, UserPlus, Users, X } from 'lucide-react';
import type { PlayerProfile } from '../core/ranking';
import {
  fetchPartyLobby,
  leavePartyLobby,
  type PartyGameId,
  type PartyLobbyRow,
  updatePartyLobby,
} from '../core/party';
import {
  type CloudFriendRequestItem,
  fetchCloudFriendsAndRequests,
  supabase,
} from '../core/supabase';
import { sound } from '../core/sound';

interface PartyLobbyModalProps {
  lobbyId: string;
  profile: PlayerProfile;
  onStartPartyGame: (lobby: PartyLobbyRow) => void;
  onClose: () => void;
}

export const PartyLobbyModal: React.FC<PartyLobbyModalProps> = ({
  lobbyId,
  profile,
  onStartPartyGame,
  onClose,
}) => {
  const [lobby, setLobby] = useState<PartyLobbyRow | null>(null);
  const [busy, setBusy] = useState(false);
  const [cloudFriends, setCloudFriends] = useState<CloudFriendRequestItem[]>([]);
  const [loadingFriends, setLoadingFriends] = useState(true);
  const [inviteQuery, setInviteQuery] = useState('');
  const [inviteFeedback, setInviteFeedback] = useState<string | null>(null);

  const isHost = lobby?.host_id === profile.accountId;

  useEffect(() => {
    let active = true;
    setLoadingFriends(true);
    void fetchCloudFriendsAndRequests(profile.accountId).then((res) => {
      if (!active) return;
      setCloudFriends(res.accepted);
      setLoadingFriends(false);
    });
    return () => {
      active = false;
    };
  }, [profile.accountId]);

  useEffect(() => {
    let active = true;
    const poll = async () => {
      const latest = await fetchPartyLobby(lobbyId);
      if (!active || !latest) return;
      setLobby(latest);
      if (latest.status === 'playing') {
        onStartPartyGame(latest);
      }
    };
    void poll();
    const id = window.setInterval(() => void poll(), 1200);
    return () => {
      active = false;
      window.clearInterval(id);
    };
  }, [lobbyId]);

  const handleSelectGame = async (gameId: PartyGameId) => {
    if (!lobby || !isHost || busy) return;
    sound.click();
    setBusy(true);
    const updated = await updatePartyLobby(lobby.id, { game_id: gameId });
    if (updated) setLobby(updated);
    setBusy(false);
  };

  const handleInviteFriend = async (friendId: string) => {
    if (!lobby || !isHost || busy) return;
    if (lobby.players.length >= 4) return;
    if (lobby.players.some((p) => p.id === friendId) || lobby.invited_ids.includes(friendId)) return;
    sound.rollSelect();
    setBusy(true);
    const updated = await updatePartyLobby(lobby.id, {
      invited_ids: [...lobby.invited_ids, friendId],
    });
    if (updated) setLobby(updated);
    setBusy(false);
  };

  const handleInviteAllFriends = async () => {
    if (!lobby || !isHost || busy) return;
    const toAdd = cloudFriends
      .map((c) => c.otherPlayer.id)
      .filter((id) => !lobby.players.some((p) => p.id === id) && !lobby.invited_ids.includes(id));
    if (toAdd.length === 0) return;
    sound.rollSelect();
    setBusy(true);
    const updated = await updatePartyLobby(lobby.id, {
      invited_ids: [...lobby.invited_ids, ...toAdd],
    });
    if (updated) setLobby(updated);
    setBusy(false);
  };

  const handleInviteByNameOrTag = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!lobby || !isHost || busy || !supabase) return;
    const raw = inviteQuery.trim();
    if (!raw) return;
    setInviteFeedback(null);
    setBusy(true);
    let query = supabase.from('profiles').select('id, display_name, tag');
    if (raw.includes('#')) {
      const tagPart = raw.slice(raw.indexOf('#')).toUpperCase();
      query = query.ilike('tag', tagPart);
    } else {
      query = query.ilike('display_name', raw);
    }
    const { data } = await query.limit(1).maybeSingle();
    if (!data) {
      sound.error();
      setInviteFeedback(`Player "${raw}" not found.`);
      setBusy(false);
      return;
    }
    if (data.id === profile.accountId) {
      setInviteFeedback('You are already in the lobby.');
      setBusy(false);
      return;
    }
    if (lobby.players.some((p) => p.id === data.id)) {
      setInviteFeedback(`${data.display_name} is already in the lobby.`);
      setBusy(false);
      return;
    }
    if (lobby.invited_ids.includes(data.id)) {
      setInviteFeedback(`${data.display_name} is already invited.`);
      setBusy(false);
      return;
    }
    const updated = await updatePartyLobby(lobby.id, {
      invited_ids: [...lobby.invited_ids, data.id],
    });
    if (updated) {
      setLobby(updated);
      sound.rollSelect();
      setInviteFeedback(`Invited ${data.display_name}${data.tag}!`);
      setInviteQuery('');
    }
    setBusy(false);
  };

  const handleStartMatch = async () => {
    if (!lobby || !isHost || busy || lobby.players.length < 2) return;
    sound.rollSelect();
    setBusy(true);
    const updated = await updatePartyLobby(lobby.id, {
      status: 'playing',
      state: {},
      version: 0,
      winner_id: null,
      finish_reason: null,
    });
    if (updated) {
      setLobby(updated);
      onStartPartyGame(updated);
    }
    setBusy(false);
  };

  const handleLeave = async () => {
    sound.click();
    if (lobby && lobby.status === 'lobby') {
      await leavePartyLobby(lobby.id, profile.accountId);
    }
    onClose();
  };

  const gameLabel = lobby?.game_id === 'blackjack' ? '🃏 Blackjack Party' : '🎴 UNO Party';

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Friendly Party Lobby">
      <div className="modal-card" style={{ maxWidth: 600, maxHeight: '90vh', overflowY: 'auto', textAlign: 'left', position: 'relative' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <Users size={20} style={{ color: 'var(--accent)' }} />
            <div>
              <h3 style={{ margin: 0, fontFamily: 'var(--font-display)', fontSize: '1.22rem' }}>
                Friendly Party Lobby (2–4 Players)
              </h3>
              <div style={{ fontSize: '0.78rem', color: 'var(--success)', fontWeight: 700 }}>
                Friendly Play · 0 ELO · Host picks UNO or Blackjack
              </div>
            </div>
          </div>
          <button
            type="button"
            className="icon-btn"
            onClick={() => void handleLeave()}
            aria-label="Close party lobby"
          >
            <X size={16} />
          </button>
        </div>

        {!lobby ? (
          <div style={{ padding: '28px 0', textAlign: 'center', color: 'var(--ink-3)' }}>
            Opening Party Lobby...
          </div>
        ) : lobby.status === 'cancelled' ? (
          <div style={{ textAlign: 'center', padding: '20px 8px' }}>
            <div style={{ fontSize: '1.05rem', fontWeight: 800, color: 'var(--danger)', marginBottom: 8 }}>
              Party Lobby Closed
            </div>
            <p style={{ fontSize: '0.86rem', color: 'var(--ink-2)', marginBottom: 16 }}>
              The host closed this party room.
            </p>
            <button type="button" className="btn btn-secondary" onClick={onClose}>
              Back to Hub
            </button>
          </div>
        ) : (
          <>
            {/* HOST-ONLY GAME SELECTOR (UNO vs BLACKJACK) */}
            <div
              style={{
                padding: 14,
                borderRadius: 12,
                background: 'var(--surface-subtle)',
                border: '1px solid var(--border)',
                marginBottom: 16,
              }}
            >
              <div style={{ fontSize: '0.74rem', fontWeight: 700, color: 'var(--ink-3)', marginBottom: 8, textTransform: 'uppercase', letterSpacing: '0.06em' }}>
                {isHost ? 'Choose Party Game (Host Only)' : 'Selected Game (Host Controlled)'}
              </div>
              {isHost ? (
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                  <button
                    type="button"
                    disabled={busy}
                    className={`btn ${lobby.game_id === 'uno' ? 'btn-primary' : 'btn-secondary'}`}
                    onClick={() => void handleSelectGame('uno')}
                  >
                    🎴 UNO (2–4P)
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    className={`btn ${lobby.game_id === 'blackjack' ? 'btn-primary' : 'btn-secondary'}`}
                    onClick={() => void handleSelectGame('blackjack')}
                  >
                    🃏 Blackjack (2–4P)
                  </button>
                </div>
              ) : (
                <div style={{ fontSize: '1rem', fontWeight: 800, color: 'var(--accent)' }}>
                  {gameLabel} · Waiting for Host to start...
                </div>
              )}
            </div>

            {/* 4-SEAT ROSTER */}
            <div style={{ marginBottom: 16 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                <span style={{ fontSize: '0.78rem', fontWeight: 700, color: 'var(--ink-3)', textTransform: 'uppercase', letterSpacing: '0.06em' }}>
                  Party Seats ({lobby.players.length}/4)
                </span>
                <span style={{ fontSize: '0.74rem', color: 'var(--ink-3)' }}>
                  Minimum 2 players to start
                </span>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                {[0, 1, 2, 3].map((seatIdx) => {
                  const p = lobby.players[seatIdx];
                  const seatIsHost = p && p.id === lobby.host_id;
                  return (
                    <div
                      key={seatIdx}
                      style={{
                        padding: '10px 12px',
                        borderRadius: 10,
                        background: p ? 'var(--surface-subtle)' : 'rgba(255,255,255,0.02)',
                        border: p ? '1px solid rgba(198, 241, 53, 0.38)' : '1px dashed var(--border)',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        minHeight: 54,
                      }}
                    >
                      {p ? (
                        <div>
                          <div style={{ fontWeight: 800, fontSize: '0.88rem', display: 'flex', alignItems: 'center', gap: 5 }}>
                            {seatIsHost && <Crown size={13} style={{ color: '#FACC15' }} />}
                            <span>{p.displayName}</span>
                          </div>
                          <div className="mono" style={{ fontSize: '0.72rem', color: 'var(--ink-3)' }}>
                            {p.tag} · {p.elo} ELO
                          </div>
                        </div>
                      ) : (
                        <span style={{ fontSize: '0.8rem', color: 'var(--ink-3)' }}>
                          Seat {seatIdx + 1} · Open
                        </span>
                      )}
                      {p && (
                        <span style={{ fontSize: '0.72rem', fontWeight: 800, color: 'var(--success)', display: 'inline-flex', alignItems: 'center', gap: 3 }}>
                          <Check size={12} /> Ready
                        </span>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            {/* HOST FRIEND INVITE LIST (Loaded live from Supabase Friends + Direct Name/#TAG Invite) */}
            {isHost && lobby.players.length < 4 && (
              <div style={{ marginBottom: 16 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                  <span style={{ fontSize: '0.76rem', fontWeight: 700, color: 'var(--ink-3)', textTransform: 'uppercase', letterSpacing: '0.06em' }}>
                    Invite Friends to Party ({cloudFriends.length})
                  </span>
                  {cloudFriends.length > 1 && (
                    <button
                      type="button"
                      disabled={busy}
                      className="btn btn-secondary btn-sm"
                      onClick={() => void handleInviteAllFriends()}
                    >
                      <UserPlus size={13} /> Invite All Friends
                    </button>
                  )}
                </div>

                {/* Direct Invite by Name or #TAG */}
                <form onSubmit={(e) => void handleInviteByNameOrTag(e)} style={{ display: 'flex', gap: 6, marginBottom: 10 }}>
                  <input
                    type="text"
                    className="text-input"
                    placeholder="Invite any player by Name or #TAG..."
                    value={inviteQuery}
                    onChange={(e) => {
                      setInviteQuery(e.target.value);
                      setInviteFeedback(null);
                    }}
                  />
                  <button type="submit" disabled={busy} className="btn btn-primary btn-sm" style={{ flexShrink: 0 }}>
                    <UserPlus size={13} /> Invite
                  </button>
                </form>
                {inviteFeedback && (
                  <div style={{ fontSize: '0.78rem', color: 'var(--accent)', fontWeight: 600, marginBottom: 8 }}>
                    {inviteFeedback}
                  </div>
                )}

                {loadingFriends ? (
                  <div style={{ fontSize: '0.82rem', color: 'var(--ink-3)' }}>
                    Loading your friends list...
                  </div>
                ) : cloudFriends.length === 0 ? (
                  <div style={{ fontSize: '0.82rem', color: 'var(--ink-3)' }}>
                    No accepted friends yet. Add friends in the Friends tab to invite them here.
                  </div>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6, maxHeight: 180, overflowY: 'auto' }}>
                    {cloudFriends.map((item) => {
                      const f = item.otherPlayer;
                      const alreadyIn = lobby.players.some((p) => p.id === f.id);
                      const alreadyInvited = lobby.invited_ids.includes(f.id);
                      return (
                        <div
                          key={f.id}
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            padding: '8px 10px',
                            borderRadius: 9,
                            background: 'var(--surface-subtle)',
                            border: '1px solid var(--border)',
                          }}
                        >
                          <div>
                            <span style={{ fontWeight: 700, fontSize: '0.86rem' }}>{f.displayName}</span>{' '}
                            <span className="mono" style={{ fontSize: '0.74rem', color: 'var(--ink-3)' }}>
                              {f.tag}
                            </span>
                          </div>
                          {alreadyIn ? (
                            <span style={{ fontSize: '0.74rem', fontWeight: 700, color: 'var(--success)' }}>
                              In Lobby ✓
                            </span>
                          ) : alreadyInvited ? (
                            <span style={{ fontSize: '0.74rem', fontWeight: 700, color: 'var(--warning)' }}>
                              Invited...
                            </span>
                          ) : (
                            <button
                              type="button"
                              disabled={busy}
                              className="btn btn-secondary btn-sm"
                              onClick={() => void handleInviteFriend(f.id)}
                            >
                              <UserPlus size={13} /> Invite
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {/* FOOTER ACTIONS */}
            <div style={{ display: 'flex', gap: 10 }}>
              {isHost ? (
                <button
                  type="button"
                  disabled={busy || lobby.players.length < 2}
                  className="btn btn-primary"
                  style={{ flex: 1 }}
                  onClick={() => void handleStartMatch()}
                >
                  <Play size={16} />
                  {lobby.players.length < 2
                    ? 'Waiting for at least 1 friend...'
                    : `Start ${gameLabel} (${lobby.players.length}P)`}
                </button>
              ) : (
                <div
                  style={{
                    flex: 1,
                    display: 'grid',
                    placeItems: 'center',
                    padding: '10px 14px',
                    borderRadius: 10,
                    background: 'var(--surface-subtle)',
                    fontSize: '0.84rem',
                    fontWeight: 700,
                    color: 'var(--ink-2)',
                  }}
                >
                  Ready! Waiting for Host to start...
                </div>
              )}
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => void handleLeave()}
              >
                {isHost ? 'Close Party' : 'Leave'}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
};
