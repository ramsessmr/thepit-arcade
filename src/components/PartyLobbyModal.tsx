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
      <div className="modal-card" style={{ maxWidth: 600, textAlign: 'left', position: 'relative' }}>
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

            {/* HOST FRIEND INVITE LIST (Loaded live from Supabase Friends) */}
            {isHost && lobby.players.length < 4 && (
              <div style={{ marginBottom: 16 }}>
                <div style={{ fontSize: '0.76rem', fontWeight: 700, color: 'var(--ink-3)', marginBottom: 8, textTransform: 'uppercase', letterSpacing: '0.06em' }}>
                  Invite Friends to Party ({cloudFriends.length})
                </div>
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
