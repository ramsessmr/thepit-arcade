import React, { useEffect, useMemo, useRef, useState } from 'react';
import { defineGameModule, type GameComponentProps } from '../../core/types';
import { usePvpState } from '../../core/pvp';
import { sound } from '../../core/sound';

// 0 = empty, 1 = Seat 0 (Emerald), 2 = Seat 1 (Chalk)
type Disc = 0 | 1 | 2;
type Grid = Disc[][];

interface OthelloPvpState extends Record<string, unknown> {
  grid: Grid;
  turnSeat: 0 | 1;
  note: string;
}

const DIRS = [
  [-1, -1], [-1, 0], [-1, 1],
  [0, -1],           [0, 1],
  [1, -1],  [1, 0],  [1, 1],
];

function createInitialGrid(): Grid {
  const g: Grid = Array.from({ length: 8 }, () => Array<Disc>(8).fill(0));
  g[3][3] = 2;
  g[3][4] = 1;
  g[4][3] = 1;
  g[4][4] = 2;
  return g;
}

function getFlips(grid: Grid, r: number, c: number, disc: 1 | 2): Array<[number, number]> {
  if (grid[r][c] !== 0) return [];
  const opp: Disc = disc === 1 ? 2 : 1;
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
    if (line.length > 0 && nr >= 0 && nr < 8 && nc >= 0 && nc < 8 && grid[nr][nc] === disc) {
      allFlips.push(...line);
    }
  }
  return allFlips;
}

function getValidMoves(grid: Grid, disc: 1 | 2): Map<string, Array<[number, number]>> {
  const map = new Map<string, Array<[number, number]>>();
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const flips = getFlips(grid, r, c, disc);
      if (flips.length > 0) map.set(`${r}-${c}`, flips);
    }
  }
  return map;
}

function applyOthelloMove(grid: Grid, r: number, c: number, disc: 1 | 2): Grid {
  const flips = getFlips(grid, r, c, disc);
  const next = grid.map((row) => [...row]);
  next[r][c] = disc;
  for (const [fr, fc] of flips) next[fr][fc] = disc;
  return next;
}

function countDiscs(grid: Grid): { s0: number; s1: number } {
  let s0 = 0;
  let s1 = 0;
  for (const row of grid) {
    for (const d of row) {
      if (d === 1) s0++;
      else if (d === 2) s1++;
    }
  }
  return { s0, s1 };
}

const OthelloGame: React.FC<GameComponentProps> = ({ onFinish, pvp }) => {
  const myDisc: 1 | 2 = pvp.mySeat === 0 ? 1 : 2;
  const { state, ready, remoteFinish, commitState } = usePvpState<OthelloPvpState>(pvp, () => ({
    grid: createInitialGrid(),
    turnSeat: 0,
    note: 'Emerald moves first — flank opponent discs to flip them.',
  }));

  const finishedRef = useRef(false);

  const finishOnce = (outcome: 'win' | 'loss' | 'draw', reason: string) => {
    if (finishedRef.current) return;
    finishedRef.current = true;
    window.setTimeout(() => onFinish({ outcome, reason }), 400);
  };

  useEffect(() => {
    if (!remoteFinish || finishedRef.current) return;
    if (remoteFinish.winnerId === null) finishOnce('draw', remoteFinish.reason);
    else if (remoteFinish.winnerId === pvp.myId) finishOnce('win', remoteFinish.reason);
    else finishOnce('loss', remoteFinish.reason);
  }, [remoteFinish, pvp.myId]);

  const isMyTurn = ready && state?.turnSeat === pvp.mySeat && !finishedRef.current;

  const myMoves = useMemo(
    () => (state && isMyTurn ? getValidMoves(state.grid, myDisc) : new Map()),
    [state, isMyTurn, myDisc]
  );

  // Optional Pit Bot turn (Seat 1 = Disc 2)
  useEffect(() => {
    if (!pvp.isBot || !ready || !state || state.turnSeat !== 1 || finishedRef.current) return;
    const t = window.setTimeout(() => {
      if (finishedRef.current) return;
      const moves = getValidMoves(state.grid, 2);
      if (moves.size === 0) {
        void commitState({ ...state, turnSeat: 0, note: 'Pit Bot passed — your turn!' });
        return;
      }
      let bestKey = '';
      let bestScore = -999;
      for (const [key, flips] of moves.entries()) {
        const [r, c] = key.split('-').map(Number);
        const corner = (r === 0 || r === 7) && (c === 0 || c === 7) ? 50 : 0;
        const sc = corner + flips.length;
        if (sc > bestScore) {
          bestScore = sc;
          bestKey = key;
        }
      }
      const [br, bc] = bestKey.split('-').map(Number);
      sound.move();
      const nextGrid = applyOthelloMove(state.grid, br, bc, 2);
      if (getValidMoves(nextGrid, 1).size > 0) {
        void commitState({ grid: nextGrid, turnSeat: 0, note: 'Your turn (Emerald).' });
      } else if (getValidMoves(nextGrid, 2).size > 0) {
        void commitState({ grid: nextGrid, turnSeat: 1, note: 'No legal moves for you — Pit Bot goes again!' });
      } else {
        const { s0, s1 } = countDiscs(nextGrid);
        const winnerSeat: 0 | 1 | 'draw' = s0 > s1 ? 0 : s1 > s0 ? 1 : 'draw';
        const reason =
          winnerSeat === 'draw'
            ? `Exact tie at ${s0}–${s1}!`
            : `${winnerSeat === 0 ? pvp.myName : 'Pit Bot'} controlled the board ${Math.max(s0, s1)}–${Math.min(s0, s1)}!`;
        void commitState({ grid: nextGrid, turnSeat: 0, note: reason }, { winnerSeat, reason });
      }
    }, 520);
    return () => window.clearTimeout(t);
  }, [pvp.isBot, ready, state]);

  const handleCellClick = (r: number, c: number) => {
    if (!state || !isMyTurn) return;
    if (!myMoves.has(`${r}-${c}`)) return;
    sound.move();

    const nextGrid = applyOthelloMove(state.grid, r, c, myDisc);
    const otherSeat: 0 | 1 = pvp.mySeat === 0 ? 1 : 0;
    const otherDisc: 1 | 2 = otherSeat === 0 ? 1 : 2;

    if (getValidMoves(nextGrid, otherDisc).size > 0) {
      void commitState({
        grid: nextGrid,
        turnSeat: otherSeat,
        note: `${otherSeat === 0 ? 'Emerald' : 'Chalk'} to move.`,
      });
      return;
    }

    if (getValidMoves(nextGrid, myDisc).size > 0) {
      void commitState({
        grid: nextGrid,
        turnSeat: pvp.mySeat,
        note: `${pvp.opponentName} has no legal moves — ${pvp.myName} goes again!`,
      });
      return;
    }

    const { s0, s1 } = countDiscs(nextGrid);
    const winnerSeat: 0 | 1 | 'draw' = s0 > s1 ? 0 : s1 > s0 ? 1 : 'draw';
    const reason =
      winnerSeat === 'draw'
        ? `Exact tie at ${s0}–${s1}!`
        : `${winnerSeat === pvp.mySeat ? pvp.myName : pvp.opponentName} controlled the board ${Math.max(s0, s1)}–${Math.min(s0, s1)}!`;
    void commitState({ grid: nextGrid, turnSeat: otherSeat, note: reason }, { winnerSeat, reason });
    finishOnce(winnerSeat === 'draw' ? 'draw' : winnerSeat === pvp.mySeat ? 'win' : 'loss', reason);
  };

  const [turnSecLeft, setTurnSecLeft] = useState(15);

  // 15-second per-turn timer (at 0s: auto-play a legal move to end turn)
  useEffect(() => {
    setTurnSecLeft(15);
    if (!isMyTurn || !state || myMoves.size === 0) return;
    const id = window.setInterval(() => {
      setTurnSecLeft((prev) => {
        if (prev <= 1) {
          const keys = Array.from(myMoves.keys());
          const pick = keys[Math.floor(Math.random() * keys.length)];
          if (pick) {
            const [r, c] = pick.split('-').map(Number);
            handleCellClick(r, c);
          }
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [isMyTurn, state?.turnSeat, myMoves.size]);

  if (!ready || !state) {
    return (
      <div className="game-surface" style={{ textAlign: 'center', padding: 48, color: 'var(--ink-2)' }}>
        Syncing live 1v1 Othello board with {pvp.opponentName}...
      </div>
    );
  }

  const counts = countDiscs(state.grid);
  const myCount = pvp.mySeat === 0 ? counts.s0 : counts.s1;
  const oppCount = pvp.mySeat === 0 ? counts.s1 : counts.s0;

  return (
    <div className="game-surface">
      <div className="game-status-bar">
        <div className="status-pill" style={{ gap: 10 }}>
          <span className={`status-dot ${isMyTurn ? 'turn-player' : 'turn-ai'}`} />
          <span>
            {isMyTurn
              ? `Your turn (${pvp.mySeat === 0 ? 'Emerald' : 'Chalk'})`
              : `Waiting for ${pvp.opponentName}...`}
          </span>
          {isMyTurn && (
            <span className="mono" style={{ fontWeight: 800, color: turnSecLeft <= 5 ? 'var(--danger)' : 'var(--accent)' }}>
              ⏱ {turnSecLeft}s
            </span>
          )}
        </div>
        <div style={{ display: 'flex', gap: 10 }}>
          <span className="elo-pill mono" style={{ color: pvp.mySeat === 0 ? '#34D399' : '#F4F4F6' }}>
            You · {myCount}
          </span>
          <span className="elo-pill mono">
            {pvp.opponentName} · {oppCount}
          </span>
        </div>
      </div>

      <div
        style={{
          width: '100%',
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
        {state.grid.map((row, r) =>
          row.map((cell, c) => {
            const flips = myMoves.get(`${r}-${c}`);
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
                  minWidth: 0,
                  minHeight: 0,
                  padding: 0,
                  border: 'none',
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
                      aspectRatio: '1 / 1',
                      borderRadius: '50%',
                      background: cell === 1 ? '#10B981' : '#F4F4F6',
                      border: cell === 1 ? '2px solid #059669' : '2px solid #CBD5E1',
                      boxShadow: 'inset 0 -2px 4px rgba(0,0,0,0.25), 0 2px 5px rgba(0,0,0,0.35)',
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
  subtitle: '8×8 Live 1v1 Territory',
  category: 'Strategy',
  icon: '◉',
  accent: '#10B981',
  estimatedTime: '2–4 min',
  description: 'Real-time 1v1 Othello — outflank your opponent’s discs and dominate the corners.',
  Component: OthelloGame,
});
