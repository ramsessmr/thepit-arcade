import React, { useEffect, useRef, useState } from 'react';
import { Ban, Check, Lock, Swords } from 'lucide-react';
import type { PlayerProfile } from '../core/ranking';
import type { GameModule } from '../core/types';
import { GAMES } from '../games/registry';
import { type MatchmakingOpponent, supabase } from '../core/supabase';
import { sound } from '../core/sound';

const BAN_SECONDS = 5;

interface MatchBanModalProps {
  roomId: string;
  profile: PlayerProfile;
  opponent: MatchmakingOpponent;
  onResolved: (game: GameModule) => void;
}

function hashRoom(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

function pickRemainingGame(roomId: string, ban1: string | null, ban2: string | null): GameModule {
  const remaining = GAMES.filter((g) => g.id !== ban1 && g.id !== ban2);
  const pool = remaining.length > 0 ? remaining : GAMES;
  return pool[hashRoom(roomId) % pool.length];
}

export const MatchBanModal: React.FC<MatchBanModalProps> = ({
  roomId,
  profile,
  opponent,
  onResolved,
}) => {
  const isBot = opponent.id === 'bot-pit-001';
  const isP1 = isBot ? true : profile.accountId <= opponent.id;
  const player1Id = isP1 ? profile.accountId : opponent.id;
  const player2Id = isP1 ? opponent.id : profile.accountId;

  const [secondsLeft, setSecondsLeft] = useState(BAN_SECONDS);
  const [myBan, setMyBan] = useState<string | null>(null);
  const [oppBan, setOppBan] = useState<string | null>(null);
  const [oppLocked, setOppLocked] = useState(false);
  const [phase, setPhase] = useState<'banning' | 'spinning' | 'landed'>('banning');
  const [remainingPool, setRemainingPool] = useState<GameModule[]>(GAMES);
  const [wheelIdx, setWheelIdx] = useState(0);
  const [chosenGame, setChosenGame] = useState<GameModule | null>(null);

  const myBanRef = useRef<string | null>(null);
  const oppBanRef = useRef<string | null>(null);
  const resolvedRef = useRef(false);
  const spinTimerRef = useRef<number | null>(null);

  const finalize = (finalMyBan: string | null, finalOppBan: string | null) => {
    if (resolvedRef.current) return;
    resolvedRef.current = true;
    const b1 = isP1 ? finalMyBan : finalOppBan;
    const b2 = isP1 ? finalOppBan : finalMyBan;
    const remaining = GAMES.filter((g) => g.id !== b1 && g.id !== b2);
    const pool = remaining.length > 0 ? remaining : GAMES;
    const winner = pickRemainingGame(roomId, b1, b2);
    const targetIdx = Math.max(0, pool.findIndex((g) => g.id === winner.id));

    setMyBan(finalMyBan);
    setOppBan(finalOppBan);
    setRemainingPool(pool);
    setChosenGame(winner);
    setPhase('spinning');

    if (!isBot && supabase) {
      void supabase
        .from('match_bans')
        .update({ resolved_game_id: winner.id, updated_at: new Date().toISOString() })
        .eq('room_id', roomId);
    }

    // Decelerating Blind-Pick style roulette spin across ONLY the remaining unbanned games
    let step = 0;
    const totalSteps = 16;
    const spinTick = () => {
      if (step < totalSteps) {
        setWheelIdx((targetIdx + totalSteps - step) % pool.length);
        sound.rollTick(step);
        step++;
        const delay = 65 + Math.round(step * step * 0.9);
        spinTimerRef.current = window.setTimeout(spinTick, delay);
      } else {
        setWheelIdx(targetIdx);
        sound.rollSelect();
        setPhase('landed');
        spinTimerRef.current = window.setTimeout(() => {
          onResolved(winner);
        }, 1150);
      }
    };
    spinTick();
  };

  useEffect(() => {
    let active = true;
    let botBanTimer: number | null = null;

    if (isBot) {
      // Pit Bot secretly picks 1 random game to ban after ~1.1s
      botBanTimer = window.setTimeout(() => {
        if (!active || resolvedRef.current) return;
        const botChoice = GAMES[Math.floor(Math.random() * GAMES.length)].id;
        oppBanRef.current = botChoice;
        setOppLocked(true);
        if (myBanRef.current) {
          finalize(myBanRef.current, botChoice);
        }
      }, 1100);
    } else if (supabase && isP1) {
      void supabase.from('match_bans').upsert(
        {
          room_id: roomId,
          player1_id: player1Id,
          player2_id: player2Id,
        },
        { onConflict: 'room_id' }
      );
    }

    const poll = !isBot
      ? window.setInterval(async () => {
          if (!supabase || !active || resolvedRef.current) return;
          const { data } = await supabase
            .from('match_bans')
            .select('p1_ban, p2_ban, resolved_game_id')
            .eq('room_id', roomId)
            .maybeSingle();

          if (!data || !active) return;
          const remoteOppBan = (isP1 ? data.p2_ban : data.p1_ban) as string | null;
          const remoteMyBan = (isP1 ? data.p1_ban : data.p2_ban) as string | null;

          if (remoteOppBan) {
            oppBanRef.current = remoteOppBan;
            setOppLocked(true);
          }

          if ((myBanRef.current || remoteMyBan) && remoteOppBan) {
            finalize(myBanRef.current || remoteMyBan, remoteOppBan);
          }
        }, 650)
      : null;

    const countdown = window.setInterval(() => {
      if (!active || resolvedRef.current) return;
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          finalize(myBanRef.current, oppBanRef.current);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    return () => {
      active = false;
      if (botBanTimer) window.clearTimeout(botBanTimer);
      if (poll) window.clearInterval(poll);
      window.clearInterval(countdown);
      if (spinTimerRef.current) window.clearTimeout(spinTimerRef.current);
    };
  }, [roomId, isP1, player1Id, player2Id, isBot]);

  const handleSelectBan = async (gameId: string) => {
    if (phase !== 'banning' || myBanRef.current) return;
    sound.click();
    myBanRef.current = gameId;
    setMyBan(gameId);

    if (!isBot && supabase) {
      await supabase.from('match_bans').upsert(
        {
          room_id: roomId,
          player1_id: player1Id,
          player2_id: player2Id,
          ...(isP1 ? { p1_ban: gameId } : { p2_ban: gameId }),
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'room_id' }
      );
    }

    if (oppBanRef.current) {
      finalize(gameId, oppBanRef.current);
    }
  };

  const gameById = (id: string | null) => GAMES.find((g) => g.id === id);

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Blind Game Ban Phase">
      <div className="modal-card" style={{ maxWidth: 560, textAlign: 'center', padding: 24 }}>
        <div
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 8,
            padding: '5px 12px',
            borderRadius: 999,
            background: 'var(--surface-subtle)',
            border: '1px solid var(--border)',
            fontSize: '0.78rem',
            fontWeight: 700,
            marginBottom: 12,
          }}
        >
          <Swords size={13} style={{ color: 'var(--accent)' }} />
          <span>
            vs {opponent.displayName} <span className="mono" style={{ color: 'var(--accent)' }}>{opponent.tag}</span> ({opponent.elo} ELO)
          </span>
        </div>

        {phase === 'banning' ? (
          <>
            <h3 style={{ margin: '0 0 6px', fontFamily: 'var(--font-display)', fontSize: '1.3rem' }}>
              Blind Ban — Pick 1 Game to Exclude
            </h3>
            <p style={{ margin: '0 0 14px', fontSize: '0.84rem', color: 'var(--ink-2)' }}>
              Your ban is hidden from your opponent until both lock in or time runs out.
            </p>

            <div
              style={{
                display: 'flex',
                justifyContent: 'center',
                alignItems: 'center',
                gap: 16,
                marginBottom: 16,
              }}
            >
              <div
                className="mono"
                style={{
                  fontSize: '1.5rem',
                  fontWeight: 800,
                  color: secondsLeft <= 2 ? 'var(--danger)' : 'var(--accent)',
                }}
              >
                00:0{secondsLeft}
              </div>
              <span
                style={{
                  fontSize: '0.78rem',
                  fontWeight: 600,
                  color: oppLocked ? 'var(--success)' : 'var(--ink-3)',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 5,
                }}
              >
                <Lock size={13} />
                {oppLocked ? `${opponent.displayName} locked ban` : `${opponent.displayName} choosing...`}
              </span>
            </div>

            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(4, minmax(0, 1fr))',
                gap: 8,
              }}
            >
              {GAMES.map((g) => {
                const isMine = myBan === g.id;
                return (
                  <button
                    key={g.id}
                    type="button"
                    disabled={Boolean(myBan)}
                    onClick={() => void handleSelectBan(g.id)}
                    style={{
                      padding: '12px 8px',
                      borderRadius: 11,
                      background: isMine ? 'rgba(248, 113, 113, 0.16)' : 'var(--surface-subtle)',
                      border: isMine ? '1.5px solid var(--danger)' : '1px solid var(--border)',
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'center',
                      gap: 4,
                      opacity: myBan && !isMine ? 0.55 : 1,
                    }}
                  >
                    <span style={{ fontSize: '1.35rem' }}>{g.icon}</span>
                    <span style={{ fontSize: '0.74rem', fontWeight: 700, color: isMine ? 'var(--danger)' : 'var(--ink)' }}>
                      {g.title}
                    </span>
                    {isMine && (
                      <span style={{ fontSize: '0.64rem', color: 'var(--danger)', fontWeight: 800, display: 'inline-flex', alignItems: 'center', gap: 3 }}>
                        <Ban size={10} /> BANNED
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </>
        ) : (
          <>
            <h3 style={{ margin: '0 0 12px', fontFamily: 'var(--font-display)', fontSize: '1.25rem' }}>
              Bans Revealed!
            </h3>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, marginBottom: 18 }}>
              <div
                style={{
                  padding: 12,
                  borderRadius: 11,
                  background: 'rgba(248, 113, 113, 0.1)',
                  border: '1px solid rgba(248, 113, 113, 0.35)',
                }}
              >
                <div style={{ fontSize: '0.7rem', color: 'var(--ink-3)', fontWeight: 600 }}>YOU BANNED</div>
                <div style={{ fontWeight: 800, marginTop: 4, color: 'var(--danger)' }}>
                  {gameById(myBan) ? `${gameById(myBan)!.icon} ${gameById(myBan)!.title}` : 'No ban'}
                </div>
              </div>
              <div
                style={{
                  padding: 12,
                  borderRadius: 11,
                  background: 'rgba(248, 113, 113, 0.1)',
                  border: '1px solid rgba(248, 113, 113, 0.35)',
                }}
              >
                <div style={{ fontSize: '0.7rem', color: 'var(--ink-3)', fontWeight: 600 }}>
                  {opponent.displayName.toUpperCase()} BANNED
                </div>
                <div style={{ fontWeight: 800, marginTop: 4, color: 'var(--danger)' }}>
                  {gameById(oppBan) ? `${gameById(oppBan)!.icon} ${gameById(oppBan)!.title}` : 'No ban'}
                </div>
              </div>
            </div>

            <div style={{ fontSize: '0.78rem', color: 'var(--ink-3)', fontWeight: 700, marginBottom: 10 }}>
              {phase === 'landed'
                ? 'SELECTED FROM REMAINING POOL'
                : `SPINNING REMAINING ${remainingPool.length} GAMES...`}
            </div>

            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
                gap: 8,
                marginBottom: 14,
              }}
            >
              {remainingPool.map((g, idx) => {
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
                    <div
                      style={{
                        fontSize: '0.72rem',
                        fontWeight: 700,
                        marginTop: 2,
                        color: activeSlot ? 'var(--accent)' : 'var(--ink-2)',
                      }}
                    >
                      {g.title}
                    </div>
                  </div>
                );
              })}
            </div>

            {phase === 'landed' && chosenGame && (
              <div
                style={{
                  fontSize: '1.15rem',
                  fontWeight: 800,
                  color: 'var(--success)',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                }}
              >
                <Check size={16} /> Starting {chosenGame.icon} {chosenGame.title}!
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
};
