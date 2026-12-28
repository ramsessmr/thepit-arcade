import React, { useCallback, useEffect, useRef, useState } from 'react';
import { defineGameModule, type GameComponentProps } from '../../core/types';
import { usePvpState } from '../../core/pvp';
import { supabase } from '../../core/supabase';
import { bgTicker } from '../../core/bgTimer';
import { sound } from '../../core/sound';

const TARGET_POINTS = 50;
const TARGET_ROUNDS = 3; // Best of 5 (First to 3)
const START_COUNTDOWN_SEC = 4;
const MEDIUM_HALF_DEG = 23; // 46 deg medium arc (+5 pts)
const SMALL_HALF_DEG = 7; // 14 deg inner bullseye arc (+12 pts)
const POINTS_GOOD = 5;
const POINTS_PERFECT = 12;

type CheckResultKind = 'perfect' | 'good' | 'miss';

interface CheckSubmission {
  kind: CheckResultKind;
  points: number;
  pressedDeg: number | null;
}

interface ArmWrestlePvpState extends Record<string, unknown> {
  round: number;
  roundWins: [number, number];
  points: [number, number];
  checkIndex: number;
  zoneCenterDeg: number; // 75..285 so needle always has fair anticipation from 0
  bullseyeCenterDeg: number; // placed inside the medium zone
  direction: 1 | -1; // 1 = CW, -1 = CCW
  speedMs: number; // full 360 sweep duration
  submissions: [CheckSubmission | null, CheckSubmission | null];
  roundActive: boolean;
  banner: string;
}

function polarToCartesian(cx: number, cy: number, r: number, angleDeg: number) {
  const rad = ((angleDeg - 90) * Math.PI) / 180;
  return {
    x: cx + r * Math.cos(rad),
    y: cy + r * Math.sin(rad),
  };
}

function describeArc(
  cx: number,
  cy: number,
  r: number,
  startDeg: number,
  endDeg: number
): string {
  const start = polarToCartesian(cx, cy, r, endDeg);
  const end = polarToCartesian(cx, cy, r, startDeg);
  const largeArc = endDeg - startDeg <= 180 ? '0' : '1';
  return `M ${start.x.toFixed(2)} ${start.y.toFixed(2)} A ${r} ${r} 0 ${largeArc} 0 ${end.x.toFixed(2)} ${end.y.toFixed(2)}`;
}

function angularDiff(a: number, b: number): number {
  return Math.abs(((a - b) % 360 + 540) % 360 - 180);
}

function generateNextCheck(
  maxPoints: number,
  checkIndex: number
): {
  zoneCenterDeg: number;
  bullseyeCenterDeg: number;
  direction: 1 | -1;
  speedMs: number;
} {
  const zoneCenterDeg = 75 + Math.floor(Math.random() * 210);
  const innerOffset = Math.floor(Math.random() * 21) - 10;
  const bullseyeCenterDeg = zoneCenterDeg + innerOffset;
  const direction: 1 | -1 = checkIndex % 2 === 1 ? 1 : Math.random() < 0.55 ? -1 : 1;
  const progress = Math.min(1, maxPoints / TARGET_POINTS);
  const speedMs = Math.round(1950 - progress * 550);
  return { zoneCenterDeg, bullseyeCenterDeg, direction, speedMs };
}

function createInitialState(): ArmWrestlePvpState {
  const first = generateNextCheck(0, 1);
  return {
    round: 1,
    roundWins: [0, 0],
    points: [0, 0],
    checkIndex: 1,
    ...first,
    submissions: [null, null],
    roundActive: true,
    banner: 'Round 1 · Get ready! Hit SPACE or click inside the glowing arc (First to 50 pts).',
  };
}

const ArmWrestleGame: React.FC<GameComponentProps> = ({ onFinish, pvp }) => {
  const { state, ready, remoteFinish, commitState } = usePvpState<ArmWrestlePvpState>(
    pvp,
    createInitialState
  );

  const [countdownSec, setCountdownSec] = useState<number>(START_COUNTDOWN_SEC);
  const [flashKind, setFlashKind] = useState<CheckResultKind | null>(null);

  const finishedRef = useRef(false);
  const stateRef = useRef<ArmWrestlePvpState | null>(null);
  stateRef.current = state;
  const sweepStartRef = useRef<number>(performance.now());
  const localSubmittedKeyRef = useRef<string>('');
  const resolvedKeyRef = useRef<string>('');
  const needleDegRef = useRef<number>(0);
  const needleGroupRef = useRef<SVGGElement | null>(null);
  const myLocalSubRef = useRef<{ key: string; sub: CheckSubmission } | null>(null);
  const seat1SubRef = useRef<{ key: string; sub: CheckSubmission } | null>(null);
  const [localSubState, setLocalSubState] = useState<{ key: string; sub: CheckSubmission } | null>(null);
  const awChannelRef = useRef<ReturnType<NonNullable<typeof supabase>['channel']> | null>(null);

  const mySeat = pvp.mySeat;
  const oppSeat: 0 | 1 = mySeat === 0 ? 1 : 0;

  const finishOnce = useCallback(
    (outcome: 'win' | 'loss' | 'draw', reason: string) => {
      if (finishedRef.current) return;
      finishedRef.current = true;
      window.setTimeout(() => onFinish({ outcome, reason }), 550);
    },
    [onFinish]
  );

  useEffect(() => {
    if (!remoteFinish || finishedRef.current) return;
    if (remoteFinish.winnerId === null) finishOnce('draw', remoteFinish.reason);
    else if (remoteFinish.winnerId === pvp.myId) finishOnce('win', remoteFinish.reason);
    else finishOnce('loss', remoteFinish.reason);
  }, [remoteFinish, pvp.myId, finishOnce]);

  const setNeedleVisual = useCallback((deg: number) => {
    needleDegRef.current = deg;
    if (needleGroupRef.current) {
      needleGroupRef.current.style.transform = `rotate(${deg}deg)`;
    }
  }, []);

  // 4-second "Starting in..." countdown at the beginning of EVERY round
  useEffect(() => {
    if (!ready || !state || !state.roundActive) return;
    setCountdownSec(START_COUNTDOWN_SEC);
    setNeedleVisual(0);

    let rem = START_COUNTDOWN_SEC;
    sound.click();
    const id = window.setInterval(() => {
      rem -= 1;
      if (rem <= 0) {
        window.clearInterval(id);
        setCountdownSec(0);
        sound.rollSelect();
      } else {
        setCountdownSec(rem);
        sound.click();
      }
    }, 1000);

    return () => window.clearInterval(id);
  }, [ready, state?.round, state?.roundActive]);

  const resolveBothSubmissions = useCallback(
    (cur: ArmWrestlePvpState, s0: CheckSubmission, s1: CheckSubmission) => {
      const rKey = `${cur.round}-${cur.checkIndex}`;
      if (resolvedKeyRef.current === rKey) return;
      resolvedKeyRef.current = rKey;

      const nextPoints: [number, number] = [
        cur.points[0] + s0.points,
        cur.points[1] + s1.points,
      ];
      const nextRoundWins: [number, number] = [...cur.roundWins] as [number, number];

      const p0Reached = nextPoints[0] >= TARGET_POINTS;
      const p1Reached = nextPoints[1] >= TARGET_POINTS;

      if ((p0Reached || p1Reached) && nextPoints[0] !== nextPoints[1]) {
        const roundWinner: 0 | 1 = nextPoints[0] > nextPoints[1] ? 0 : 1;
        nextRoundWins[roundWinner] += 1;
        const winnerName = roundWinner === mySeat ? pvp.myName : pvp.opponentName;
        const roundFinished: ArmWrestlePvpState = {
          ...cur,
          points: nextPoints,
          roundWins: nextRoundWins,
          submissions: [s0, s1],
          roundActive: false,
          banner: `💪 ${winnerName} slammed Round ${cur.round} (${nextPoints[roundWinner]}–${nextPoints[1 - roundWinner]} pts)!`,
        };

        if (nextRoundWins[roundWinner] >= TARGET_ROUNDS) {
          const reason = `${winnerName} won Arm Wrestling (${nextRoundWins[roundWinner]}–${nextRoundWins[1 - roundWinner]} rounds)!`;
          void commitState(roundFinished, { winnerSeat: roundWinner, reason });
          finishOnce(roundWinner === mySeat ? 'win' : 'loss', reason);
        } else {
          void commitState(roundFinished);
        }
        return;
      }

      const nextCheckIdx = cur.checkIndex + 1;
      const maxPts = Math.max(nextPoints[0], nextPoints[1]);
      const nextDial = generateNextCheck(maxPts, nextCheckIdx);
      const labelFor = (sub: CheckSubmission) =>
        sub.kind === 'perfect' ? 'PERFECT +12' : sub.kind === 'good' ? 'GOOD +5' : 'MISS';

      void commitState({
        ...cur,
        points: nextPoints,
        checkIndex: nextCheckIdx,
        ...nextDial,
        submissions: [null, null],
        roundActive: true,
        banner: `Check #${cur.checkIndex}: ${pvp.myName} (${labelFor(mySeat === 0 ? s0 : s1)}) · ${pvp.opponentName} (${labelFor(oppSeat === 0 ? s0 : s1)})`,
      });
    },
    [commitState, finishOnce, mySeat, oppSeat, pvp.myName, pvp.opponentName]
  );

  // Authoritative reconciliation: if both submissions exist on the board, Seat 0 resolves them cleanly
  useEffect(() => {
    if (!ready || !state || !state.roundActive || finishedRef.current) return;
    if (state.submissions[0] !== null && state.submissions[1] !== null && mySeat === 0) {
      const t = window.setTimeout(() => {
        const latest = stateRef.current;
        if (!latest || !latest.roundActive) return;
        if (latest.submissions[0] && latest.submissions[1]) {
          resolveBothSubmissions(latest, latest.submissions[0], latest.submissions[1]);
        }
      }, 320);
      return () => window.clearTimeout(t);
    }
  }, [ready, state, mySeat, resolveBothSubmissions]);

  // Race-free Broadcast channel: Seat 1 sends its submission to Seat 0; Seat 0 merges both & commits!
  useEffect(() => {
    if (pvp.isBot || !supabase) return;
    const ch = supabase
      .channel(`aw-sync:${pvp.roomId}`, { config: { broadcast: { self: false } } })
      .on('broadcast', { event: 'aw_sub' }, ({ payload }) => {
        if (!payload || payload.seat !== 1 || !payload.key || !payload.sub) return;
        const incoming = { key: String(payload.key), sub: payload.sub as CheckSubmission };
        seat1SubRef.current = incoming;
        if (mySeat === 0) {
          const cur = stateRef.current;
          if (!cur || !cur.roundActive) return;
          const curKey = `${cur.round}-${cur.checkIndex}`;
          if (incoming.key !== curKey) return;
          const mySub0 =
            myLocalSubRef.current?.key === curKey
              ? myLocalSubRef.current.sub
              : cur.submissions[0];
          if (mySub0) {
            resolveBothSubmissions(cur, mySub0, incoming.sub);
          }
        }
      })
      .subscribe();
    awChannelRef.current = ch;
    return () => {
      if (supabase && awChannelRef.current) void supabase.removeChannel(awChannelRef.current);
      awChannelRef.current = null;
    };
  }, [pvp.roomId, pvp.isBot, mySeat, resolveBothSubmissions]);

  // Seat 1 retries broadcasting its submission every 750ms until the check advances (zero lost packets)
  useEffect(() => {
    if (pvp.isBot || mySeat !== 1 || !localSubState || !state?.roundActive) return;
    const curKey = `${state.round}-${state.checkIndex}`;
    if (localSubState.key !== curKey) return;
    const id = window.setInterval(() => {
      if (awChannelRef.current) {
        void awChannelRef.current.send({
          type: 'broadcast',
          event: 'aw_sub',
          payload: { seat: 1, key: localSubState.key, sub: localSubState.sub },
        });
      }
    }, 750);
    return () => window.clearInterval(id);
  }, [pvp.isBot, mySeat, localSubState, state?.round, state?.checkIndex, state?.roundActive]);

  const submitMyPress = useCallback(
    (timedOut = false) => {
      const cur = stateRef.current;
      if (!ready || !cur || !cur.roundActive || finishedRef.current) return;
      if (countdownSec > 0) return;

      const checkKey = `${cur.round}-${cur.checkIndex}`;
      if (localSubmittedKeyRef.current === checkKey) return;
      localSubmittedKeyRef.current = checkKey;

      const curDeg = needleDegRef.current;
      let kind: CheckResultKind = 'miss';
      let pts = 0;

      if (!timedOut) {
        if (angularDiff(curDeg, cur.bullseyeCenterDeg) <= SMALL_HALF_DEG + 1.5) {
          kind = 'perfect';
          pts = POINTS_PERFECT;
          sound.win();
        } else if (angularDiff(curDeg, cur.zoneCenterDeg) <= MEDIUM_HALF_DEG + 1.5) {
          kind = 'good';
          pts = POINTS_GOOD;
          sound.rollSelect();
        } else {
          kind = 'miss';
          pts = 0;
          sound.error();
        }
      } else {
        sound.error();
      }

      setFlashKind(kind);
      window.setTimeout(() => setFlashKind(null), 550);

      const mySub: CheckSubmission = {
        kind,
        points: pts,
        pressedDeg: timedOut ? null : curDeg,
      };

      myLocalSubRef.current = { key: checkKey, sub: mySub };
      setLocalSubState({ key: checkKey, sub: mySub });

      if (pvp.isBot) {
        // Bot mode: store Seat 0 submission in state so Bot effect responds
        void commitState({
          ...cur,
          submissions: [mySub, cur.submissions[1]],
        });
        return;
      }

      if (mySeat === 0) {
        // Seat 0 is authoritative: if Seat 1 already sent its submission, resolve immediately!
        const s1 =
          seat1SubRef.current?.key === checkKey
            ? seat1SubRef.current.sub
            : cur.submissions[1];
        if (s1) {
          resolveBothSubmissions(cur, mySub, s1);
        } else {
          void commitState({
            ...cur,
            submissions: [mySub, cur.submissions[1]],
          });
        }
      } else {
        // Seat 1 sends its submission via Broadcast directly to Seat 0 (no DB write collision!)
        if (awChannelRef.current) {
          void awChannelRef.current.send({
            type: 'broadcast',
            event: 'aw_sub',
            payload: { seat: 1, key: checkKey, sub: mySub },
          });
        }
      }
    },
    [ready, countdownSec, mySeat, pvp.isBot, commitState, resolveBothSubmissions]
  );

  const submitMyPressRef = useRef(submitMyPress);
  submitMyPressRef.current = submitMyPress;

  // Zero-rerender 60/120fps GPU-accelerated needle sweep (direct SVG transform, zero React setState!)
  const curCheckKey = state ? `${state.round}-${state.checkIndex}` : '';
  const myAlreadySubmitted =
    Boolean(state?.submissions[mySeat]) || localSubState?.key === curCheckKey;
  useEffect(() => {
    if (!ready || !state || !state.roundActive || finishedRef.current) return;
    if (countdownSec > 0 || myAlreadySubmitted) return;

    sweepStartRef.current = performance.now();
    setNeedleVisual(0);

    let rafId = 0;
    const speed = state.speedMs;
    const dir = state.direction;

    const step = (now: number) => {
      const elapsed = now - sweepStartRef.current;
      const frac = elapsed / speed;
      if (frac >= 1) {
        setNeedleVisual(0);
        submitMyPressRef.current(true);
        return;
      }
      const deg = dir === 1 ? frac * 360 : (1 - frac) * 360;
      setNeedleVisual(deg);
      rafId = window.requestAnimationFrame(step);
    };

    rafId = window.requestAnimationFrame(step);
    // Background safety net: if tab is Alt+Tabbed (pausing rAF), finish sweep cleanly via Web Worker
    const unsubBg = bgTicker.subscribe(() => {
      if (performance.now() - sweepStartRef.current >= speed) {
        setNeedleVisual(0);
        submitMyPressRef.current(true);
      }
    });
    return () => {
      window.cancelAnimationFrame(rafId);
      unsubBg();
    };
  }, [ready, state?.round, state?.checkIndex, state?.roundActive, countdownSec, myAlreadySubmitted, setNeedleVisual]);

  // Keyboard SPACE / ENTER support
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'Space' || e.code === 'Enter') {
        const tag = (e.target as HTMLElement)?.tagName;
        if (tag === 'INPUT' || tag === 'TEXTAREA') return;
        e.preventDefault();
        submitMyPressRef.current(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // Pit Bot response (Seat 1)
  useEffect(() => {
    if (!pvp.isBot || !ready || !state || !state.roundActive || finishedRef.current) return;
    if (countdownSec > 0) return;
    if (state.submissions[0] === null || state.submissions[1] !== null) return;

    const t = window.setTimeout(() => {
      const latest = stateRef.current;
      if (finishedRef.current || !latest || !latest.roundActive || !latest.submissions[0]) return;
      const r = Math.random();
      const botSub: CheckSubmission =
        r < 0.34
          ? { kind: 'perfect', points: POINTS_PERFECT, pressedDeg: latest.bullseyeCenterDeg }
          : r < 0.82
          ? { kind: 'good', points: POINTS_GOOD, pressedDeg: latest.zoneCenterDeg }
          : { kind: 'miss', points: 0, pressedDeg: null };
      resolveBothSubmissions(latest, latest.submissions[0], botSub);
    }, 340);
    return () => window.clearTimeout(t);
  }, [pvp.isBot, ready, state?.round, state?.checkIndex, state?.submissions[0], state?.submissions[1], countdownSec, resolveBothSubmissions]);

  // Auto-start next round: Seat 0 fires at 2.2s; Seat 1 has a 3.6s fallback so it NEVER stalls!
  useEffect(() => {
    if (!ready || !state || state.roundActive || finishedRef.current) return;
    if (state.roundWins[0] >= TARGET_ROUNDS || state.roundWins[1] >= TARGET_ROUNDS) return;

    const delayMs = mySeat === 0 ? 2200 : 3600;
    const t = window.setTimeout(() => {
      const latest = stateRef.current;
      if (finishedRef.current || !latest || latest.roundActive) return;
      const nextR = latest.round + 1;
      const nextDial = generateNextCheck(0, 1);
      localSubmittedKeyRef.current = '';
      resolvedKeyRef.current = '';
      myLocalSubRef.current = null;
      seat1SubRef.current = null;
      setLocalSubState(null);
      sound.rollSelect();
      void commitState({
        round: nextR,
        roundWins: latest.roundWins,
        points: [0, 0],
        checkIndex: 1,
        ...nextDial,
        submissions: [null, null],
        roundActive: true,
        banner: `Round ${nextR} · Get ready! First to ${TARGET_POINTS} pts wins the round.`,
      });
    }, delayMs);
    return () => window.clearTimeout(t);
  }, [ready, state?.roundActive, state?.round, state?.roundWins[0], state?.roundWins[1], mySeat, commitState]);

  if (!ready || !state) {
    return (
      <div className="game-surface" style={{ textAlign: 'center', padding: 48, color: 'var(--ink-2)' }}>
        Syncing live 1v1 Arm Wrestling table with {pvp.opponentName}...
      </div>
    );
  }

  const myPts = state.points[mySeat];
  const oppPts = state.points[oppSeat];
  const myWins = state.roundWins[mySeat];
  const oppWins = state.roundWins[oppSeat];
  const mySub =
    localSubState?.key === curCheckKey ? localSubState.sub : state.submissions[mySeat];
  const lockedIn = mySub !== null;
  const inCountdown = state.roundActive && countdownSec > 0;

  const diff = myPts - oppPts;
  const tugPct = Math.max(8, Math.min(92, 50 + (diff / TARGET_POINTS) * 42));

  const cx = 130;
  const cy = 130;
  const radius = 96;
  const mediumArc = describeArc(
    cx,
    cy,
    radius,
    state.zoneCenterDeg - MEDIUM_HALF_DEG,
    state.zoneCenterDeg + MEDIUM_HALF_DEG
  );
  const bullseyeArc = describeArc(
    cx,
    cy,
    radius,
    state.bullseyeCenterDeg - SMALL_HALF_DEG,
    state.bullseyeCenterDeg + SMALL_HALF_DEG
  );
  const frozenDeg = inCountdown
    ? 0
    : lockedIn && mySub?.pressedDeg !== null
    ? mySub.pressedDeg
    : null;

  return (
    <div
      className="game-surface"
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: 18,
        background: 'radial-gradient(circle at 50% 30%, #191B22 0%, #0D0E13 78%)',
      }}
    >
      {/* CHAMPIONSHIP VERSUS SCOREBOARD (Best of 5 · First to 3) */}
      <div
        style={{
          maxWidth: 640,
          width: '100%',
          margin: '0 auto',
          padding: '12px 18px',
          borderRadius: 16,
          background: 'linear-gradient(180deg, rgba(24, 27, 36, 0.96) 0%, rgba(14, 16, 22, 0.98) 100%)',
          border: '1px solid rgba(255, 255, 255, 0.1)',
          boxShadow: '0 10px 28px rgba(0, 0, 0, 0.45)',
          display: 'grid',
          gridTemplateColumns: '1fr auto 1fr',
          alignItems: 'center',
          gap: 14,
        }}
      >
        {/* Left Player (YOU) */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
          <div
            className="avatar-badge sm"
            style={{
              background: '#1B2014',
              border: '1.5px solid #C8FF2E',
              color: '#C8FF2E',
              fontWeight: 900,
              flexShrink: 0,
            }}
          >
            {pvp.myName.slice(0, 2).toUpperCase()}
          </div>
          <div style={{ minWidth: 0 }}>
            <div style={{ fontWeight: 800, fontSize: '0.92rem', color: '#F4F4F6', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {pvp.myName}
            </div>
            <div style={{ display: 'flex', gap: 5, marginTop: 5 }}>
              {[0, 1, 2].map((i) => (
                <span
                  key={i}
                  style={{
                    width: 18,
                    height: 6,
                    borderRadius: 999,
                    background: i < myWins ? '#C8FF2E' : 'rgba(255, 255, 255, 0.12)',
                    boxShadow: i < myWins ? '0 0 10px rgba(200, 255, 46, 0.75)' : 'none',
                    transition: 'all 0.25s ease',
                  }}
                />
              ))}
            </div>
          </div>
        </div>

        {/* Center Versus Score Plate */}
        <div style={{ textAlign: 'center', padding: '0 6px' }}>
          <div
            className="mono"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 10,
              fontSize: '1.75rem',
              fontWeight: 900,
              lineHeight: 1,
              letterSpacing: '-0.02em',
            }}
          >
            <span style={{ color: '#C8FF2E', textShadow: '0 0 14px rgba(200,255,46,0.4)' }}>{myWins}</span>
            <span style={{ color: 'rgba(255,255,255,0.28)', fontSize: '1.1rem' }}>–</span>
            <span style={{ color: '#FF5C70', textShadow: '0 0 14px rgba(255,92,112,0.4)' }}>{oppWins}</span>
          </div>
          <div
            className="mono"
            style={{
              marginTop: 5,
              fontSize: '0.66rem',
              fontWeight: 800,
              letterSpacing: '0.1em',
              color: 'var(--ink-3)',
              textTransform: 'uppercase',
            }}
          >
            ROUND {state.round} · BEST OF 5
          </div>
        </div>

        {/* Right Player (OPPONENT) */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: 10, minWidth: 0 }}>
          <div style={{ minWidth: 0, textAlign: 'right' }}>
            <div style={{ fontWeight: 800, fontSize: '0.92rem', color: '#F4F4F6', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {pvp.opponentName}
            </div>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 5, marginTop: 5 }}>
              {[0, 1, 2].map((i) => (
                <span
                  key={i}
                  style={{
                    width: 18,
                    height: 6,
                    borderRadius: 999,
                    background: i < oppWins ? '#FF5C70' : 'rgba(255, 255, 255, 0.12)',
                    boxShadow: i < oppWins ? '0 0 10px rgba(255, 92, 112, 0.75)' : 'none',
                    transition: 'all 0.25s ease',
                  }}
                />
              ))}
            </div>
          </div>
          <div
            className="avatar-badge sm"
            style={{
              background: '#241519',
              border: '1.5px solid #FF5C70',
              color: '#FF5C70',
              fontWeight: 900,
              flexShrink: 0,
            }}
          >
            {pvp.opponentName.slice(0, 2).toUpperCase()}
          </div>
        </div>
      </div>

      {/* COMPACT LIVE EVENT BAR */}
      <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
        <div className="status-pill">
          <span className={`status-dot ${state.roundActive && !lockedIn && !inCountdown ? 'turn-player' : 'turn-ai'}`} />
          <span>
            {inCountdown ? `Round ${state.round} starting in ${countdownSec}s...` : state.banner}
          </span>
        </div>
        <span className="elo-pill mono" style={{ fontSize: '0.74rem' }}>Check #{state.checkIndex}</span>
      </div>

      {/* TUG-OF-WAR STRENGTH METER */}
      <div
        style={{
          maxWidth: 560,
          width: '100%',
          margin: '0 auto',
          padding: '14px 18px',
          borderRadius: 14,
          background: 'rgba(18, 20, 26, 0.92)',
          border: '1px solid var(--border-strong)',
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: 8 }}>
          <div>
            <strong style={{ color: '#C8FF2E', fontSize: '0.94rem' }}>{pvp.myName} (You)</strong>
            <span className="mono" style={{ marginLeft: 8, fontSize: '1.15rem', fontWeight: 900, color: '#F4F4F6' }}>
              {myPts} / {TARGET_POINTS}
            </span>
          </div>
          <div style={{ textAlign: 'right' }}>
            <span className="mono" style={{ marginRight: 8, fontSize: '1.15rem', fontWeight: 900, color: '#F4F4F6' }}>
              {oppPts} / {TARGET_POINTS}
            </span>
            <strong style={{ color: '#FF5C70', fontSize: '0.94rem' }}>{pvp.opponentName}</strong>
          </div>
        </div>

        <div
          style={{
            position: 'relative',
            height: 16,
            borderRadius: 999,
            background: 'linear-gradient(90deg, rgba(200,255,46,0.22) 0%, #1F222C 50%, rgba(255,92,112,0.22) 100%)',
            border: '1px solid var(--border-strong)',
            overflow: 'hidden',
          }}
        >
          <div
            style={{
              position: 'absolute',
              left: 0,
              top: 0,
              bottom: 0,
              width: `${tugPct}%`,
              background: 'linear-gradient(90deg, #84CC16, #C8FF2E)',
              transition: 'width 0.35s cubic-bezier(0.22, 1, 0.36, 1)',
            }}
          />
          <div
            style={{
              position: 'absolute',
              left: `${tugPct}%`,
              top: '50%',
              transform: 'translate(-50%, -50%)',
              width: 14,
              height: 22,
              borderRadius: 4,
              background: '#FFFFFF',
              boxShadow: '0 0 12px rgba(255,255,255,0.9)',
              transition: 'left 0.35s cubic-bezier(0.22, 1, 0.36, 1)',
            }}
          />
        </div>
      </div>

      {/* CIRCULAR SKILL CHECK DIAL */}
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 14 }}>
        <div
          onPointerDown={(e) => {
            e.preventDefault();
            submitMyPress(false);
          }}
          role="button"
          tabIndex={0}
          aria-label="Strike Skill Check"
          style={{
            position: 'relative',
            width: 260,
            height: 260,
            touchAction: 'manipulation',
            cursor: state.roundActive && !lockedIn && !inCountdown ? 'pointer' : 'default',
            userSelect: 'none',
            borderRadius: '50%',
            boxShadow:
              flashKind === 'perfect'
                ? '0 0 36px rgba(255, 230, 0, 0.6)'
                : flashKind === 'good'
                ? '0 0 28px rgba(198, 241, 53, 0.45)'
                : flashKind === 'miss'
                ? '0 0 28px rgba(255, 69, 87, 0.5)'
                : '0 10px 28px rgba(0, 0, 0, 0.5)',
          }}
        >
          <svg viewBox="0 0 260 260" width="260" height="260" aria-hidden="true">
            <circle
              cx={cx}
              cy={cy}
              r={radius}
              fill="rgba(12, 14, 19, 0.92)"
              stroke="#272A36"
              strokeWidth="18"
            />

            {[0, 90, 180, 270].map((deg) => {
              const p1 = polarToCartesian(cx, cy, radius - 14, deg);
              const p2 = polarToCartesian(cx, cy, radius + 14, deg);
              return (
                <line
                  key={deg}
                  x1={p1.x}
                  y1={p1.y}
                  x2={p2.x}
                  y2={p2.y}
                  stroke="rgba(255,255,255,0.12)"
                  strokeWidth="2"
                />
              );
            })}

            <path
              d={mediumArc}
              fill="none"
              stroke="#84CC16"
              strokeWidth="18"
              strokeLinecap="butt"
              opacity={inCountdown ? 0.35 : 0.9}
            />

            {/* Soft outer gold glow stroke (GPU-cheap vs filter: drop-shadow) */}
            <path
              d={bullseyeArc}
              fill="none"
              stroke="rgba(255, 230, 0, 0.3)"
              strokeWidth="30"
              strokeLinecap="butt"
              opacity={inCountdown ? 0.2 : 1}
            />
            <path
              d={bullseyeArc}
              fill="none"
              stroke="#FFE600"
              strokeWidth="22"
              strokeLinecap="butt"
              opacity={inCountdown ? 0.4 : 1}
            />

            {/* GPU-accelerated rotating needle group (zero React re-renders per frame!) */}
            <g
              ref={needleGroupRef}
              style={{
                transformOrigin: `${cx}px ${cy}px`,
                willChange: 'transform',
                transform: frozenDeg !== null ? `rotate(${frozenDeg}deg)` : undefined,
              }}
            >
              <line
                x1={cx}
                y1={cy - 24}
                x2={cx}
                y2={cy - (radius + 12)}
                stroke={
                  flashKind === 'perfect'
                    ? '#FFE600'
                    : flashKind === 'good'
                    ? '#C8FF2E'
                    : flashKind === 'miss'
                    ? '#FF4557'
                    : '#FFFFFF'
                }
                strokeWidth="5"
                strokeLinecap="round"
              />
            </g>

            <circle cx={cx} cy={cy} r="40" fill="#14161E" stroke={inCountdown ? '#C8FF2E' : '#323646'} strokeWidth="2.5" />
          </svg>

          {/* Center Emblem / 4s Countdown */}
          <div
            style={{
              position: 'absolute',
              inset: 0,
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              pointerEvents: 'none',
            }}
          >
            {inCountdown ? (
              <>
                <span style={{ fontSize: '0.58rem', fontWeight: 800, letterSpacing: '0.08em', color: 'var(--ink-3)', textTransform: 'uppercase' }}>
                  STARTING IN
                </span>
                <span className="mono" style={{ fontSize: '2rem', fontWeight: 900, color: '#C8FF2E', lineHeight: 1.05 }}>
                  {countdownSec}
                </span>
              </>
            ) : (
              <>
                <span style={{ fontSize: '1.45rem', lineHeight: 1 }}>
                  {flashKind === 'perfect'
                    ? '⚡'
                    : flashKind === 'good'
                    ? '💪'
                    : flashKind === 'miss'
                    ? '✖'
                    : '💪'}
                </span>
                <span className="mono" style={{ fontSize: '0.68rem', fontWeight: 800, color: 'var(--ink-3)', marginTop: 3 }}>
                  {state.direction === 1 ? '↻ CW' : '↺ CCW'}
                </span>
              </>
            )}
          </div>
        </div>

        {/* BIG TACTILE STRIKE BUTTON (onPointerDown = 0ms touch lag on mobile!) */}
        <button
          type="button"
          className="btn btn-primary"
          disabled={!state.roundActive || lockedIn || inCountdown}
          onPointerDown={(e) => {
            e.preventDefault();
            submitMyPress(false);
          }}
          style={{ minWidth: 230, fontSize: '0.96rem', padding: '12px 24px', touchAction: 'manipulation' }}
        >
          {!state.roundActive
            ? `Starting Round ${state.round + 1}...`
            : inCountdown
            ? `Starting in ${countdownSec}s...`
            : lockedIn
            ? mySub.kind === 'perfect'
              ? `⚡ PERFECT (+${POINTS_PERFECT}) · Waiting...`
              : mySub.kind === 'good'
              ? `✓ GOOD (+${POINTS_GOOD}) · Waiting...`
              : `✖ MISS (0) · Waiting...`
            : '💪 STRIKE (SPACE / CLICK)'}
        </button>

        {/* Legend */}
        <div style={{ display: 'flex', gap: 16, fontSize: '0.76rem', color: 'var(--ink-3)', flexWrap: 'wrap', justifyContent: 'center' }}>
          <span>
            <strong style={{ color: '#FFE600' }}>■ Small Gold</strong> = +{POINTS_PERFECT} pts
          </span>
          <span>
            <strong style={{ color: '#84CC16' }}>■ Medium Green</strong> = +{POINTS_GOOD} pts
          </span>
          <span>
            <strong style={{ color: '#FF5C70' }}>■ Outside</strong> = 0 pts
          </span>
        </div>
      </div>
    </div>
  );
};

export const armwrestleModule = defineGameModule({
  id: 'armwrestle',
  title: 'Arm Wrestling',
  subtitle: 'Precision Skill Check · First to 50 · Bo5',
  category: 'Mini',
  icon: '💪',
  accent: '#FFE600',
  estimatedTime: '2–3 min',
  description:
    '1v1 Reflex Arm Wrestling! Both players get the exact same circular skill check — hit Medium Green (+5) or inner Gold (+12). First to 50 pts wins the round (Best of 5).',
  Component: ArmWrestleGame,
});
