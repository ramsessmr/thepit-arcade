import React, { useEffect, useRef, useState } from 'react';
import { defineGameModule, type GameComponentProps } from '../../core/types';
import { usePvpState } from '../../core/pvp';
import { sound } from '../../core/sound';

const SIZE = 8;
const MINES = 14;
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
  minesGenerated: boolean;
  firstClicks: [[number, number] | null, [number, number] | null];
  grids: [MineCell[][], MineCell[][]];
  pendingHit: [boolean | null, boolean | null];
  roundActive: boolean;
  banner: string;
}

function createBlankBoard(): MineCell[][] {
  return Array.from({ length: SIZE }, (_, r) =>
    Array.from({ length: SIZE }, (_, c) => ({
      r,
      c,
      hasMine: false,
      revealed: false,
      flagged: false,
      adjacent: 0,
    }))
  );
}

/**
 * Generates an 8x8 minefield (14 mines) AFTER the first click, guaranteeing:
 * - Full 3x3 safe zone around BOTH players' first clicks (standard Minesweeper rule)
 * - Guaranteed adjacent === 0 on click #1 so flood-fill always opens a clean starting area!
 */
function generateSafeBoardAfterClicks(
  click0: [number, number],
  click1: [number, number]
): MineCell[][] {
  const grid = createBlankBoard();
  const forbidden = new Set<string>();

  for (const [cr, cc] of [click0, click1]) {
    for (let dr = -1; dr <= 1; dr++) {
      for (let dc = -1; dc <= 1; dc++) {
        const nr = cr + dr;
        const nc = cc + dc;
        if (nr >= 0 && nr < SIZE && nc >= 0 && nc < SIZE) {
          forbidden.add(`${nr}-${nc}`);
        }
      }
    }
  }

  let placed = 0;
  let guard = 0;
  while (placed < MINES && guard < 500) {
    guard++;
    const r = Math.floor(Math.random() * SIZE);
    const c = Math.floor(Math.random() * SIZE);
    if (grid[r][c].hasMine || forbidden.has(`${r}-${c}`)) continue;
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
  1: '#60B4FF',
  2: '#52D669',
  3: '#FF5C70',
  4: '#A78BFA',
  5: '#FBBF24',
  6: '#2DD4BF',
  7: '#F472B6',
  8: '#F4F4F6',
};

function formatLed3(n: number): string {
  const clamped = Math.max(0, Math.min(999, Math.floor(n)));
  return String(clamped).padStart(3, '0');
}

const MinesweeperGame: React.FC<GameComponentProps> = ({ onFinish, pvp }) => {
  const { state, ready, remoteFinish, commitState } = usePvpState<MinesweeperPvpState>(pvp, () => ({
    round: 1,
    scores: [0, 0],
    turnNumber: 1,
    minesGenerated: false,
    firstClicks: [null, null],
    grids: [createBlankBoard(), createBlankBoard()],
    pendingHit: [null, null],
    roundActive: true,
    banner: 'Round 1 (8×8 · 14 Mines) · Move #1 is 100% safe — pick your opening tile!',
  }));

  const [flagMode, setFlagMode] = useState(false);
  const [localFlags, setLocalFlags] = useState<Set<string>>(() => new Set());
  const [moveSecondsLeft, setMoveSecondsLeft] = useState(30);
  const finishedRef = useRef(false);
  const timeoutHandledRef = useRef<string>('');

  // Reset 30-second countdown on every new move or new round
  useEffect(() => {
    setMoveSecondsLeft(30);
  }, [state?.round, state?.turnNumber]);

  // 30s per-move countdown (pauses while waiting for opponent)
  useEffect(() => {
    if (!ready || !state || !state.roundActive || finishedRef.current) return;
    const myMoved = !state.minesGenerated
      ? state.firstClicks[pvp.mySeat] !== null
      : state.pendingHit[pvp.mySeat] !== null;
    if (myMoved) return;

    const id = window.setInterval(() => {
      setMoveSecondsLeft((prev) => {
        if (prev <= 1) {
          const key = `${state.round}-${state.turnNumber}`;
          if (timeoutHandledRef.current !== key) {
            timeoutHandledRef.current = key;
            const oppSeatIdx: 0 | 1 = pvp.mySeat === 0 ? 1 : 0;
            const nextScores: [number, number] = [...state.scores] as [number, number];
            nextScores[oppSeatIdx] += 1;
            const banner = `⏰ ${pvp.myName} ran out of time (30s) on Move #${state.turnNumber}! ${pvp.opponentName} wins Round ${state.round}.`;
            const roundFinishedState: MinesweeperPvpState = {
              ...state,
              scores: nextScores,
              pendingHit: [null, null],
              roundActive: false,
              banner,
            };
            sound.error();
            if (nextScores[oppSeatIdx] >= 2) {
              const reason = `${pvp.myName} timed out (30s) — ${pvp.opponentName} wins Minesweeper (${nextScores[oppSeatIdx]}–${nextScores[pvp.mySeat]}).`;
              void commitState(roundFinishedState, { winnerSeat: oppSeatIdx, reason });
              if (!finishedRef.current) {
                finishedRef.current = true;
                window.setTimeout(() => onFinish({ outcome: 'loss', reason }), 550);
              }
            } else {
              void commitState(roundFinishedState);
            }
          }
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [ready, state, pvp.mySeat, pvp.myName, pvp.opponentName, commitState, onFinish]);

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

  const roundRef = useRef(1);
  useEffect(() => {
    if (state && state.round !== roundRef.current) {
      roundRef.current = state.round;
      setLocalFlags(new Set());
    }
  }, [state?.round]);

  // Auto-start next round after 2.6s when a round finishes (no manual click required!)
  useEffect(() => {
    if (!ready || !state || state.roundActive || finishedRef.current) return;
    if (state.scores[0] >= 2 || state.scores[1] >= 2) return;
    if (pvp.mySeat !== 0) return;
    const t = window.setTimeout(() => {
      if (finishedRef.current) return;
      const nextR = state.round + 1;
      sound.click();
      setLocalFlags(new Set());
      void commitState({
        round: nextR,
        scores: state.scores,
        turnNumber: 1,
        minesGenerated: false,
        firstClicks: [null, null],
        grids: [createBlankBoard(), createBlankBoard()],
        pendingHit: [null, null],
        roundActive: true,
        banner: `Round ${nextR} (8×8 · 14 Mines) · Move #1 is 100% safe — pick your opening tile!`,
      });
    }, 2400);
    return () => window.clearTimeout(t);
  }, [ready, state?.roundActive, state?.round, state?.scores[0], state?.scores[1], pvp.mySeat]);

  // Optional Pit Bot Move #1 (Safe First-Click Generation) + Subsequent Synchronized Moves
  useEffect(() => {
    if (!pvp.isBot || !ready || !state || !state.roundActive || finishedRef.current) return;

    // Move #1: Seat 0 picked firstClick -> Bot picks a random opening cell and generates safe board for both!
    if (!state.minesGenerated && state.firstClicks[0] && !state.firstClicks[1]) {
      const t = window.setTimeout(() => {
        if (finishedRef.current) return;
        const c0 = state.firstClicks[0]!;
        const c1: [number, number] = [
          1 + Math.floor(Math.random() * (SIZE - 2)),
          1 + Math.floor(Math.random() * (SIZE - 2)),
        ];
        const fresh = generateSafeBoardAfterClicks(c0, c1);
        const g0 = floodReveal(cloneGrid(fresh), c0[0], c0[1]);
        const g1 = floodReveal(cloneGrid(fresh), c1[0], c1[1]);
        sound.move();
        void commitState({
          ...state,
          minesGenerated: true,
          firstClicks: [c0, c1],
          grids: [g0, g1],
          pendingHit: [null, null],
          turnNumber: 2,
          banner: `Round ${state.round} · Opening cascade complete! Move #2 — pick 1 tile.`,
        });
      }, 420);
      return () => window.clearTimeout(t);
    }

    // Moves #2+: Seat 0 locked in -> Bot responds on same turn
    if (
      state.minesGenerated &&
      state.pendingHit[0] !== null &&
      state.pendingHit[1] === null
    ) {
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
          banner = `🤝 Round ${state.round} Draw! Both cleared all ${SAFE_TOTAL} safe tiles.`;
        } else if (s0Cleared) {
          roundOutcome = 0;
          nextScores[0] += 1;
          banner = `🏆 You cleared all ${SAFE_TOTAL} safe tiles!`;
        } else if (s1Cleared) {
          roundOutcome = 1;
          nextScores[1] += 1;
          banner = `Pit Bot cleared all ${SAFE_TOTAL} safe tiles.`;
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
      }, 520);
      return () => window.clearTimeout(t);
    }
  }, [pvp.isBot, ready, state]);

  if (!ready || !state) {
    return (
      <div className="game-surface" style={{ textAlign: 'center', padding: 48, color: 'var(--ink-2)' }}>
        Syncing live 1v1 Minesweeper 8×8 board with {pvp.opponentName}...
      </div>
    );
  }

  const mySeat = pvp.mySeat;
  const oppSeat: 0 | 1 = mySeat === 0 ? 1 : 0;
  const myGrid = state.grids[mySeat];
  const oppGrid = state.grids[oppSeat];
  const iAlreadyMoved = !state.minesGenerated
    ? state.firstClicks[mySeat] !== null
    : state.pendingHit[mySeat] !== null;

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

    // MOVE #1: Board is generated AFTER first click so nobody can ever hit a bomb on click #1!
    if (!state.minesGenerated) {
      sound.move();
      const nextFirstClicks: [[number, number] | null, [number, number] | null] = [
        mySeat === 0 ? [r, c] : state.firstClicks[0],
        mySeat === 1 ? [r, c] : state.firstClicks[1],
      ];

      if (nextFirstClicks[0] && nextFirstClicks[1]) {
        const fresh = generateSafeBoardAfterClicks(nextFirstClicks[0], nextFirstClicks[1]);
        const g0 = floodReveal(cloneGrid(fresh), nextFirstClicks[0][0], nextFirstClicks[0][1]);
        const g1 = floodReveal(cloneGrid(fresh), nextFirstClicks[1][0], nextFirstClicks[1][1]);
        void commitState({
          ...state,
          minesGenerated: true,
          firstClicks: nextFirstClicks,
          grids: [g0, g1],
          pendingHit: [null, null],
          turnNumber: 2,
          banner: `Round ${state.round} · Safe opening complete! Move #2 — both players pick 1 tile.`,
        });
      } else {
        void commitState({
          ...state,
          firstClicks: nextFirstClicks,
          banner: `Safe opening locked — waiting for ${pvp.opponentName}'s first click...`,
        });
      }
      return;
    }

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

    if (nextPending[oppSeat] === null) {
      void commitState({
        ...state,
        grids: nextGrids,
        pendingHit: nextPending,
        banner: hitMine
          ? `💥 ${pvp.myName} hit a mine on Move #${state.turnNumber} — waiting for ${pvp.opponentName}'s move...`
          : `Move #${state.turnNumber}: locked in — waiting for ${pvp.opponentName}...`,
      });
      return;
    }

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
      banner = `🎯 Seat 2 survived Move #${state.turnNumber} while Seat 1 hit a mine!`;
    } else if (!s0Hit && s1Hit) {
      roundOutcome = 0;
      nextScores[0] += 1;
      banner = `🎯 Seat 1 survived Move #${state.turnNumber} while Seat 2 hit a mine!`;
    } else if (s0Cleared && s1Cleared) {
      roundOutcome = 'draw';
      banner = `🤝 Round ${state.round} Draw! Both cleared all ${SAFE_TOTAL} safe tiles.`;
    } else if (s0Cleared) {
      roundOutcome = 0;
      nextScores[0] += 1;
      banner = `🏆 All ${SAFE_TOTAL} safe tiles cleared!`;
    } else if (s1Cleared) {
      roundOutcome = 1;
      nextScores[1] += 1;
      banner = `🏆 All ${SAFE_TOTAL} safe tiles cleared!`;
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

  const mySafe = countRevealedSafe(myGrid);
  const oppSafe = countRevealedSafe(oppGrid);
  const myWins = state.scores[mySeat];
  const oppWins = state.scores[oppSeat];
  const myHitBomb = myGrid.some((row) => row.some((c) => c.revealed && c.hasMine));
  const faceIcon = !state.roundActive
    ? myHitBomb
      ? '😵'
      : '😎'
    : iAlreadyMoved
    ? '⏳'
    : '🙂';

  return (
    <div className="game-surface ms-arena">
      <div className="game-status-bar">
        <div className="status-pill">
          <span className={`status-dot ${state.roundActive && !iAlreadyMoved ? 'turn-player' : 'turn-ai'}`} />
          <span>{state.banner}</span>
        </div>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
          <span className="elo-pill mono">Move #{state.turnNumber}</span>
          <span className="elo-pill mono">
            Bo3 · You {myWins} – {oppWins} {pvp.opponentName}
          </span>
        </div>
      </div>

      <div className="ms-boards-layout">
        {/* YOUR CLASSIC DARK BEVEL MINESWEEPER BOARD */}
        <div className="ms-board-col">
          <div className="ms-bevel-shell">
            {/* Classic Recessed Header: Mines LED · Smiley · Timer LED */}
            <div className="ms-bevel-header">
              <div className="ms-led-box mono" title="Remaining Mines">
                {formatLed3(MINES - localFlags.size)}
              </div>

              <div
                className="ms-face-btn"
                title={iAlreadyMoved && state.roundActive ? `Waiting for ${pvp.opponentName}...` : 'Minesweeper 1v1'}
              >
                {faceIcon}
              </div>

              <div
                className="ms-led-box mono"
                title="Move Timer (30s per move)"
                style={
                  moveSecondsLeft <= 7 && state.roundActive && !iAlreadyMoved
                    ? { color: '#FF5C5C', textShadow: '0 0 12px rgba(255, 60, 60, 0.95)' }
                    : undefined
                }
              >
                {formatLed3(moveSecondsLeft)}
              </div>
            </div>

            {/* Zero-Gap 8x8 Classic Beveled Grid */}
            <div
              className="ms-bevel-grid-frame"
              style={{ opacity: iAlreadyMoved && state.roundActive ? 0.8 : 1 }}
            >
              <div
                className="ms-grid"
                style={{
                  gridTemplateColumns: `repeat(${SIZE}, minmax(0, 1fr))`,
                  gridTemplateRows: `repeat(${SIZE}, minmax(0, 1fr))`,
                }}
              >
                {myGrid.map((row, r) =>
                  row.map((cell, c) => {
                    const isFlagged = localFlags.has(`${r}-${c}`);
                    const isPendingOpening =
                      !state.minesGenerated &&
                      state.firstClicks[mySeat]?.[0] === r &&
                      state.firstClicks[mySeat]?.[1] === c;
                    const cls = [
                      'ms-cell',
                      'mono',
                      cell.revealed
                        ? cell.hasMine
                          ? 'is-mine'
                          : 'is-open'
                        : 'is-closed',
                      isPendingOpening ? 'is-pending' : '',
                    ]
                      .filter(Boolean)
                      .join(' ');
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
                        className={cls}
                        style={{
                          cursor: iAlreadyMoved && state.roundActive ? 'wait' : 'pointer',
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
                          : isPendingOpening
                          ? '✓'
                          : ''}
                      </button>
                    );
                  })
                )}
              </div>
            </div>
          </div>

          {/* Classic Bottom Bar under Your Board */}
          <div className="ms-toolbar">
            <button
              type="button"
              className={`ms-tool-btn ${flagMode ? 'is-active' : ''}`}
              onClick={() => setFlagMode((m) => !m)}
            >
              🚩 Flag Mode (F): {flagMode ? 'ON' : 'OFF'}
            </button>
            <span className="ms-safe-readout mono">
              {mySafe}/{SAFE_TOTAL} safe
            </span>
          </div>
        </div>

        {/* OPPONENT CLASSIC MIRROR BOARD */}
        <div className="ms-board-col ms-opp-col">
          <div className="ms-bevel-shell ms-bevel-shell-opp">
            <div className="ms-bevel-header ms-bevel-header-opp">
              <span className="ms-opp-title">{pvp.opponentName}</span>
              <div className="ms-led-box ms-led-box-sm mono">
                {formatLed3(SAFE_TOTAL - oppSafe)}
              </div>
            </div>

            <div className="ms-bevel-grid-frame">
              <div
                className="ms-grid"
                style={{
                  gridTemplateColumns: `repeat(${SIZE}, minmax(0, 1fr))`,
                  gridTemplateRows: `repeat(${SIZE}, minmax(0, 1fr))`,
                }}
              >
                {oppGrid.map((row, r) =>
                  row.map((cell, c) => (
                    <div
                      key={`opp-${r}-${c}`}
                      className={`ms-cell ms-cell-opp mono ${
                        cell.revealed
                          ? cell.hasMine
                            ? 'is-mine'
                            : 'is-open'
                          : 'is-closed'
                      }`}
                    >
                      {cell.revealed ? (cell.hasMine ? '💥' : '') : ''}
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
          <div className="ms-toolbar">
            <span className="ms-opp-sub">Same 8×8 Board</span>
            <span className="ms-safe-readout mono" style={{ color: 'var(--warning)' }}>
              {oppSafe}/{SAFE_TOTAL} safe
            </span>
          </div>
        </div>
      </div>

      {!state.roundActive && myWins < 2 && oppWins < 2 && (
        <div style={{ marginTop: 14, textAlign: 'center', fontSize: '0.84rem', color: 'var(--accent)', fontWeight: 700 }}>
          Starting Round {state.round + 1} automatically...
        </div>
      )}
    </div>
  );
};

export const minesweeperModule = defineGameModule({
  id: 'minesweeper',
  title: 'Minesweeper 1v1',
  subtitle: '8×8 Safe-First · Synced · Bo3',
  category: 'Mini',
  icon: '💣',
  accent: '#C6F135',
  estimatedTime: '1–3 min',
  description: '8×8 minefield (14 mines) generated AFTER your first click so click #1 is always safe. Simultaneous bomb = Draw.',
  Component: MinesweeperGame,
});
