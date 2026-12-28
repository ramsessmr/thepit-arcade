import React, { useEffect, useRef, useState } from 'react';
import { defineGameModule, type GameComponentProps } from '../../core/types';
import { usePvpState } from '../../core/pvp';
import { sound } from '../../core/sound';

const SIZE = 6;
const MINES = 6;
const SAFE_TOTAL = SIZE * SIZE - MINES;

interface MineCell {
  r: number;
  c: number;
  hasMine: boolean;
  revealed: boolean;
  flagged: boolean;
  adjacent: number;
}

interface MinesweeperPvpState extends Record<string, unknown> {
  round: number;
  scores: [number, number];
  turnNumber: number;
  grids: [MineCell[][], MineCell[][]];
  pendingHit: [boolean | null, boolean | null]; // null = hasn't moved this turn, true = hit mine, false = safe
  roundActive: boolean;
  banner: string;
}

function generateBoardLayout(): MineCell[][] {
  const grid: MineCell[][] = Array.from({ length: SIZE }, (_, r) =>
    Array.from({ length: SIZE }, (_, c) => ({
      r,
      c,
      hasMine: false,
      revealed: false,
      flagged: false,
      adjacent: 0,
    }))
  );

  let placed = 0;
  while (placed < MINES) {
    const r = Math.floor(Math.random() * SIZE);
    const c = Math.floor(Math.random() * SIZE);
    if ((r === 2 && c === 2) || grid[r][c].hasMine) continue;
    grid[r][c].hasMine = true;
    placed++;
  }

  for (let r = 0; r < SIZE; r++) {
    for (let c = 0; c < SIZE; c++) {
      let count = 0;
      for (let dr = -1; dr <= 1; dr++) {
        for (let dc = -1; dc <= 1; dc++) {
          const nr = r + dr;
          const nc = c + dc;
          if (nr >= 0 && nr < SIZE && nc >= 0 && nc < SIZE && grid[nr][nc].hasMine) {
            count++;
          }
        }
      }
      grid[r][c].adjacent = count;
    }
  }
  return grid;
}

function cloneGrid(g: MineCell[][]): MineCell[][] {
  return g.map((row) => row.map((cell) => ({ ...cell })));
}

function floodReveal(grid: MineCell[][], startR: number, startC: number): MineCell[][] {
  const next = cloneGrid(grid);
  const queue: Array<[number, number]> = [[startR, startC]];
  while (queue.length > 0) {
    const [r, c] = queue.shift()!;
    const cell = next[r][c];
    if (cell.revealed || cell.flagged) continue;
    cell.revealed = true;
    if (cell.adjacent === 0 && !cell.hasMine) {
      for (let dr = -1; dr <= 1; dr++) {
        for (let dc = -1; dc <= 1; dc++) {
          const nr = r + dr;
          const nc = c + dc;
          if (nr >= 0 && nr < SIZE && nc >= 0 && nc < SIZE && !next[nr][nc].revealed) {
            queue.push([nr, nc]);
          }
        }
      }
    }
  }
  return next;
}

function revealAllMines(grid: MineCell[][]): MineCell[][] {
  return grid.map((row) =>
    row.map((cell) => (cell.hasMine ? { ...cell, revealed: true } : cell))
  );
}

function countRevealedSafe(grid: MineCell[][]): number {
  let c = 0;
  for (const row of grid) {
    for (const cell of row) {
      if (cell.revealed && !cell.hasMine) c++;
    }
  }
  return c;
}

const NUMBER_COLORS: Record<number, string> = {
  1: '#60A5FA',
  2: '#34D399',
  3: '#F87171',
  4: '#C084FC',
  5: '#FBBF24',
  6: '#2DD4BF',
};

const MinesweeperGame: React.FC<GameComponentProps> = ({ onFinish, pvp }) => {
  const { state, ready, remoteFinish, commitState } = usePvpState<MinesweeperPvpState>(pvp, () => {
    const fresh = generateBoardLayout();
    return {
      round: 1,
      scores: [0, 0],
      turnNumber: 1,
      grids: [cloneGrid(fresh), cloneGrid(fresh)],
      pendingHit: [null, null],
      roundActive: true,
      banner: 'Round 1 (Best of 3) · Synced Move #1: both players pick 1 tile.',
    };
  });

  const [flagMode, setFlagMode] = useState(false);
  const [localFlags, setLocalFlags] = useState<Set<string>>(() => new Set());
  const finishedRef = useRef(false);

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

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() === 'f') setFlagMode((m) => !m);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // Reset local flags when a new round starts
  const roundRef = useRef(1);
  useEffect(() => {
    if (state && state.round !== roundRef.current) {
      roundRef.current = state.round;
      setLocalFlags(new Set());
    }
  }, [state?.round]);

  // Optional Pit Bot synchronized move (Seat 1 responds as soon as Seat 0 locks in a move)
  useEffect(() => {
    if (
      !pvp.isBot ||
      !ready ||
      !state ||
      !state.roundActive ||
      state.pendingHit[0] === null ||
      state.pendingHit[1] !== null ||
      finishedRef.current
    ) {
      return;
    }
    const t = window.setTimeout(() => {
      if (finishedRef.current) return;
      const botGrid = state.grids[1];
      const hidden: Array<[number, number]> = [];
      for (let r = 0; r < SIZE; r++) {
        for (let c = 0; c < SIZE; c++) {
          if (!botGrid[r][c].revealed) hidden.push([r, c]);
        }
      }
      if (hidden.length === 0) return;
      const [br, bc] = hidden[Math.floor(Math.random() * hidden.length)];
      const botHit = botGrid[br][bc].hasMine;
      const nextBotGrid = botHit ? revealAllMines(botGrid) : floodReveal(botGrid, br, bc);
      const nextGrids: [MineCell[][], MineCell[][]] = [state.grids[0], nextBotGrid];

      const s0Hit = Boolean(state.pendingHit[0]);
      const s1Hit = botHit;
      const s0Cleared = !s0Hit && countRevealedSafe(nextGrids[0]) >= SAFE_TOTAL;
      const s1Cleared = !s1Hit && countRevealedSafe(nextGrids[1]) >= SAFE_TOTAL;
      const nextScores: [number, number] = [...state.scores] as [number, number];

      let roundOutcome: 'continue' | 'draw' | 0 | 1 = 'continue';
      let banner = '';
      if (s0Hit && s1Hit) {
        roundOutcome = 'draw';
        banner = `🤝 Round ${state.round} Draw! Both hit a mine on Move #${state.turnNumber}.`;
      } else if (s0Hit && !s1Hit) {
        roundOutcome = 1;
        nextScores[1] += 1;
        banner = `💥 You hit a mine while Pit Bot survived Move #${state.turnNumber}.`;
      } else if (!s0Hit && s1Hit) {
        roundOutcome = 0;
        nextScores[0] += 1;
        banner = `🎯 Pit Bot hit a mine on Move #${state.turnNumber}! You win the round.`;
      } else if (s0Cleared && s1Cleared) {
        roundOutcome = 'draw';
        banner = `🤝 Round ${state.round} Draw! Both cleared all safe tiles.`;
      } else if (s0Cleared) {
        roundOutcome = 0;
        nextScores[0] += 1;
        banner = `🏆 You cleared all 30 safe tiles!`;
      } else if (s1Cleared) {
        roundOutcome = 1;
        nextScores[1] += 1;
        banner = `Pit Bot cleared all 30 safe tiles.`;
      }

      if (roundOutcome === 'continue') {
        const nextTurn = state.turnNumber + 1;
        void commitState({
          ...state,
          grids: nextGrids,
          pendingHit: [null, null],
          turnNumber: nextTurn,
          banner: `Round ${state.round} · Move #${nextTurn} — pick 1 tile.`,
        });
        return;
      }

      const roundFinishedState: MinesweeperPvpState = {
        ...state,
        grids: nextGrids,
        scores: nextScores,
        pendingHit: [null, null],
        roundActive: false,
        banner,
      };
      if (nextScores[0] >= 2 || nextScores[1] >= 2) {
        const winnerSeat: 0 | 1 = nextScores[0] >= 2 ? 0 : 1;
        void commitState(roundFinishedState, {
          winnerSeat,
          reason: `Minesweeper 1v1 finished (${nextScores[winnerSeat]}–${nextScores[1 - winnerSeat]}).`,
        });
      } else {
        void commitState(roundFinishedState);
      }
    }, 560);
    return () => window.clearTimeout(t);
  }, [pvp.isBot, ready, state]);

  if (!ready || !state) {
    return (
      <div className="game-surface" style={{ textAlign: 'center', padding: 48, color: 'var(--ink-2)' }}>
        Syncing live 1v1 Minesweeper board with {pvp.opponentName}...
      </div>
    );
  }

  const mySeat = pvp.mySeat;
  const oppSeat: 0 | 1 = mySeat === 0 ? 1 : 0;
  const myGrid = state.grids[mySeat];
  const oppGrid = state.grids[oppSeat];
  const iAlreadyMoved = state.pendingHit[mySeat] !== null;

  const toggleFlag = (r: number, c: number) => {
    if (!state.roundActive || myGrid[r][c].revealed) return;
    sound.click();
    const key = `${r}-${c}`;
    setLocalFlags((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const handleReveal = (r: number, c: number) => {
    if (!state.roundActive || iAlreadyMoved || finishedRef.current) return;
    if (flagMode) {
      toggleFlag(r, c);
      return;
    }
    const key = `${r}-${c}`;
    if (myGrid[r][c].revealed || localFlags.has(key)) return;

    const hitMine = myGrid[r][c].hasMine;
    const nextMyGrid = hitMine ? revealAllMines(myGrid) : floodReveal(myGrid, r, c);
    if (hitMine) sound.error();
    else sound.move();

    const nextGrids: [MineCell[][], MineCell[][]] = [
      mySeat === 0 ? nextMyGrid : state.grids[0],
      mySeat === 1 ? nextMyGrid : state.grids[1],
    ];
    const nextPending: [boolean | null, boolean | null] = [
      mySeat === 0 ? hitMine : state.pendingHit[0],
      mySeat === 1 ? hitMine : state.pendingHit[1],
    ];

    // If opponent hasn't moved yet on this turn, lock my board and wait for them!
    if (nextPending[oppSeat] === null) {
      void commitState({
        ...state,
        grids: nextGrids,
        pendingHit: nextPending,
        banner: hitMine
          ? `💥 ${pvp.myName} hit a mine on Move #${state.turnNumber} — waiting for ${pvp.opponentName}'s move...`
          : `Move #${state.turnNumber}: 1 player locked in — waiting for the other player...`,
      });
      return;
    }

    // BOTH players have submitted their move for this exact turnNumber! Resolve simultaneously:
    const s0Hit = Boolean(nextPending[0]);
    const s1Hit = Boolean(nextPending[1]);
    const s0Cleared = !s0Hit && countRevealedSafe(nextGrids[0]) >= SAFE_TOTAL;
    const s1Cleared = !s1Hit && countRevealedSafe(nextGrids[1]) >= SAFE_TOTAL;

    const nextScores: [number, number] = [...state.scores] as [number, number];
    let roundOutcome: 'continue' | 'draw' | 0 | 1 = 'continue';
    let banner = '';

    if (s0Hit && s1Hit) {
      roundOutcome = 'draw';
      banner = `🤝 Round ${state.round} Draw! Both hit a mine on Move #${state.turnNumber}.`;
    } else if (s0Hit && !s1Hit) {
      roundOutcome = 1;
      nextScores[1] += 1;
      banner = `🎯 Seat 1 survived Move #${state.turnNumber} while Seat 0 hit a mine!`;
    } else if (!s0Hit && s1Hit) {
      roundOutcome = 0;
      nextScores[0] += 1;
      banner = `🎯 Seat 0 survived Move #${state.turnNumber} while Seat 1 hit a mine!`;
    } else if (s0Cleared && s1Cleared) {
      roundOutcome = 'draw';
      banner = `🤝 Round ${state.round} Draw! Both cleared all 30 safe tiles on Move #${state.turnNumber}.`;
    } else if (s0Cleared) {
      roundOutcome = 0;
      nextScores[0] += 1;
      banner = `🏆 All 30 safe tiles cleared on Move #${state.turnNumber}!`;
    } else if (s1Cleared) {
      roundOutcome = 1;
      nextScores[1] += 1;
      banner = `🏆 All 30 safe tiles cleared on Move #${state.turnNumber}!`;
    }

    if (roundOutcome === 'continue') {
      const nextTurn = state.turnNumber + 1;
      void commitState({
        ...state,
        grids: nextGrids,
        pendingHit: [null, null],
        turnNumber: nextTurn,
        banner: `Round ${state.round} · Move #${nextTurn} — both players pick 1 tile.`,
      });
      return;
    }

    const roundFinishedState: MinesweeperPvpState = {
      ...state,
      grids: nextGrids,
      scores: nextScores,
      pendingHit: [null, null],
      roundActive: false,
      banner,
    };

    if (nextScores[0] >= 2 || nextScores[1] >= 2) {
      const winnerSeat: 0 | 1 = nextScores[0] >= 2 ? 0 : 1;
      const reason = `Minesweeper 1v1 finished (${nextScores[winnerSeat]}–${nextScores[1 - winnerSeat]}).`;
      void commitState(roundFinishedState, { winnerSeat, reason });
      finishOnce(winnerSeat === mySeat ? 'win' : 'loss', reason);
      return;
    }

    void commitState(roundFinishedState);
  };

  const startNextRound = () => {
    sound.click();
    const fresh = generateBoardLayout();
    const nextR = state.round + 1;
    setLocalFlags(new Set());
    void commitState({
      round: nextR,
      scores: state.scores,
      turnNumber: 1,
      grids: [cloneGrid(fresh), cloneGrid(fresh)],
      pendingHit: [null, null],
      roundActive: true,
      banner: `Round ${nextR} (Best of 3) · Synced Move #1: both players pick 1 tile.`,
    });
  };

  const mySafe = countRevealedSafe(myGrid);
  const oppSafe = countRevealedSafe(oppGrid);
  const myWins = state.scores[mySeat];
  const oppWins = state.scores[oppSeat];

  return (
    <div className="game-surface">
      <div className="game-status-bar">
        <div className="status-pill">
          <span className={`status-dot ${state.roundActive && !iAlreadyMoved ? 'turn-player' : 'turn-ai'}`} />
          <span>{state.banner}</span>
        </div>
        <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
          <span className="elo-pill mono">Move #{state.turnNumber}</span>
          <span className="elo-pill mono">
            Bo3 · You {myWins} – {oppWins} {pvp.opponentName}
          </span>
          <span className="elo-pill mono">Mines · {MINES - localFlags.size}</span>
          <button
            type="button"
            className={`btn btn-sm ${flagMode ? 'btn-primary' : 'btn-secondary'}`}
            onClick={() => setFlagMode((m) => !m)}
          >
            Flag (F): {flagMode ? 'ON' : 'OFF'}
          </button>
        </div>
      </div>

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))',
          gap: 24,
          alignItems: 'start',
        }}
      >
        {/* Your Board */}
        <div>
          <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 10, fontSize: '0.86rem', fontWeight: 600 }}>
            <span>
              Your Board{' '}
              {iAlreadyMoved && state.roundActive && (
                <span style={{ color: 'var(--warning)', fontSize: '0.78rem', marginLeft: 6 }}>
                  (Locked — waiting for {pvp.opponentName})
                </span>
              )}
            </span>
            <span className="mono" style={{ color: 'var(--success)' }}>
              {mySafe}/{SAFE_TOTAL} safe
            </span>
          </div>
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: `repeat(${SIZE}, minmax(0, 1fr))`,
              gridTemplateRows: `repeat(${SIZE}, minmax(0, 1fr))`,
              gap: 6,
              opacity: iAlreadyMoved && state.roundActive ? 0.72 : 1,
            }}
          >
            {myGrid.map((row, r) =>
              row.map((cell, c) => {
                const isFlagged = localFlags.has(`${r}-${c}`);
                return (
                  <button
                    key={`${r}-${c}`}
                    type="button"
                    disabled={!state.roundActive || (iAlreadyMoved && !flagMode)}
                    onClick={() => handleReveal(r, c)}
                    onContextMenu={(e) => {
                      e.preventDefault();
                      toggleFlag(r, c);
                    }}
                    className="mono"
                    style={{
                      aspectRatio: '1 / 1',
                      borderRadius: 9,
                      fontSize: '1.1rem',
                      fontWeight: 700,
                      display: 'grid',
                      placeItems: 'center',
                      cursor: iAlreadyMoved && state.roundActive ? 'wait' : 'pointer',
                      background: cell.revealed
                        ? cell.hasMine
                          ? 'rgba(248, 113, 113, 0.22)'
                          : '#121216'
                        : '#22222A',
                      border: cell.revealed
                        ? cell.hasMine
                          ? '1.5px solid #F87171'
                          : '1px solid #24242C'
                        : '1px solid #353542',
                      color:
                        cell.revealed && cell.adjacent > 0
                          ? NUMBER_COLORS[cell.adjacent] || '#F4F4F6'
                          : '#F4F4F6',
                    }}
                  >
                    {cell.revealed
                      ? cell.hasMine
                        ? '💣'
                        : cell.adjacent > 0
                        ? cell.adjacent
                        : ''
                      : isFlagged
                      ? '🚩'
                      : ''}
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* Opponent Live Mirror Board */}
        <div>
          <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 10, fontSize: '0.86rem', fontWeight: 600 }}>
            <span style={{ color: 'var(--ink-2)' }}>
              {pvp.opponentName} (Same Board)
            </span>
            <span className="mono" style={{ color: 'var(--warning)' }}>
              {oppSafe}/{SAFE_TOTAL} safe
            </span>
          </div>
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: `repeat(${SIZE}, minmax(0, 1fr))`,
              gridTemplateRows: `repeat(${SIZE}, minmax(0, 1fr))`,
              gap: 6,
              opacity: 0.92,
            }}
          >
            {oppGrid.map((row, r) =>
              row.map((cell, c) => (
                <div
                  key={`opp-${r}-${c}`}
                  className="mono"
                  style={{
                    aspectRatio: '1 / 1',
                    borderRadius: 9,
                    fontSize: '1.05rem',
                    fontWeight: 700,
                    display: 'grid',
                    placeItems: 'center',
                    background: cell.revealed
                      ? cell.hasMine
                        ? 'rgba(248, 113, 113, 0.25)'
                        : '#15181C'
                      : '#1B1B22',
                    border: cell.revealed
                      ? cell.hasMine
                        ? '1.5px solid #F87171'
                        : '1px solid #262A33'
                      : '1px solid #2A2A34',
                    color: '#A1A1AA',
                  }}
                >
                  {cell.revealed ? (cell.hasMine ? '💥' : '✓') : ''}
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {!state.roundActive && myWins < 2 && oppWins < 2 && (
        <div style={{ marginTop: 20, textAlign: 'center' }}>
          <button type="button" className="btn btn-primary" onClick={startNextRound}>
            Start Round {state.round + 1} →
          </button>
        </div>
      )}
    </div>
  );
};

export const minesweeperModule = defineGameModule({
  id: 'minesweeper',
  title: 'Minesweeper 1v1',
  subtitle: 'Live Synced · Same Board · Bo3',
  category: 'Mini',
  icon: '💣',
  accent: '#C6F135',
  estimatedTime: '1–3 min',
  description: 'Live 1v1 same 6×6 minefield, turn-synced (1 move each). Simultaneous mine hit = Draw.',
  Component: MinesweeperGame,
});
