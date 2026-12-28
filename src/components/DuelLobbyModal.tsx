import React, { useEffect, useRef, useState } from 'react';
import { Check, CheckCircle2, Clock, Dices, Swords, X } from 'lucide-react';
import type { FriendEntry, PlayerProfile } from '../core/ranking';
import type { GameModule } from '../core/types';
import { GAMES } from '../games/registry';
import {
  type CloudDuelInvite,
  fetchCloudDuelInviteById,
  updateCloudDuelInvite,
} from '../core/supabase';
import type { ActiveDuelConfig } from './FriendsView';
import { sound } from '../core/sound';

interface DuelLobbyModalProps {
  inviteId: string;
  profile: PlayerProfile;
  onStartDuel: (duel: ActiveDuelConfig) => void;
  onClose: () => void;
}

function hashSeed(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

function resolveFinalGameIds(invite: CloudDuelInvite): string[] {
  const seed = hashSeed(invite.id);
  const sGame = invite.senderGameId || GAMES[0].id;
  const rGame = invite.receiverGameId || sGame;

  if (invite.mode === 'single') {
    return [sGame];
  }

  if (invite.mode === 'draft') {
    return [seed % 2 === 0 ? sGame : rGame];
  }

  if (invite.mode === 'blind') {
    const picked = GAMES[seed % GAMES.length];
    return [picked.id];
  }

  // Best of 3: Game 1 = sender pick, Game 2 = receiver pick, Game 3 = deterministic tiebreaker
  const others = GAMES.filter((g) => g.id !== sGame && g.id !== rGame);
  const third = others.length > 0 ? others[seed % others.length].id : GAMES[seed % GAMES.length].id;
  return [sGame, rGame, third];
}

export const DuelLobbyModal: React.FC<DuelLobbyModalProps> = ({
  inviteId,
  profile,
  onStartDuel,
  onClose,
}) => {
  const [invite, setInvite] = useState<CloudDuelInvite | null>(null);
  const [busy, setBusy] = useState(false);
  const [revealPhase, setRevealPhase] = useState<'none' | 'flipping' | 'spinning' | 'landed'>('none');
  const [wheelIdx, setWheelIdx] = useState(0);
  const launchedRef = useRef(false);

  const isSender = invite?.senderId === profile.accountId;
  const myReady = invite ? (isSender ? invite.senderReady : invite.receiverReady) : false;
  const oppReady = invite ? (isSender ? invite.receiverReady : invite.senderReady) : false;
  const myGameId = invite ? (isSender ? invite.senderGameId : invite.receiverGameId) : null;
  const oppGameId = invite ? (isSender ? invite.receiverGameId : invite.senderGameId) : null;

  const opponentInfo = invite ? (isSender ? invite.receiver : invite.sender) : undefined;

  useEffect(() => {
    let active = true;
    let launchTimer: number | null = null;

    const sync = async () => {
      const latest = await fetchCloudDuelInviteById(inviteId);
      if (!active || !latest) return;
      setInvite(latest);

      // If both players are ready while still in lobby, transition atomically to 'started'
      if (latest.status === 'lobby' && latest.senderReady && latest.receiverReady) {
        const finalIds = resolveFinalGameIds(latest);
        await updateCloudDuelInvite(latest.id, {
          status: 'started',
          finalGames: finalIds,
        });
        return;
      }

      if (latest.status === 'started' && !launchedRef.current) {
        launchedRef.current = true;
        const ids =
          latest.finalGames && latest.finalGames.length > 0
            ? latest.finalGames
            : resolveFinalGameIds(latest);
        const queue: GameModule[] = ids
          .map((id) => GAMES.find((g) => g.id === id))
          .filter((g): g is GameModule => Boolean(g));
        const safeQueue = queue.length > 0 ? queue : [GAMES[0]];
        const opp = latest.senderId === profile.accountId ? latest.receiver : latest.sender;
        const friendObj: FriendEntry = {
          id: opp?.id || 'opponent',
          displayName: opp?.displayName || 'Opponent',
          tag: opp?.tag || '#0000',
          avatar: opp?.avatar || 'TP',
          frameId: opp?.frameId || 'minimal',
          nameColorId: opp?.nameColorId || 'ink',
          elo: opp?.elo ?? 1000,
          status: 'in-match',
          favoriteGame: safeQueue[0].title,
        };

        const launchNow = () => {
          if (!active) return;
          onStartDuel({
            roomId: `duel-${latest.id}`,
            friend: friendObj,
            mode: latest.mode,
            gamesQueue: safeQueue,
            currentIndex: 0,
            playerScore: 0,
            friendScore: 0,
            blindRevealed: latest.mode === 'blind',
          });
        };

        if (latest.mode === 'draft') {
          // 3D Coin-Flip reveal animation
          sound.dice();
          setRevealPhase('flipping');
          launchTimer = window.setTimeout(() => {
            if (!active) return;
            sound.rollSelect();
            setRevealPhase('landed');
            launchTimer = window.setTimeout(launchNow, 1150);
          }, 1650);
        } else if (latest.mode === 'blind') {
          // Blind Pick spinning wheel reveal animation
          setRevealPhase('spinning');
          let step = 0;
          const totalSteps = 16;
          const targetIdx = Math.max(0, GAMES.findIndex((g) => g.id === safeQueue[0].id));
          const spinTick = () => {
            if (!active) return;
            if (step < totalSteps) {
              setWheelIdx((targetIdx + totalSteps - step) % GAMES.length);
              sound.rollTick(step);
              step++;
              const delay = 65 + Math.round(step * step * 0.9);
              launchTimer = window.setTimeout(spinTick, delay);
            } else {
              setWheelIdx(targetIdx);
              sound.rollSelect();
              setRevealPhase('landed');
              launchTimer = window.setTimeout(launchNow, 1150);
            }
          };
          spinTick();
        } else {
          sound.rollSelect();
          setRevealPhase('landed');
          launchTimer = window.setTimeout(launchNow, 1000);
        }
      }
    };

    void sync();
    const interval = window.setInterval(() => void sync(), 1200);
    return () => {
      active = false;
      window.clearInterval(interval);
      if (launchTimer) window.clearTimeout(launchTimer);
    };
  }, [inviteId, profile.accountId]);

  const handleSelectGame = async (gameId: string) => {
    if (!invite || busy) return;
    sound.click();
    setBusy(true);
    if (isSender) {
      await updateCloudDuelInvite(invite.id, { senderGameId: gameId, senderReady: false });
    } else {
      await updateCloudDuelInvite(invite.id, { receiverGameId: gameId, receiverReady: false });
    }
    const latest = await fetchCloudDuelInviteById(invite.id);
    if (latest) setInvite(latest);
    setBusy(false);
  };

  const handleToggleReady = async () => {
    if (!invite || busy) return;
    sound.click();
    setBusy(true);
    if (invite.mode === 'single' && !isSender) {
      // Single Match: receiver accepts sender's game and launches immediately
      const chosen = invite.senderGameId || GAMES[0].id;
      await updateCloudDuelInvite(invite.id, {
        senderReady: true,
        receiverReady: true,
        receiverGameId: chosen,
        status: 'started',
        finalGames: [chosen],
      });
      const latest = await fetchCloudDuelInviteById(invite.id);
      if (latest) setInvite(latest);
      setBusy(false);
      return;
    }
    const nextReady = !myReady;
    const patch = isSender
      ? { senderReady: nextReady }
      : {
          receiverReady: nextReady,
          receiverGameId: invite.receiverGameId || invite.senderGameId,
        };
    await updateCloudDuelInvite(invite.id, patch);
    const latest = await fetchCloudDuelInviteById(invite.id);
    if (latest) {
      setInvite(latest);
      if (latest.senderReady && latest.receiverReady && latest.status === 'lobby') {
        const finalIds = resolveFinalGameIds(latest);
        await updateCloudDuelInvite(latest.id, { status: 'started', finalGames: finalIds });
      }
    }
    setBusy(false);
  };

  const handleCancelOrDecline = async () => {
    sound.click();
    if (invite && (invite.status === 'pending' || invite.status === 'lobby')) {
      await updateCloudDuelInvite(invite.id, {
        status: isSender ? 'cancelled' : 'declined',
      });
    }
    onClose();
  };

  const modeLabels: Record<CloudDuelInvite['mode'], string> = {
    single: 'Single Match',
    bo3: 'Best of 3',
    draft: 'Draft / Coin-Flip',
    blind: 'Blind Pick',
  };

  const gameById = (id: string | null | undefined) => GAMES.find((g) => g.id === id);

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Duel Ready Lobby">
      <div className="modal-card" style={{ maxWidth: 560, textAlign: 'left', position: 'relative' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <Swords size={20} style={{ color: 'var(--accent)' }} />
            <div>
              <h3 style={{ margin: 0, fontFamily: 'var(--font-display)', fontSize: '1.2rem' }}>
                1v1 Duel Lobby
              </h3>
              {invite && (
                <div style={{ fontSize: '0.78rem', color: 'var(--ink-3)' }}>
                  Mode: <strong style={{ color: 'var(--accent)' }}>{modeLabels[invite.mode]}</strong> ·{' '}
                  <span style={{ color: 'var(--success)' }}>Friendly Play (0 ELO)</span>
                </div>
              )}
            </div>
          </div>
          <button
            type="button"
            className="icon-btn"
            onClick={() => void handleCancelOrDecline()}
            aria-label="Leave duel lobby"
          >
            <X size={16} />
          </button>
        </div>

        {!invite ? (
          <div style={{ padding: '28px 0', textAlign: 'center', color: 'var(--ink-3)' }}>
            Connecting to Duel Lobby...
          </div>
        ) : invite.status === 'declined' || invite.status === 'cancelled' ? (
          <div style={{ textAlign: 'center', padding: '20px 8px' }}>
            <div style={{ fontSize: '1.05rem', fontWeight: 700, color: 'var(--danger)', marginBottom: 8 }}>
              {invite.status === 'declined' ? 'Duel Invite Declined' : 'Duel Invite Cancelled'}
            </div>
            <p style={{ fontSize: '0.86rem', color: 'var(--ink-2)', marginBottom: 18 }}>
              {opponentInfo?.displayName || 'Your opponent'} left the duel lobby.
            </p>
            <button type="button" className="btn btn-secondary" onClick={onClose}>
              Back to Hub
            </button>
          </div>
        ) : invite.status === 'started' ? (
          <div style={{ textAlign: 'center', padding: '22px 8px' }}>
            {invite.mode === 'draft' ? (
              <>
                {(() => {
                  const winId =
                    (invite.finalGames && invite.finalGames[0]) || resolveFinalGameIds(invite)[0];
                  const winGame = gameById(winId) || GAMES[0];
                  const senderG = gameById(invite.senderGameId);
                  const receiverG = gameById(invite.receiverGameId);
                  return (
                    <>
                      <div className={`duel-coin-3d ${revealPhase === 'landed' ? 'landed' : ''}`}>
                        {revealPhase === 'landed' ? winGame.icon : '🪙'}
                      </div>
                      <div style={{ fontSize: '0.82rem', color: 'var(--ink-3)', marginBottom: 6 }}>
                        {senderG?.title || 'Pick 1'} vs {receiverG?.title || 'Pick 2'}
                      </div>
                      <div
                        style={{
                          fontSize: '1.25rem',
                          fontWeight: 800,
                          color: revealPhase === 'landed' ? 'var(--accent)' : 'var(--ink)',
                        }}
                      >
                        {revealPhase === 'landed'
                          ? `COIN LANDED ON: ${winGame.icon} ${winGame.title}!`
                          : 'FLIPPING COIN...'}
                      </div>
                    </>
                  );
                })()}
              </>
            ) : invite.mode === 'blind' ? (
              <>
                <div style={{ fontSize: '0.78rem', color: 'var(--ink-3)', fontWeight: 700, marginBottom: 10 }}>
                  {revealPhase === 'landed' ? 'BLIND WHEEL LOCKED IN' : 'SPINNING BLIND WHEEL...'}
                </div>
                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(4, minmax(0, 1fr))',
                    gap: 8,
                    marginBottom: 14,
                  }}
                >
                  {GAMES.map((g, idx) => {
                    const activeSlot = idx === wheelIdx;
                    return (
                      <div
                        key={g.id}
                        style={{
                          padding: '10px 6px',
                          borderRadius: 10,
                          background: activeSlot ? 'var(--accent-muted)' : 'var(--surface-subtle)',
                          border: activeSlot ? '2px solid var(--accent)' : '1px solid var(--border)',
                          transform: activeSlot ? 'scale(1.04)' : 'scale(1)',
                          transition: 'all 0.08s ease',
                        }}
                      >
                        <div style={{ fontSize: '1.35rem' }}>{g.icon}</div>
                        <div style={{ fontSize: '0.7rem', fontWeight: 700, marginTop: 2, color: activeSlot ? 'var(--accent)' : 'var(--ink-2)' }}>
                          {g.title}
                        </div>
                      </div>
                    );
                  })}
                </div>
                {revealPhase === 'landed' && (
                  <div style={{ fontSize: '1.15rem', fontWeight: 800, color: 'var(--success)' }}>
                    Starting {GAMES[wheelIdx].icon} {GAMES[wheelIdx].title}!
                  </div>
                )}
              </>
            ) : (
              <>
                <CheckCircle2 size={36} style={{ color: 'var(--success)', marginBottom: 10 }} />
                <div style={{ fontSize: '1.25rem', fontWeight: 800, color: 'var(--success)', marginBottom: 6 }}>
                  BOTH READY — STARTING DUEL!
                </div>
                <div style={{ fontSize: '0.9rem', color: 'var(--ink-2)' }}>
                  Arena:{' '}
                  <strong style={{ color: 'var(--accent)' }}>
                    {(invite.finalGames.length > 0 ? invite.finalGames : resolveFinalGameIds(invite))
                      .map((id) => {
                        const g = gameById(id);
                        return g ? `${g.icon} ${g.title}` : id;
                      })
                      .join(' → ')}
                  </strong>
                </div>
              </>
            )}
          </div>
        ) : (
          <>
            {/* Two Player Status Cards */}
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginBottom: 16 }}>
              {/* You */}
              <div
                style={{
                  padding: 14,
                  borderRadius: 12,
                  background: 'var(--surface-subtle)',
                  border: myReady ? '1.5px solid var(--success)' : '1px solid var(--border)',
                }}
              >
                <div style={{ fontSize: '0.72rem', color: 'var(--ink-3)', fontWeight: 600 }}>YOU</div>
                <div style={{ fontWeight: 800, fontSize: '0.98rem', marginTop: 2 }}>
                  {profile.customization.displayName}
                </div>
                <div className="mono" style={{ fontSize: '0.76rem', color: 'var(--ink-3)' }}>
                  {profile.tag} · {profile.elo} ELO
                </div>
                <div style={{ marginTop: 10, fontSize: '0.8rem', color: 'var(--ink-2)' }}>
                  Pick:{' '}
                  <strong>
                    {invite.mode === 'blind'
                      ? '🎲 Mystery'
                      : gameById(myGameId)?.title || 'Not chosen yet'}
                  </strong>
                </div>
                <div
                  style={{
                    marginTop: 8,
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 5,
                    fontSize: '0.76rem',
                    fontWeight: 700,
                    color: myReady ? 'var(--success)' : 'var(--warning)',
                  }}
                >
                  {myReady ? <Check size={13} /> : <Clock size={13} />}
                  {myReady ? 'READY' : 'Not Ready'}
                </div>
              </div>

              {/* Opponent */}
              <div
                style={{
                  padding: 14,
                  borderRadius: 12,
                  background: 'var(--surface-subtle)',
                  border: oppReady ? '1.5px solid var(--success)' : '1px solid var(--border)',
                }}
              >
                <div style={{ fontSize: '0.72rem', color: 'var(--ink-3)', fontWeight: 600 }}>OPPONENT</div>
                <div style={{ fontWeight: 800, fontSize: '0.98rem', marginTop: 2 }}>
                  {opponentInfo?.displayName || 'Friend'}
                </div>
                <div className="mono" style={{ fontSize: '0.76rem', color: 'var(--ink-3)' }}>
                  {opponentInfo?.tag || ''} · {opponentInfo?.elo ?? 1000} ELO
                </div>
                <div style={{ marginTop: 10, fontSize: '0.8rem', color: 'var(--ink-2)' }}>
                  Pick:{' '}
                  <strong>
                    {invite.mode === 'blind'
                      ? '🎲 Mystery'
                      : gameById(oppGameId)?.title ||
                        (invite.status === 'pending' ? 'Waiting for accept...' : 'Choosing...')}
                  </strong>
                </div>
                <div
                  style={{
                    marginTop: 8,
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 5,
                    fontSize: '0.76rem',
                    fontWeight: 700,
                    color:
                      invite.status === 'pending'
                        ? 'var(--ink-3)'
                        : oppReady
                        ? 'var(--success)'
                        : 'var(--warning)',
                  }}
                >
                  {oppReady ? <Check size={13} /> : <Clock size={13} />}
                  {invite.status === 'pending'
                    ? 'Waiting to Accept...'
                    : oppReady
                    ? 'READY'
                    : 'In Lobby'}
                </div>
              </div>
            </div>

            {invite.status === 'pending' ? (
              <div
                style={{
                  padding: '14px 16px',
                  borderRadius: 12,
                  background: 'rgba(198, 241, 53, 0.08)',
                  border: '1px solid rgba(198, 241, 53, 0.35)',
                  marginBottom: 16,
                  fontSize: '0.85rem',
                  color: 'var(--ink-2)',
                }}
              >
                Duel notification sent to <strong>{opponentInfo?.displayName}</strong>! Waiting for them to accept and open the Ready Lobby...
              </div>
            ) : (
              <>
                {invite.mode === 'single' && !isSender ? (
                  <div
                    style={{
                      padding: 14,
                      borderRadius: 12,
                      background: 'var(--surface-subtle)',
                      border: '1px solid var(--accent)',
                      marginBottom: 16,
                      fontSize: '0.88rem',
                      color: 'var(--ink)',
                    }}
                  >
                    <strong>{opponentInfo?.displayName || 'Sender'}</strong> picked{' '}
                    <strong style={{ color: 'var(--accent)' }}>
                      {gameById(invite.senderGameId)?.icon} {gameById(invite.senderGameId)?.title || 'Game'}
                    </strong>{' '}
                    — click below to accept and start immediately!
                  </div>
                ) : invite.mode !== 'blind' ? (
                  <div style={{ marginBottom: 16 }}>
                    <div style={{ fontSize: '0.78rem', color: 'var(--ink-3)', fontWeight: 600, marginBottom: 8 }}>
                      Choose Your Game ({invite.mode === 'bo3' ? 'Your Bo3 Arena' : invite.mode === 'draft' ? 'Your Draft Pick — Coin Flip decides' : 'Your Arena Pick'})
                    </div>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                      {GAMES.map((g) => {
                        const selected = (myGameId || (isSender ? invite.senderGameId : null)) === g.id;
                        return (
                          <button
                            key={g.id}
                            type="button"
                            disabled={busy}
                            className={`btn btn-sm ${selected ? 'btn-primary' : 'btn-secondary'}`}
                            onClick={() => void handleSelectGame(g.id)}
                          >
                            {g.icon} {g.title}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ) : (
                  <div
                    style={{
                      padding: 14,
                      borderRadius: 12,
                      background: 'var(--surface-subtle)',
                      border: '1px solid var(--border)',
                      marginBottom: 16,
                      fontSize: '0.85rem',
                      color: 'var(--ink-2)',
                      display: 'flex',
                      alignItems: 'center',
                      gap: 8,
                    }}
                  >
                    <Dices size={18} style={{ color: 'var(--accent)' }} />
                    Blind Pick active — the mystery game will be revealed as soon as both players click Ready!
                  </div>
                )}

                <div style={{ display: 'flex', gap: 10 }}>
                  <button
                    type="button"
                    disabled={busy || (!isSender && invite.mode !== 'blind' && !invite.receiverGameId && invite.mode !== 'single')}
                    className={`btn ${myReady ? 'btn-success' : 'btn-primary'}`}
                    style={{ flex: 1 }}
                    onClick={() => void handleToggleReady()}
                  >
                    <Check size={16} />
                    {invite.mode === 'single' && !isSender
                      ? 'Accept & Start Match'
                      : myReady
                      ? 'Ready ✓ (Waiting for Opponent)'
                      : 'Ready / Start Duel'}
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    onClick={() => void handleCancelOrDecline()}
                  >
                    Cancel
                  </button>
                </div>
              </>
            )}

            {invite.status === 'pending' && (
              <button
                type="button"
                className="btn btn-secondary"
                style={{ width: '100%' }}
                onClick={() => void handleCancelOrDecline()}
              >
                Cancel Duel Invite
              </button>
            )}
          </>
        )}
      </div>
    </div>
  );
};
