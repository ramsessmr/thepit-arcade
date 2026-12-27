import React, { useEffect, useMemo, useRef, useState } from 'react';
import { defineGameModule, type GameComponentProps } from '../../core/types';
import { sound } from '../../core/sound';

// 0 = empty, 1 = Player (Dark/Black or Chalk), 2 = AI
type Disc = 0 | 1 | 2;
type Grid = Disc[][];

const DIRS = [
  [-1, -1], [-1, 0], [-1, 1],
  [0, -1],           [0, 1],
  [1, -1],  [1, 0],  [1, 1],
];

const POS_WEIGHTS = [
  [100, -25, 10, 5, 5, 10, -25, 100],
  [-25, -45, -2, -2, -2, -2, -45, -25],
  [10, -2, 5, 2, 2, 5, -2, 10],
  [5, -2, 2, 1, 1, 2, -2, 5],
  [5, -2, 2, 1, 1, 2, -2, 5],
  [10, -2, 5, 2, 2, 5, -2, 10],
  [-25, -45, -2, -2, -2, -2, -45, -25],
  [100, -25, 10, 5, 5, 10, -25, 100],
];

function createInitialGrid(): Grid {
  const g: Grid = Array.from({ length: 8 }, () => Array<Disc>(8).fill(0));
  g[3][3] = 2;
  g[3][4] = 1;
  g[4][3] = 1;
  g[4][4] = 2;
  return g;
}

function getFlips(grid: Grid, r: number, c: number, player: 1 | 2): Array<[number, number]> {
  if (grid[r][c] !== 0) return [];
  const opp: Disc = player === 1 ? 2 : 1;
  const allFlips: Array<[number, number]> = [];

  for (const [dr, dc] of DIRS) {
    const line: Array<[number, number]> = [];
    let nr = r + dr;
    let nc = c + dc;
    while (nr >= 0 && nr < 8 && nc >= 0 && nc < 8 && grid[nr][nc] === opp) {
      line.push([nr, nc]);
      nr += dr;
      nc += dc;
    }
    if (line.length > 0 && nr >= 0 && nr < 8 && nc >= 0 && nc < 8 && grid[nr][nc] === player) {
      allFlips.push(...line);
    }
  }
  return allFlips;
}

function getValidMoves(grid: Grid, player: 1 | 2): Map<string, Array<[number, number]>> {
  const map = new Map<string, Array<[number, number]>>();
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const flips = getFlips(grid, r, c, player);
      if (flips.length > 0) map.set(`${r}-${c}`, flips);
    }
  }
  return map;
}

function applyOthelloMove(grid: Grid, r: number, c: number, player: 1 | 2): Grid {
  const flips = getFlips(grid, r, c, player);
  const next = grid.map((row) => [...row]);
  next[r][c] = player;
  for (const [fr, fc] of flips) next[fr][fc] = player;
  return next;
}

function countDiscs(grid: Grid): { p: number; a: number } {
  let p = 0;
  let a = 0;
  for (const row of grid) {
    for (const d of row) {
      if (d === 1) p++;
      else if (d === 2) a++;
    }
  }
  return { p, a };
}

function pickBestAiMove(grid: Grid): [number, number] | null {
  const moves = getValidMoves(grid, 2);
  if (moves.size === 0) return null;

  let bestScore = -Infinity;
  let bestCoord: [number, number] = [0, 0];

  for (const [key, flips] of moves.entries()) {
    const [r, c] = key.split('-').map(Number);
    const next = applyOthelloMove(grid, r, c, 2);
    const playerMobility = getValidMoves(next, 1).size;
    const score = POS_WEIGHTS[r][c] + flips.length * 2.5 - playerMobility * 4;
    if (score > bestScore) {
      bestScore = score;
      bestCoord = [r, c];
    }
  }
  return bestCoord;
}

const OthelloGame: React.FC<GameComponentProps> = ({ onFinish }) => {
  const [grid, setGrid] = useState<Grid>(() => createInitialGrid());
  const [turn, setTurn] = useState<1 | 2>(1);
  const [statusNote, setStatusNote] = useState('Your turn (Emerald) — flank AI discs to flip them.');
  const finishedRef = useRef(false);

  const playerMoves = useMemo(
    () => (turn === 1 ? getValidMoves(grid, 1) : new Map()),
    [grid, turn]
  );

  const finishMatch = (finalGrid: Grid) => {
    if (finishedRef.current) return;
    finishedRef.current = true;
    const { p, a } = countDiscs(finalGrid);
    window.setTimeout(() => {
      if (p > a) {
        onFinish({ outcome: 'win', reason: `You controlled the board ${p}–${a}!` });
      } else if (a > p) {
        onFinish({ outcome: 'loss', reason: `AI controlled the board ${a}–${p}.` });
      } else {
        onFinish({ outcome: 'draw', reason: `Exact tie at ${p}–${a}!` });
      }
    }, 550);
  };

  const advanceTurn = (nextGrid: Grid, nextCandidate: 1 | 2) => {
    const candMoves = getValidMoves(nextGrid, nextCandidate);
    if (candMoves.size > 0) {
      setTurn(nextCandidate);
      setStatusNote(nextCandidate === 1 ? 'Your turn (Emerald).' : 'AI is thinking (Chalk)...');
      return;
    }
    const other: 1 | 2 = nextCandidate === 1 ? 2 : 1;
    const otherMoves = getValidMoves(nextGrid, other);
    if (otherMoves.size > 0) {
      setTurn(other);
      setStatusNote(
        nextCandidate === 1
          ? 'No legal moves for you — passing to AI...'
          : 'AI has no legal moves — your turn again!'
      );
      return;
    }
    finishMatch(nextGrid);
  };

  const handleCellClick = (r: number, c: number) => {
    if (turn !== 1 || finishedRef.current) return;
    if (!playerMoves.has(`${r}-${c}`)) return;
    sound.move();
    const next = applyOthelloMove(grid, r, c, 1);
    setGrid(next);
    advanceTurn(next, 2);
  };

  useEffect(() => {
    if (turn !== 2 || finishedRef.current) return;
    const timer = window.setTimeout(() => {
      if (finishedRef.current) return;
      const move = pickBestAiMove(grid);
      if (!move) {
        advanceTurn(grid, 1);
        return;
      }
      sound.move();
      const next = applyOthelloMove(grid, move[0], move[1], 2);
      setGrid(next);
      advanceTurn(next, 1);
    }, 420);
    return () => window.clearTimeout(timer);
  }, [turn, grid]);

  const counts = countDiscs(grid);

  return (
    <div className="game-surface">
      <div className="game-status-bar">
        <div className="status-pill">
          <span className={`status-dot ${turn === 1 ? 'turn-player' : 'turn-ai'}`} />
          <span>{statusNote}</span>
        </div>
        <div style={{ display: 'flex', gap: 10 }}>
          <span className="elo-pill mono" style={{ color: '#34D399' }}>You · {counts.p}</span>
          <span className="elo-pill mono">AI · {counts.a}</span>
        </div>
      </div>

      <div
        style={{
          maxWidth: 480,
          margin: '0 auto',
          display: 'grid',
          gridTemplateColumns: 'repeat(8, minmax(0, 1fr))',
          gridTemplateRows: 'repeat(8, minmax(0, 1fr))',
          gap: 3,
          padding: 8,
          background: '#12221B',
          border: '1px solid #243C30',
          borderRadius: 14,
          aspectRatio: '1 / 1',
        }}
      >
        {grid.map((row, r) =>
          row.map((cell, c) => {
            const flips = playerMoves.get(`${r}-${c}`);
            const isValid = Boolean(flips);

            return (
              <button
                key={`${r}-${c}`}
                type="button"
                onClick={() => handleCellClick(r, c)}
                aria-label={`Row ${r + 1} Column ${c + 1}`}
                style={{
                  width: '100%',
                  height: '100%',
                  aspectRatio: '1 / 1',
                  borderRadius: 6,
                  background: isValid ? '#1E3A2D' : '#182D24',
                  display: 'grid',
                  placeItems: 'center',
                  cursor: isValid ? 'pointer' : 'default',
                  transition: 'background 0.14s ease',
                }}
              >
                {cell !== 0 ? (
                  <div
                    style={{
                      width: '76%',
                      height: '76%',
                      borderRadius: '50%',
                      background: cell === 1 ? '#10B981' : '#F4F4F6',
                      border: cell === 1 ? '2px solid #059669' : '2px solid #CBD5E1',
                      transition: 'transform 0.16s ease, background 0.16s ease',
                    }}
                  />
                ) : isValid ? (
                  <span
                    className="mono"
                    style={{
                      fontSize: '0.72rem',
                      fontWeight: 700,
                      color: '#6EE7B7',
                      opacity: 0.85,
                    }}
                  >
                    +{flips?.length}
                  </span>
                ) : null}
              </button>
            );
          })
        )}
      </div>
    </div>
  );
};

export const othelloModule = defineGameModule({
  id: 'othello',
  title: 'Othello (Reversi)',
  subtitle: '8×8 Territory Flip · 1v1',
  category: 'Strategy',
  icon: '◉',
  accent: '#10B981',
  estimatedTime: '2–4 min',
  description: 'Outflank opponent discs to flip them to your color and dominate the corners.',
  Component: OthelloGame,
});
