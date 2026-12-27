import React, { useEffect, useMemo, useRef, useState } from 'react';
import { defineGameModule, type GameComponentProps } from '../../core/types';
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

  return {
    points,
    barWhite: 0,
    barBlack: 0,
    offWhite: 0,
    offBlack: 0,
  };
}

function canBearOff(state: BGState, player: 'w' | 'b'): boolean {
  if (player === 'w') {
    if (state.barWhite > 0) return false;
    for (let i = 6; i < 24; i++) {
      if (state.points[i] > 0) return false;
    }
    return true;
  } else {
    if (state.barBlack > 0) return false;
    for (let i = 0; i < 18; i++) {
      if (state.points[i] < 0) return false;
    }
    return true;
  }
}

function getLegalMovesForDie(state: BGState, player: 'w' | 'b', die: number): BGMove[] {
  const moves: BGMove[] = [];
  if (player === 'w') {
    if (state.barWhite > 0) {
      const target = 24 - die;
      if (state.points[target] >= -1) {
        moves.push({ from: -1, to: target, die });
      }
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
        if (state.points[target] >= -1) {
          moves.push({ from: i, to: target, die });
        }
      } else if (bear) {
        if (target === -1 || i === highestHome) {
          moves.push({ from: i, to: -2, die });
        }
      }
    }
  } else {
    if (state.barBlack > 0) {
      const target = die - 1;
      if (state.points[target] <= 1) {
        moves.push({ from: -1, to: target, die });
      }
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
        if (state.points[target] <= 1) {
          moves.push({ from: i, to: target, die });
        }
      } else if (bear) {
        if (target === 24 || i === lowestHome) {
          moves.push({ from: i, to: -2, die });
        }
      }
    }
  }
  return moves;
}

function getAllLegalMoves(state: BGState, player: 'w' | 'b', dice: number[]): BGMove[] {
  const uniqueDice = Array.from(new Set(dice));
  const all: BGMove[] = [];
  for (const d of uniqueDice) {
    all.push(...getLegalMovesForDie(state, player, d));
  }
  return all;
}

function applyMove(state: BGState, player: 'w' | 'b', move: BGMove): BGState {
  const next: BGState = {
    ...state,
    points: [...state.points],
  };

  if (player === 'w') {
    if (move.from === -1) next.barWhite -= 1;
    else next.points[move.from] -= 1;

    if (move.to === -2) {
      next.offWhite += 1;
    } else {
      if (next.points[move.to] === -1) {
        next.points[move.to] = 1;
        next.barBlack += 1;
      } else {
        next.points[move.to] += 1;
      }
    }
  } else {
    if (move.from === -1) next.barBlack -= 1;
    else next.points[move.from] += 1;

    if (move.to === -2) {
      next.offBlack += 1;
    } else {
      if (next.points[move.to] === 1) {
        next.points[move.to] = -1;
        next.barWhite += 1;
      } else {
        next.points[move.to] -= 1;
      }
    }
  }
  return next;
}

function rollDicePair(): [number, number] {
  return [1 + Math.floor(Math.random() * 6), 1 + Math.floor(Math.random() * 6)];
}

function expandDice([d1, d2]: [number, number]): number[] {
  return d1 === d2 ? [d1, d1, d1, d1] : [d1, d2];
}

function evaluateBlackBoard(state: BGState): number {
  let score = state.offBlack * 65 - state.barBlack * 55 + state.barWhite * 42;
  for (let i = 0; i < 24; i++) {
    const c = state.points[i];
    if (c < 0) {
      const count = -c;
      score += count * (i + 1) * 1.4;
      if (count >= 2) score += 12;
      if (count === 1) score -= 9;
    }
  }
  return score;
}

function chooseBestAiMove(state: BGState, dice: number[]): BGMove | null {
  const moves = getAllLegalMoves(state, 'b', dice);
  if (moves.length === 0) return null;

  let bestScore = -Infinity;
  let bestMove = moves[0];
  for (const m of moves) {
    const next = applyMove(state, 'b', m);
    let score = evaluateBlackBoard(next);
    if (m.to === -2) score += 40;
    if (m.to >= 0 && state.points[m.to] === 1) score += 28;
    if (score > bestScore) {
      bestScore = score;
      bestMove = m;
    }
  }
  return bestMove;
}

const BackgammonGame: React.FC<GameComponentProps> = ({ onFinish }) => {
  const [board, setBoard] = useState<BGState>(() => createInitialBoard());
  const [turn, setTurn] = useState<'w' | 'b'>('w');
  const [rolledPair, setRolledPair] = useState<[number, number] | null>(null);
  const [remainingDice, setRemainingDice] = useState<number[]>([]);
  const [selectedFrom, setSelectedFrom] = useState<number | null>(null);
  const [statusMsg, setStatusMsg] = useState('Roll the dice (or press R) to start your turn.');
  const finishedRef = useRef(false);

  const legalMoves = useMemo(() => {
    if (turn !== 'w' || remainingDice.length === 0) return [];
    return getAllLegalMoves(board, 'w', remainingDice);
  }, [board, turn, remainingDice]);

  const legalFromSet = useMemo(() => new Set(legalMoves.map((m) => m.from)), [legalMoves]);

  const targetsForSelected = useMemo(() => {
    if (selectedFrom === null) return [];
    return legalMoves.filter((m) => m.from === selectedFrom);
  }, [legalMoves, selectedFrom]);

  const finishOnce = (outcome: 'win' | 'loss', reason: string) => {
    if (finishedRef.current) return;
    finishedRef.current = true;
    onFinish({ outcome, reason });
  };

  const handlePlayerRoll = () => {
    if (turn !== 'w' || remainingDice.length > 0 || finishedRef.current) return;
    sound.dice();
    const pair = rollDicePair();
    const expanded = expandDice(pair);
    setRolledPair(pair);
    const possible = getAllLegalMoves(board, 'w', expanded);
    if (possible.length === 0) {
      setStatusMsg(`Rolled ${pair[0]} & ${pair[1]} — no legal moves. Passing to AI...`);
      setRemainingDice([]);
      window.setTimeout(() => {
        if (!finishedRef.current) setTurn('b');
      }, 800);
    } else {
      setRemainingDice(expanded);
      setStatusMsg(`Rolled ${pair[0]} & ${pair[1]}. Select an ivory checker to move.`);
      if (board.barWhite > 0) {
        setSelectedFrom(-1);
      }
    }
  };

  const executePlayerMove = (move: BGMove) => {
    if (finishedRef.current) return;
    sound.move();
    const nextBoard = applyMove(board, 'w', move);
    const dieIdx = remainingDice.indexOf(move.die);
    const nextDice = [...remainingDice];
    if (dieIdx >= 0) nextDice.splice(dieIdx, 1);

    setBoard(nextBoard);
    setSelectedFrom(null);

    if (nextBoard.offWhite >= 15) {
      finishOnce('win', 'You bore off all 15 checkers!');
      return;
    }

    if (nextDice.length === 0) {
      setRemainingDice([]);
      setStatusMsg('Turn complete. AI is rolling...');
      setTurn('b');
      return;
    }

    const stillPossible = getAllLegalMoves(nextBoard, 'w', nextDice);
    if (stillPossible.length === 0) {
      setRemainingDice([]);
      setStatusMsg('No remaining legal moves. Passing to AI...');
      window.setTimeout(() => {
        if (!finishedRef.current) setTurn('b');
      }, 650);
    } else {
      setRemainingDice(nextDice);
      if (nextBoard.barWhite > 0) setSelectedFrom(-1);
    }
  };

  useEffect(() => {
    if (turn !== 'b' || finishedRef.current) return;

    let cancelled = false;
    const pair = rollDicePair();
    const diceLeft = expandDice(pair);
    let currentBoard = board;

    setRolledPair(pair);
    setStatusMsg(`AI rolled ${pair[0]} & ${pair[1]}...`);
    sound.dice();

    const step = () => {
      if (cancelled || finishedRef.current) return;
      if (diceLeft.length === 0) {
        setTurn('w');
        setRolledPair(null);
        setStatusMsg('Your turn — roll the dice (or press R).');
        return;
      }

      const move = chooseBestAiMove(currentBoard, diceLeft);
      if (!move) {
        setStatusMsg('AI has no moves left. Your turn.');
        window.setTimeout(() => {
          if (!cancelled && !finishedRef.current) {
            setTurn('w');
            setRolledPair(null);
          }
        }, 600);
        return;
      }

      currentBoard = applyMove(currentBoard, 'b', move);
      const idx = diceLeft.indexOf(move.die);
      if (idx >= 0) diceLeft.splice(idx, 1);

      sound.move();
      setBoard(currentBoard);

      if (currentBoard.offBlack >= 15) {
        finishOnce('loss', 'AI bore off all 15 checkers first.');
        return;
      }

      window.setTimeout(step, 440);
    };

    const startTimer = window.setTimeout(step, 480);
    return () => {
      cancelled = true;
      window.clearTimeout(startTimer);
    };
  }, [turn]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() === 'r' && turn === 'w' && remainingDice.length === 0) {
        handlePlayerRoll();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [turn, remainingDice, board]);

  const handlePointClick = (ptIdx: number) => {
    if (turn !== 'w' || remainingDice.length === 0) return;

    const matchingTarget = targetsForSelected.find((m) => m.to === ptIdx);
    if (matchingTarget) {
      executePlayerMove(matchingTarget);
      return;
    }

    if (legalFromSet.has(ptIdx)) {
      sound.click();
      setSelectedFrom(selectedFrom === ptIdx ? null : ptIdx);
    } else {
      setSelectedFrom(null);
    }
  };

  const bearOffMove = targetsForSelected.find((m) => m.to === -2);

  const renderPoint = (ptIdx: number, isTop: boolean) => {
    const count = board.points[ptIdx];
    const absCount = Math.abs(count);
    const isWhite = count > 0;
    const isSourceable = turn === 'w' && legalFromSet.has(ptIdx);
    const isSelected = selectedFrom === ptIdx;
    const isTarget = targetsForSelected.some((m) => m.to === ptIdx);
    const visibleCheckers = Math.min(5, absCount);

    return (
      <button
        key={ptIdx}
        type="button"
        onClick={() => handlePointClick(ptIdx)}
        aria-label={`Point ${ptIdx + 1}, ${absCount} ${count > 0 ? 'Ivory' : count < 0 ? 'Charcoal' : 'empty'}`}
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
                  ? '2px solid #16794B'
                  : isWhite
                  ? '1.5px solid #A8A29E'
                  : '1.5px solid #09090B',
              boxShadow: '0 1px 3px rgba(17,17,17,0.16)',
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
          <span className={`status-dot ${turn === 'w' ? 'turn-player' : 'turn-ai'}`} />
          <span>{statusMsg}</span>
        </div>
        <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
          <span className="elo-pill mono">You Off · {board.offWhite}/15</span>
          <span className="elo-pill mono">AI Off · {board.offBlack}/15</span>
        </div>
      </div>

      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 12,
          flexWrap: 'wrap',
          marginBottom: 16,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <button
            type="button"
            className="btn btn-primary"
            disabled={turn !== 'w' || remainingDice.length > 0}
            onClick={handlePlayerRoll}
          >
            Roll Dice (R)
          </button>

          {bearOffMove && (
            <button
              type="button"
              className="btn btn-success"
              onClick={() => executePlayerMove(bearOffMove)}
            >
              Bear Off Checker
            </button>
          )}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          {rolledPair ? (
            <>
              <span style={{ fontSize: '0.82rem', color: 'var(--ink-3)' }}>Dice</span>
              {remainingDice.length > 0 ? (
                remainingDice.map((d, idx) => (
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
                  [{rolledPair[0]}, {rolledPair[1]}]
                </span>
              )}
            </>
          ) : (
            <span style={{ fontSize: '0.82rem', color: 'var(--ink-3)' }}>
              Move Ivory checkers 24 → 1 (home is bottom-right)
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
            <div style={{ fontSize: '0.62rem', color: 'var(--ink-3)', marginBottom: 4, fontWeight: 600 }}>AI</div>
            <div
              className="mono"
              style={{
                width: 30,
                height: 30,
                borderRadius: '50%',
                display: 'grid',
                placeItems: 'center',
                background: board.barBlack > 0 ? '#1E1E22' : 'transparent',
                color: board.barBlack > 0 ? '#FFFFFF' : 'var(--ink-3)',
                border: '1px solid #C8C0B2',
                fontWeight: 700,
                fontSize: '0.82rem',
              }}
            >
              {board.barBlack}
            </div>
          </div>

          <button
            type="button"
            disabled={board.barWhite === 0 || turn !== 'w'}
            onClick={() => setSelectedFrom(-1)}
            style={{
              textAlign: 'center',
              padding: 4,
              borderRadius: 8,
              border: selectedFrom === -1 ? '1.5px solid #16794B' : '1px solid transparent',
            }}
          >
            <div style={{ fontSize: '0.62rem', color: 'var(--ink-3)', marginBottom: 4, fontWeight: 600 }}>YOU</div>
            <div
              className="mono"
              style={{
                width: 30,
                height: 30,
                borderRadius: '50%',
                display: 'grid',
                placeItems: 'center',
                background: board.barWhite > 0 ? '#FFFFFF' : 'transparent',
                color: board.barWhite > 0 ? '#111111' : 'var(--ink-3)',
                border: '1px solid #C8C0B2',
                fontWeight: 700,
                fontSize: '0.82rem',
              }}
            >
              {board.barWhite}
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
  subtitle: 'Classic 24-Point Table',
  category: 'Board',
  icon: '🎲',
  accent: '#9A5B25',
  estimatedTime: '3–6 min',
  description: 'Roll dice, hit blots, control points, and bear off all 15 checkers first.',
  Component: BackgammonGame,
});
