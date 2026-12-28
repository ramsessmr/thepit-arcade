import React, { useEffect, useMemo, useRef, useState } from 'react';
import { defineGameModule, type GameComponentProps } from '../../core/types';
import { usePvpState } from '../../core/pvp';
import { sound } from '../../core/sound';

interface BGState {
  points: number[];
  barWhite: number;
  barBlack: number;
  offWhite: number;
  offBlack: number;
}

interface BGMove {
  from: number;
  to: number;
  die: number;
}

interface BackgammonPvpState extends Record<string, unknown> {
  board: BGState;
  turnSeat: 0 | 1; // 0 = White/Ivory, 1 = Black/Charcoal
  rolledPair: [number, number] | null;
  remainingDice: number[];
  statusMsg: string;
}

function createInitialBoard(): BGState {
  const points = new Array(24).fill(0);
  points[23] = 2;
  points[12] = 5;
  points[7] = 3;
  points[5] = 5;
  points[0] = -2;
  points[11] = -5;
  points[16] = -3;
  points[18] = -5;
  return { points, barWhite: 0, barBlack: 0, offWhite: 0, offBlack: 0 };
}

function canBearOff(state: BGState, player: 'w' | 'b'): boolean {
  if (player === 'w') {
    if (state.barWhite > 0) return false;
    for (let i = 6; i < 24; i++) if (state.points[i] > 0) return false;
    return true;
  } else {
    if (state.barBlack > 0) return false;
    for (let i = 0; i < 18; i++) if (state.points[i] < 0) return false;
    return true;
  }
}

function getLegalMovesForDie(state: BGState, player: 'w' | 'b', die: number): BGMove[] {
  const moves: BGMove[] = [];
  if (player === 'w') {
    if (state.barWhite > 0) {
      const target = 24 - die;
      if (state.points[target] >= -1) moves.push({ from: -1, to: target, die });
      return moves;
    }
    const bear = canBearOff(state, 'w');
    let highestHome = -1;
    for (let i = 5; i >= 0; i--) {
      if (state.points[i] > 0) {
        highestHome = i;
        break;
      }
    }
    for (let i = 23; i >= 0; i--) {
      if (state.points[i] <= 0) continue;
      const target = i - die;
      if (target >= 0) {
        if (state.points[target] >= -1) moves.push({ from: i, to: target, die });
      } else if (bear && (target === -1 || i === highestHome)) {
        moves.push({ from: i, to: -2, die });
      }
    }
  } else {
    if (state.barBlack > 0) {
      const target = die - 1;
      if (state.points[target] <= 1) moves.push({ from: -1, to: target, die });
      return moves;
    }
    const bear = canBearOff(state, 'b');
    let lowestHome = 24;
    for (let i = 18; i <= 23; i++) {
      if (state.points[i] < 0) {
        lowestHome = i;
        break;
      }
    }
    for (let i = 0; i < 24; i++) {
      if (state.points[i] >= 0) continue;
      const target = i + die;
      if (target <= 23) {
        if (state.points[target] <= 1) moves.push({ from: i, to: target, die });
      } else if (bear && (target === 24 || i === lowestHome)) {
        moves.push({ from: i, to: -2, die });
      }
    }
  }
  return moves;
}

function getAllLegalMoves(state: BGState, player: 'w' | 'b', dice: number[]): BGMove[] {
  const uniqueDice = Array.from(new Set(dice));
  const all: BGMove[] = [];
  for (const d of uniqueDice) all.push(...getLegalMovesForDie(state, player, d));
  return all;
}

function applyMove(state: BGState, player: 'w' | 'b', move: BGMove): BGState {
  const next: BGState = { ...state, points: [...state.points] };
  if (player === 'w') {
    if (move.from === -1) next.barWhite -= 1;
    else next.points[move.from] -= 1;
    if (move.to === -2) next.offWhite += 1;
    else if (next.points[move.to] === -1) {
      next.points[move.to] = 1;
      next.barBlack += 1;
    } else next.points[move.to] += 1;
  } else {
    if (move.from === -1) next.barBlack -= 1;
    else next.points[move.from] += 1;
    if (move.to === -2) next.offBlack += 1;
    else if (next.points[move.to] === 1) {
      next.points[move.to] = -1;
      next.barWhite += 1;
    } else next.points[move.to] -= 1;
  }
  return next;
}

function rollDicePair(): [number, number] {
  return [1 + Math.floor(Math.random() * 6), 1 + Math.floor(Math.random() * 6)];
}

function expandDice([d1, d2]: [number, number]): number[] {
  return d1 === d2 ? [d1, d1, d1, d1] : [d1, d2];
}

const BackgammonGame: React.FC<GameComponentProps> = ({ onFinish, pvp }) => {
  const mySide: 'w' | 'b' = pvp.mySeat === 0 ? 'w' : 'b';
  const { state, ready, remoteFinish, commitState } = usePvpState<BackgammonPvpState>(pvp, () => ({
    board: createInitialBoard(),
    turnSeat: 0,
    rolledPair: null,
    remainingDice: [],
    statusMsg: 'Ivory rolls first to start the match.',
  }));

  const [selectedFrom, setSelectedFrom] = useState<number | null>(null);
  const finishedRef = useRef(false);

  const finishOnce = (outcome: 'win' | 'loss' | 'draw', reason: string) => {
    if (finishedRef.current) return;
    finishedRef.current = true;
    onFinish({ outcome, reason });
  };

  useEffect(() => {
    if (!remoteFinish || finishedRef.current) return;
    if (remoteFinish.winnerId === null) finishOnce('draw', remoteFinish.reason);
    else if (remoteFinish.winnerId === pvp.myId) finishOnce('win', remoteFinish.reason);
    else finishOnce('loss', remoteFinish.reason);
  }, [remoteFinish, pvp.myId]);

  const isMyTurn = ready && state?.turnSeat === pvp.mySeat && !finishedRef.current;

  const legalMoves = useMemo(() => {
    if (!state || !isMyTurn || state.remainingDice.length === 0) return [];
    return getAllLegalMoves(state.board, mySide, state.remainingDice);
  }, [state, isMyTurn, mySide]);

  const legalFromSet = useMemo(() => new Set(legalMoves.map((m) => m.from)), [legalMoves]);

  const targetsForSelected = useMemo(() => {
    if (selectedFrom === null) return [];
    return legalMoves.filter((m) => m.from === selectedFrom);
  }, [legalMoves, selectedFrom]);

  const handleRoll = () => {
    if (!state || !isMyTurn || state.remainingDice.length > 0) return;
    sound.dice();
    const pair = rollDicePair();
    const expanded = expandDice(pair);
    const possible = getAllLegalMoves(state.board, mySide, expanded);

    if (possible.length === 0) {
      const nextSeat: 0 | 1 = pvp.mySeat === 0 ? 1 : 0;
      void commitState({
        ...state,
        turnSeat: nextSeat,
        rolledPair: pair,
        remainingDice: [],
        statusMsg: `${pvp.myName} rolled ${pair[0]} & ${pair[1]} — no legal moves. Passing turn.`,
      });
      return;
    }

    const myBar = mySide === 'w' ? state.board.barWhite : state.board.barBlack;
    if (myBar > 0) setSelectedFrom(-1);
    void commitState({
      ...state,
      rolledPair: pair,
      remainingDice: expanded,
      statusMsg: `${pvp.myName} rolled ${pair[0]} & ${pair[1]}.`,
    });
  };

  const executeMove = (move: BGMove) => {
    if (!state || !isMyTurn) return;
    sound.move();
    const nextBoard = applyMove(state.board, mySide, move);
    const nextDice = [...state.remainingDice];
    const dieIdx = nextDice.indexOf(move.die);
    if (dieIdx >= 0) nextDice.splice(dieIdx, 1);
    setSelectedFrom(null);

    const myOff = mySide === 'w' ? nextBoard.offWhite : nextBoard.offBlack;
    if (myOff >= 15) {
      const reason = `${pvp.myName} bore off all 15 checkers!`;
      void commitState(
        { ...state, board: nextBoard, remainingDice: [], statusMsg: reason },
        { winnerSeat: pvp.mySeat, reason }
      );
      finishOnce('win', reason);
      return;
    }

    const nextSeat: 0 | 1 = pvp.mySeat === 0 ? 1 : 0;
    if (nextDice.length === 0 || getAllLegalMoves(nextBoard, mySide, nextDice).length === 0) {
      void commitState({
        ...state,
        board: nextBoard,
        turnSeat: nextSeat,
        rolledPair: null,
        remainingDice: [],
        statusMsg: `${pvp.opponentName}'s turn to roll.`,
      });
      return;
    }

    const myBar = mySide === 'w' ? nextBoard.barWhite : nextBoard.barBlack;
    if (myBar > 0) setSelectedFrom(-1);
    void commitState({
      ...state,
      board: nextBoard,
      remainingDice: nextDice,
    });
  };

  const handlePointClick = (ptIdx: number) => {
    if (!state || !isMyTurn || state.remainingDice.length === 0) return;
    const matchingTarget = targetsForSelected.find((m) => m.to === ptIdx);
    if (matchingTarget) {
      executeMove(matchingTarget);
      return;
    }
    if (legalFromSet.has(ptIdx)) {
      sound.click();
      setSelectedFrom(selectedFrom === ptIdx ? null : ptIdx);
    } else {
      setSelectedFrom(null);
    }
  };

  if (!ready || !state) {
    return (
      <div className="game-surface" style={{ textAlign: 'center', padding: 48, color: 'var(--ink-2)' }}>
        Syncing live 1v1 Backgammon table with {pvp.opponentName}...
      </div>
    );
  }

  const bearOffMove = targetsForSelected.find((m) => m.to === -2);
  const myOff = mySide === 'w' ? state.board.offWhite : state.board.offBlack;
  const oppOff = mySide === 'w' ? state.board.offBlack : state.board.offWhite;
  const myBar = mySide === 'w' ? state.board.barWhite : state.board.barBlack;
  const oppBar = mySide === 'w' ? state.board.barBlack : state.board.barWhite;

  const renderPoint = (ptIdx: number, isTop: boolean) => {
    const count = state.board.points[ptIdx];
    const absCount = Math.abs(count);
    const isWhite = count > 0;
    const isSourceable = isMyTurn && legalFromSet.has(ptIdx);
    const isSelected = selectedFrom === ptIdx;
    const isTarget = targetsForSelected.some((m) => m.to === ptIdx);
    const visibleCheckers = Math.min(5, absCount);

    return (
      <button
        key={ptIdx}
        type="button"
        onClick={() => handlePointClick(ptIdx)}
        style={{
          position: 'relative',
          height: 158,
          display: 'flex',
          flexDirection: isTop ? 'column' : 'column-reverse',
          alignItems: 'center',
          padding: '6px 2px',
          background: isSelected
            ? 'rgba(22, 121, 75, 0.14)'
            : isTarget
            ? 'rgba(22, 121, 75, 0.1)'
            : 'transparent',
          borderRadius: 6,
          border: isTarget
            ? '1.5px dashed #16794B'
            : isSelected
            ? '1.5px solid #16794B'
            : '1px solid transparent',
        }}
      >
        <div
          style={{
            position: 'absolute',
            inset: isTop ? '0 3px 16px 3px' : '16px 3px 0 3px',
            clipPath: isTop
              ? 'polygon(0 0, 100% 0, 50% 100%)'
              : 'polygon(50% 0, 0 100%, 100% 100%)',
            background: ptIdx % 2 === 0 ? '#5C4B3B' : '#35322F',
            opacity: 0.9,
            pointerEvents: 'none',
          }}
        />
        <span
          className="mono"
          style={{
            position: 'absolute',
            [isTop ? 'bottom' : 'top']: 2,
            fontSize: '0.62rem',
            color: 'var(--ink-3)',
            zIndex: 1,
          }}
        >
          {ptIdx + 1}
        </span>

        {Array.from({ length: visibleCheckers }).map((_, i) => (
          <div
            key={i}
            style={{
              width: 'min(30px, 84%)',
              aspectRatio: '1 / 1',
              borderRadius: '50%',
              marginTop: isTop && i > 0 ? -4 : 0,
              marginBottom: !isTop && i > 0 ? -4 : 0,
              zIndex: 2,
              background: isWhite ? '#FFFFFF' : '#1E1E22',
              border:
                isSourceable && i === visibleCheckers - 1
                  ? '2px solid #34D399'
                  : isWhite
                  ? '1.5px solid #A8A29E'
                  : '1.5px solid #09090B',
              display: 'grid',
              placeItems: 'center',
              fontSize: '0.66rem',
              fontWeight: 700,
              color: isWhite ? '#111111' : '#FFFFFF',
            }}
          >
            {absCount > 5 && i === visibleCheckers - 1 ? absCount : ''}
          </div>
        ))}
      </button>
    );
  };

  const topLeft = [12, 13, 14, 15, 16, 17];
  const topRight = [18, 19, 20, 21, 22, 23];
  const bottomLeft = [11, 10, 9, 8, 7, 6];
  const bottomRight = [5, 4, 3, 2, 1, 0];

  return (
    <div className="game-surface">
      <div className="game-status-bar">
        <div className="status-pill">
          <span className={`status-dot ${isMyTurn ? 'turn-player' : 'turn-ai'}`} />
          <span>{state.statusMsg}</span>
        </div>
        <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
          <span className="elo-pill mono">You ({mySide === 'w' ? 'Ivory' : 'Charcoal'}) · {myOff}/15</span>
          <span className="elo-pill mono">{pvp.opponentName} · {oppOff}/15</span>
        </div>
      </div>

      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap', marginBottom: 16 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <button
            type="button"
            className="btn btn-primary"
            disabled={!isMyTurn || state.remainingDice.length > 0}
            onClick={handleRoll}
          >
            Roll Dice
          </button>

          {bearOffMove && (
            <button type="button" className="btn btn-success" onClick={() => executeMove(bearOffMove)}>
              Bear Off Checker
            </button>
          )}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          {state.rolledPair ? (
            <>
              <span style={{ fontSize: '0.82rem', color: 'var(--ink-3)' }}>Dice</span>
              {state.remainingDice.length > 0 ? (
                state.remainingDice.map((d, idx) => (
                  <span
                    key={`${d}-${idx}`}
                    className="mono"
                    style={{
                      width: 34,
                      height: 34,
                      borderRadius: 8,
                      display: 'grid',
                      placeItems: 'center',
                      background: '#FFFFFF',
                      color: '#111111',
                      border: '1.5px solid #111111',
                      fontWeight: 700,
                      fontSize: '1rem',
                    }}
                  >
                    {d}
                  </span>
                ))
              ) : (
                <span className="mono" style={{ color: 'var(--ink-3)', fontSize: '0.84rem' }}>
                  [{state.rolledPair[0]}, {state.rolledPair[1]}]
                </span>
              )}
            </>
          ) : (
            <span style={{ fontSize: '0.82rem', color: 'var(--ink-3)' }}>
              {mySide === 'w' ? 'Ivory moves 24 → 1' : 'Charcoal moves 1 → 24'}
            </span>
          )}
        </div>
      </div>

      <div
        style={{
          background: '#1A1917',
          border: '1px solid #2F2D28',
          borderRadius: 14,
          padding: 14,
          display: 'grid',
          gridTemplateColumns: '6fr 52px 6fr',
          gap: 10,
        }}
      >
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(6, 1fr)', gap: 2 }}>
          {topLeft.map((idx) => renderPoint(idx, true))}
        </div>

        <div
          style={{
            gridRow: '1 / span 2',
            background: '#131210',
            borderRadius: 9,
            border: '1px solid #2F2D28',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'space-around',
            padding: '10px 4px',
          }}
        >
          <div style={{ textAlign: 'center' }}>
            <div style={{ fontSize: '0.62rem', color: 'var(--ink-3)', marginBottom: 4, fontWeight: 600 }}>OPP</div>
            <div className="mono" style={{ width: 30, height: 30, borderRadius: '50%', display: 'grid', placeItems: 'center', border: '1px solid #C8C0B2', fontWeight: 700, fontSize: '0.82rem' }}>
              {oppBar}
            </div>
          </div>

          <button
            type="button"
            disabled={myBar === 0 || !isMyTurn}
            onClick={() => setSelectedFrom(-1)}
            style={{
              textAlign: 'center',
              padding: 4,
              borderRadius: 8,
              border: selectedFrom === -1 ? '1.5px solid #16794B' : '1px solid transparent',
            }}
          >
            <div style={{ fontSize: '0.62rem', color: 'var(--ink-3)', marginBottom: 4, fontWeight: 600 }}>YOU</div>
            <div className="mono" style={{ width: 30, height: 30, borderRadius: '50%', display: 'grid', placeItems: 'center', border: '1px solid #C8C0B2', fontWeight: 700, fontSize: '0.82rem' }}>
              {myBar}
            </div>
          </button>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(6, 1fr)', gap: 2 }}>
          {topRight.map((idx) => renderPoint(idx, true))}
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(6, 1fr)', gap: 2 }}>
          {bottomLeft.map((idx) => renderPoint(idx, false))}
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(6, 1fr)', gap: 2 }}>
          {bottomRight.map((idx) => renderPoint(idx, false))}
        </div>
      </div>
    </div>
  );
};

export const backgammonModule = defineGameModule({
  id: 'backgammon',
  title: 'Backgammon',
  subtitle: 'Classic 24-Point Live 1v1',
  category: 'Board',
  icon: '🎲',
  accent: '#9A5B25',
  estimatedTime: '3–6 min',
  description: 'Live 1v1 Backgammon — roll dice, hit blots, control points, and bear off all 15 checkers first.',
  Component: BackgammonGame,
});
