import React, { useCallback, useEffect, useRef, useState } from 'react';
import { defineGameModule, type GameComponentProps } from '../../core/types';
import { usePvpState } from '../../core/pvp';
import { sound } from '../../core/sound';

const TARGET_POINTS = 50;
const TARGET_ROUNDS = 2; // Best of 3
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
  zoneCenterDeg: number; // 65..295 so needle always has a fair run-up from 0
  bullseyeCenterDeg: number; // placed inside the medium zone
  direction: 1 | -1; // 1 = CW, -1 = CCW
  speedMs: number; // full 360 sweep duration (faster as score climbs)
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
  const diff = Math.abs(((a - b) % 360 + 540) % 360 - 180);
  return diff;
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
  // Keep zone between 75° and 285° so needle starting at 0° always has clean anticipation
  const zoneCenterDeg = 75 + Math.floor(Math.random() * 210);
  // Place small bullseye cleanly inside the medium zone (±10° offset from medium center)
  const innerOffset = Math.floor(Math.random() * 21) - 10;
  const bullseyeCenterDeg = zoneCenterDeg + innerOffset;
  const direction: 1 | -1 = checkIndex % 2 === 1 ? 1 : Math.random() < 0.55 ? -1 : 1;
  // Gradually ramp speed from 1950ms down to 1350ms as players approach 50 pts
  const progress = Math.min(1, maxPoints / TARGET_POINTS);
  const speedMs = Math.round(1950 - progress * 580);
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
    banner: 'Round 1 · Press SPACE or Strike inside the glowing zone! First to 50 pts wins the round.',
  };
}

const ArmWrestleGame: React.FC<GameComponentProps> = ({ onFinish, pvp }) => {
  const { state, ready, remoteFinish, commitState } = usePvpState<ArmWrestlePvpState>(
    pvp,
    createInitialState
  );

  const [needleDeg, setNeedleDeg] = useState(0);
  const [flashKind, setFlashKind] = useState<CheckResultKind | null>(null);
  const finishedRef = useRef(false);
  const sweepStartRef = useRef<number>(performance.now());
  const localSubmittedKeyRef = useRef<string>('');
  const needleDegRef = useRef<number>(0);

  const mySeat = pvp.mySeat;
  const oppSeat: 0 | 1 = mySeat === 0 ? 1 : 0;

  const finishOnce = (outcome: 'win' | 'loss' | 'draw', reason: string) => {
    if (finishedRef.current) return;
    finishedRef.current = true;
    window.setTimeout(() => onFinish({ outcome, reason }), 550);
  };

  useEffect(() => {
    if (!remoteFinish || finishedRef.current) return;
    if (remoteFinish.winnerId === null) finishOnce('draw', remoteFinish.reason);
    else if (remoteFinish.winnerId === pvp.myId) finishOnce('win', remoteFinish.reason);
    else finishOnce('loss', remoteFinish.reason);
  }, [remoteFinish, pvp.myId]);

  const resolveBothSubmissions = useCallback(
    (cur: ArmWrestlePvpState, s0: CheckSubmission, s1: CheckSubmission) => {
      const nextPoints: [number, number] = [
        cur.points[0] + s0.points,
        cur.points[1] + s1.points,
      ];
      const nextRoundWins: [number, number] = [...cur.roundWins] as [number, number];

      const p0Reached = nextPoints[0] >= TARGET_POINTS;
      const p1Reached = nextPoints[1] >= TARGET_POINTS;

      // Check round completion (exact tie above 50 -> sudden death extra check!)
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

      // Advance to next shared skill check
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
    [commitState, mySeat, oppSeat, pvp.myName, pvp.opponentName]
  );

  const submitMyPress = useCallback(
    (forcedMiss = false) => {
      if (!ready || !state || !state.roundActive || finishedRef.current) return;
      if (state.submissions[mySeat] !== null) return;
      const checkKey = `${state.round}-${state.checkIndex}`;
      if (localSubmittedKeyRef.current === checkKey) return;
      localSubmittedKeyRef.current = checkKey;

      const curDeg = needleDegRef.current;
      let kind: CheckResultKind = 'miss';
      let pts = 0;

      if (!forcedMiss) {
        if (angularDiff(curDeg, state.bullseyeCenterDeg) <= SMALL_HALF_DEG + 1.5) {
          kind = 'perfect';
          pts = POINTS_PERFECT;
          sound.win();
        } else if (angularDiff(curDeg, state.zoneCenterDeg) <= MEDIUM_HALF_DEG + 1.5) {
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
        pressedDeg: forcedMiss ? null : curDeg,
      };

      const oppSub = state.submissions[oppSeat];
      if (oppSub !== null) {
        const s0 = mySeat === 0 ? mySub : oppSub;
        const s1 = mySeat === 1 ? mySub : oppSub;
        resolveBothSubmissions(state, s0, s1);
      } else {
        const nextSubs: [CheckSubmission | null, CheckSubmission | null] = [
          mySeat === 0 ? mySub : state.submissions[0],
          mySeat === 1 ? mySub : state.submissions[1],
        ];
        void commitState({
          ...state,
          submissions: nextSubs,
        });
      }
    },
    [ready, state, mySeat, oppSeat, commitState, resolveBothSubmissions]
  );

  // 60fps needle sweep animation for each shared skill check
  useEffect(() => {
    if (!ready || !state || !state.roundActive || finishedRef.current) return;
    if (state.submissions[mySeat] !== null) return;

    sweepStartRef.current = performance.now();
    needleDegRef.current = 0;
    setNeedleDeg(0);

    let rafId = 0;
    const step = (now: number) => {
      const elapsed = now - sweepStartRef.current;
      const frac = elapsed / state.speedMs;
      if (frac >= 1) {
        needleDegRef.current = 360;
        setNeedleDeg(0);
        submitMyPress(true);
        return;
      }
      const deg = state.direction === 1 ? frac * 360 : (1 - frac) * 360;
      needleDegRef.current = deg;
      setNeedleDeg(deg);
      rafId = window.requestAnimationFrame(step);
    };

    rafId = window.requestAnimationFrame(step);
    return () => window.cancelAnimationFrame(rafId);
  }, [ready, state?.round, state?.checkIndex, state?.roundActive, state?.submissions[mySeat], mySeat]);

  // Keyboard SPACE / ENTER support for instant reflex strikes
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'Space' || e.code === 'Enter') {
        const tag = (e.target as HTMLElement)?.tagName;
        if (tag === 'INPUT' || tag === 'TEXTAREA') return;
        e.preventDefault();
        submitMyPress(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [submitMyPress]);

  // Pit Bot response (Seat 1)
  useEffect(() => {
    if (!pvp.isBot || !ready || !state || !state.roundActive || finishedRef.current) return;
    if (state.submissions[0] === null || state.submissions[1] !== null) return;

    const t = window.setTimeout(() => {
      if (finishedRef.current) return;
      const r = Math.random();
      const botSub: CheckSubmission =
        r < 0.34
          ? { kind: 'perfect', points: POINTS_PERFECT, pressedDeg: state.bullseyeCenterDeg }
          : r < 0.82
          ? { kind: 'good', points: POINTS_GOOD, pressedDeg: state.zoneCenterDeg }
          : { kind: 'miss', points: 0, pressedDeg: null };
      resolveBothSubmissions(state, state.submissions[0]!, botSub);
    }, 340);
    return () => window.clearTimeout(t);
  }, [pvp.isBot, ready, state, resolveBothSubmissions]);

  // Auto-start next round after 2.6s when a round finishes (no manual click!)
  useEffect(() => {
    if (!ready || !state || state.roundActive || finishedRef.current) return;
    if (state.roundWins[0] >= TARGET_ROUNDS || state.roundWins[1] >= TARGET_ROUNDS) return;
    if (mySeat !== 0) return;

    const t = window.setTimeout(() => {
      if (finishedRef.current) return;
      const nextR = state.round + 1;
      const nextDial = generateNextCheck(0, 1);
      sound.rollSelect();
      void commitState({
        round: nextR,
        roundWins: state.roundWins,
        points: [0, 0],
        checkIndex: 1,
        ...nextDial,
        submissions: [null, null],
        roundActive: true,
        banner: `Round ${nextR} · First to ${TARGET_POINTS} pts! Press SPACE or click Strike.`,
      });
    }, 2600);
    return () => window.clearTimeout(t);
  }, [ready, state?.roundActive, state?.round, state?.roundWins, mySeat, commitState]);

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
  const mySub = state.submissions[mySeat];
  const lockedIn = mySub !== null;

  // Tug-of-war power meter: 50% = neutral, shifts left/right with point lead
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
  const displayNeedleDeg = lockedIn && mySub?.pressedDeg !== null ? mySub.pressedDeg : needleDeg;
  const needleTip = polarToCartesian(cx, cy, radius + 12, displayNeedleDeg);
  const needleBase = polarToCartesian(cx, cy, 24, displayNeedleDeg);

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
      {/* TOP STATUS BAR */}
      <div className="game-status-bar">
        <div className="status-pill">
          <span className={`status-dot ${state.roundActive && !lockedIn ? 'turn-player' : 'turn-ai'}`} />
          <span>{state.banner}</span>
        </div>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
          <span className="elo-pill mono">Check #{state.checkIndex}</span>
          <span className="elo-pill mono">
            Bo3 · You {myWins} – {oppWins} {pvp.opponentName}
          </span>
        </div>
      </div>

      {/* TUG-OF-WAR ARM WRESTLE STRENGTH METER */}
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

      {/* OUTLAST TRIALS CIRCULAR SKILL CHECK DIAL */}
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 14 }}>
        <div
          onClick={() => submitMyPress(false)}
          role="button"
          tabIndex={0}
          aria-label="Strike Skill Check"
          style={{
            position: 'relative',
            width: 260,
            height: 260,
            cursor: state.roundActive && !lockedIn ? 'pointer' : 'default',
            userSelect: 'none',
            borderRadius: '50%',
            boxShadow:
              flashKind === 'perfect'
                ? '0 0 42px rgba(255, 230, 0, 0.65)'
                : flashKind === 'good'
                ? '0 0 34px rgba(198, 241, 53, 0.5)'
                : flashKind === 'miss'
                ? '0 0 34px rgba(255, 69, 87, 0.55)'
                : '0 12px 36px rgba(0, 0, 0, 0.55)',
            transition: 'box-shadow 0.2s ease',
          }}
        >
          <svg viewBox="0 0 260 260" width="260" height="260" aria-hidden="true">
            {/* Base Dark Ring */}
            <circle
              cx={cx}
              cy={cy}
              r={radius}
              fill="rgba(12, 14, 19, 0.92)"
              stroke="#272A36"
              strokeWidth="18"
            />

            {/* Subtle tick marks */}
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

            {/* MEDIUM ZONE (Good · +5 pts) */}
            <path
              d={mediumArc}
              fill="none"
              stroke="#84CC16"
              strokeWidth="18"
              strokeLinecap="butt"
              opacity="0.9"
            />

            {/* SMALL INNER ZONE (Perfect · +12 pts) */}
            <path
              d={bullseyeArc}
              fill="none"
              stroke="#FFE600"
              strokeWidth="22"
              strokeLinecap="butt"
              style={{ filter: 'drop-shadow(0 0 8px rgba(255, 230, 0, 0.9))' }}
            />

            {/* ROTATING NEEDLE */}
            <line
              x1={needleBase.x}
              y1={needleBase.y}
              x2={needleTip.x}
              y2={needleTip.y}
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
              style={{ filter: 'drop-shadow(0 0 6px rgba(255,255,255,0.8))' }}
            />

            {/* Center Hub */}
            <circle cx={cx} cy={cy} r="36" fill="#14161E" stroke="#323646" strokeWidth="2.5" />
          </svg>

          {/* Center Emblem / Feedback */}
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
          </div>
        </div>

        {/* BIG TACTILE STRIKE BUTTON */}
        <button
          type="button"
          className="btn btn-primary"
          disabled={!state.roundActive || lockedIn}
          onClick={() => submitMyPress(false)}
          style={{ minWidth: 220, fontSize: '0.96rem', padding: '12px 24px' }}
        >
          {!state.roundActive
            ? `Starting Round ${state.round + 1}...`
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
  subtitle: 'Outlast Skill Check · First to 50 · Bo3',
  category: 'Mini',
  icon: '💪',
  accent: '#FFE600',
  estimatedTime: '1–2 min',
  description:
    'Outlast Trials-style 1v1 Arm Wrestling! Both players get the exact same circular skill check — hit Medium (+5) or inner Gold (+12). First to 50 pts wins the round (Bo3).',
  Component: ArmWrestleGame,
});
