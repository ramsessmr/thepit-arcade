import React, { useEffect, useRef, useState } from 'react';
import { defineGameModule, type GameComponentProps } from '../../core/types';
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

function pickAiCell(grid: MineCell[][]): [number, number] | null {
  const hidden: MineCell[] = [];
  const inferredMines = new Set<string>();
  const inferredSafe: Array<[number, number]> = [];

  for (let r = 0; r < SIZE; r++) {
    for (let c = 0; c < SIZE; c++) {
      const cell = grid[r][c];
      if (!cell.revealed) hidden.push(cell);
    }
  }
  if (hidden.length === 0) return null;

  for (let r = 0; r < SIZE; r++) {
    for (let c = 0; c < SIZE; c++) {
      const cell = grid[r][c];
      if (!cell.revealed || cell.adjacent === 0) continue;
      const neighbors: MineCell[] = [];
      for (let dr = -1; dr <= 1; dr++) {
        for (let dc = -1; dc <= 1; dc++) {
          const nr = r + dr;
          const nc = c + dc;
          if (nr >= 0 && nr < SIZE && nc >= 0 && nc < SIZE && !grid[nr][nc].revealed) {
            neighbors.push(grid[nr][nc]);
          }
        }
      }
      if (neighbors.length === cell.adjacent) {
        for (const n of neighbors) inferredMines.add(`${n.r}-${n.c}`);
      }
    }
  }

  for (let r = 0; r < SIZE; r++) {
    for (let c = 0; c < SIZE; c++) {
      const cell = grid[r][c];
      if (!cell.revealed || cell.adjacent === 0) continue;
      const neighbors: MineCell[] = [];
      let knownMineNeighbors = 0;
      for (let dr = -1; dr <= 1; dr++) {
        for (let dc = -1; dc <= 1; dc++) {
          const nr = r + dr;
          const nc = c + dc;
          if (nr >= 0 && nr < SIZE && nc >= 0 && nc < SIZE && !grid[nr][nc].revealed) {
            if (inferredMines.has(`${nr}-${nc}`)) knownMineNeighbors++;
            else neighbors.push(grid[nr][nc]);
          }
        }
      }
      if (knownMineNeighbors === cell.adjacent && neighbors.length > 0) {
        for (const n of neighbors) inferredSafe.push([n.r, n.c]);
      }
    }
  }

  if (inferredSafe.length > 0) {
    return inferredSafe[Math.floor(Math.random() * inferredSafe.length)];
  }

  const candidates = hidden.filter((h) => !inferredMines.has(`${h.r}-${h.c}`));
  const pool = candidates.length > 0 ? candidates : hidden;
  const pick = pool[Math.floor(Math.random() * pool.length)];
  return [pick.r, pick.c];
}

const NUMBER_COLORS: Record<number, string> = {
  1: '#60A5FA',
  2: '#34D399',
  3: '#F87171',
  4: '#C084FC',
  5: '#FBBF24',
  6: '#2DD4BF',
};

const MinesweeperGame: React.FC<GameComponentProps> = ({ onFinish }) => {
  const [round, setRound] = useState(1);
  const [playerWins, setPlayerWins] = useState(0);
  const [aiWins, setAiWins] = useState(0);
  const [turnNumber, setTurnNumber] = useState(1);

  const [playerGrid, setPlayerGrid] = useState<MineCell[][]>(() => generateBoardLayout());
  const [aiGrid, setAiGrid] = useState<MineCell[][]>(() => cloneGrid(playerGrid));

  const [roundActive, setRoundActive] = useState(true);
  const [waitingForAi, setWaitingForAi] = useState(false);
  const [roundBanner, setRoundBanner] = useState(
    'Round 1 (Best of 3) · Synced Move #1: pick 1 tile.'
  );
  const [flagMode, setFlagMode] = useState(false);

  const finishedRef = useRef(false);
  const aiTimeoutRef = useRef<number | null>(null);

  // Sync identical initial board on mount
  useEffect(() => {
    const fresh = generateBoardLayout();
    setPlayerGrid(cloneGrid(fresh));
    setAiGrid(cloneGrid(fresh));
    return () => {
      if (aiTimeoutRef.current !== null) window.clearTimeout(aiTimeoutRef.current);
    };
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() === 'f') setFlagMode((m) => !m);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const settleRound = (outcome: 'player' | 'ai' | 'draw', reason: string) => {
    if (finishedRef.current) return;
    setRoundActive(false);
    setWaitingForAi(false);
    setRoundBanner(reason);

    if (outcome === 'draw') {
      sound.draw();
      return;
    }

    const nextP = playerWins + (outcome === 'player' ? 1 : 0);
    const nextA = aiWins + (outcome === 'ai' ? 1 : 0);
    setPlayerWins(nextP);
    setAiWins(nextA);

    if (outcome === 'player') sound.win();
    else sound.lose();

    if (nextP >= 2) {
      finishedRef.current = true;
      window.setTimeout(() => {
        onFinish({
          outcome: 'win',
          reason: `Won Minesweeper 1v1 (${nextP}–${nextA})!`,
          details: reason,
        });
      }, 950);
    } else if (nextA >= 2) {
      finishedRef.current = true;
      window.setTimeout(() => {
        onFinish({
          outcome: 'loss',
          reason: `Opponent won Minesweeper 1v1 (${nextA}–${nextP}).`,
          details: reason,
        });
      }, 950);
    }
  };

  const startNextRound = () => {
    if (aiTimeoutRef.current !== null) window.clearTimeout(aiTimeoutRef.current);
    sound.click();
    const fresh = generateBoardLayout();
    const nextR = round + 1;
    setPlayerGrid(cloneGrid(fresh));
    setAiGrid(cloneGrid(fresh));
    setRound(nextR);
    setTurnNumber(1);
    setRoundActive(true);
    setWaitingForAi(false);
    setRoundBanner(`Round ${nextR} (Best of 3) · Synced Move #1: pick 1 tile.`);
  };

  const toggleFlag = (r: number, c: number) => {
    if (!roundActive || playerGrid[r][c].revealed) return;
    sound.click();
    setPlayerGrid((prev) =>
      prev.map((row, ri) =>
        row.map((cell, ci) =>
          ri === r && ci === c ? { ...cell, flagged: !cell.flagged } : cell
        )
      )
    );
  };

  const handlePlayerReveal = (r: number, c: number) => {
    // Strictly lock player from revealing a 2nd tile while waiting for opponent to match this turn
    if (!roundActive || waitingForAi || finishedRef.current) return;

    if (flagMode) {
      toggleFlag(r, c);
      return;
    }

    let pWorking = playerGrid;
    let aWorking = aiGrid;

    // On move #1 of a round, ensure the shared board doesn't instantly kill on click 1
    if (turnNumber === 1 && pWorking[r][c].hasMine) {
      let fresh = generateBoardLayout();
      while (fresh[r][c].hasMine) fresh = generateBoardLayout();
      pWorking = cloneGrid(fresh);
      aWorking = cloneGrid(fresh);
      setAiGrid(aWorking);
    }

    const target = pWorking[r][c];
    if (target.revealed || target.flagged) return;

    const playerHitMine = target.hasMine;
    let nextPlayerGrid: MineCell[][];

    if (playerHitMine) {
      sound.error();
      nextPlayerGrid = revealAllMines(pWorking);
    } else {
      sound.move();
      nextPlayerGrid = floodReveal(pWorking, r, c);
    }

    const playerCleared = !playerHitMine && countRevealedSafe(nextPlayerGrid) >= SAFE_TOTAL;

    setPlayerGrid(nextPlayerGrid);
    setWaitingForAi(true);
    setRoundBanner(
      playerHitMine
        ? `💥 You hit a mine on Move #${turnNumber}! Waiting to see if your opponent hits one too...`
        : playerCleared
        ? `✨ You cleared the board on Move #${turnNumber}! Waiting for opponent's move...`
        : `Move #${turnNumber} locked — waiting for opponent to match...`
    );

    // Opponent makes its synchronized move for the EXACT same turnNumber
    const delayMs = playerHitMine ? 850 : 520;
    aiTimeoutRef.current = window.setTimeout(() => {
      if (finishedRef.current) return;

      const pick = pickAiCell(aWorking);
      let aiHitMine = false;
      let nextAiGrid = aWorking;

      if (pick) {
        const [ar, ac] = pick;
        const aiTarget = aWorking[ar][ac];
        if (aiTarget.hasMine) {
          aiHitMine = true;
          sound.error();
          nextAiGrid = revealAllMines(aWorking);
        } else {
          sound.move();
          nextAiGrid = floodReveal(aWorking, ar, ac);
        }
      }

      const aiCleared = !aiHitMine && countRevealedSafe(nextAiGrid) >= SAFE_TOTAL;
      setAiGrid(nextAiGrid);

      // Simultaneous Turn Resolution!
      if (playerHitMine && aiHitMine) {
        settleRound(
          'draw',
          `🤝 Round ${round} Draw! Both hit a mine on Move #${turnNumber}.`
        );
        return;
      }

      if (playerHitMine && !aiHitMine) {
        settleRound(
          'ai',
          `💥 You hit a mine on Move #${turnNumber} while opponent survived. Opponent takes the round.`
        );
        return;
      }

      if (!playerHitMine && aiHitMine) {
        settleRound(
          'player',
          `🎯 Opponent hit a mine on Move #${turnNumber} while you stayed safe! You win the round.`
        );
        return;
      }

      if (playerCleared && aiCleared) {
        settleRound(
          'draw',
          `🤝 Round ${round} Draw! Both cleared the board on Move #${turnNumber}.`
        );
        return;
      }

      if (playerCleared) {
        settleRound('player', '🏆 You cleared all 30 safe tiles first!');
        return;
      }

      if (aiCleared) {
        settleRound('ai', 'Opponent cleared all 30 safe tiles first.');
        return;
      }

      // Both survived -> unlock board for next synchronized move
      const nextTurn = turnNumber + 1;
      setTurnNumber(nextTurn);
      setWaitingForAi(false);
      setRoundBanner(`Round ${round} · Move #${nextTurn} — your turn to pick 1 tile.`);
    }, delayMs);
  };

  const playerSafe = countRevealedSafe(playerGrid);
  const aiSafe = countRevealedSafe(aiGrid);
  const flagsUsed = playerGrid.flat().filter((c) => c.flagged).length;

  return (
    <div className="game-surface">
      <div className="game-status-bar">
        <div className="status-pill">
          <span
            className={`status-dot ${
              roundActive && !waitingForAi ? 'turn-player' : 'turn-ai'
            }`}
          />
          <span>{roundBanner}</span>
        </div>
        <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
          <span className="elo-pill mono">Move #{turnNumber}</span>
          <span className="elo-pill mono">
            Best of 3 · You {playerWins} – {aiWins} AI
          </span>
          <span className="elo-pill mono">Mines · {MINES - flagsUsed}</span>
          <button
            type="button"
            className={`btn btn-sm ${flagMode ? 'btn-primary' : 'btn-secondary'}`}
            onClick={() => setFlagMode((m) => !m)}
          >
            Flag (F): {flagMode ? 'ON' : 'OFF'}
          </button>
        </div>
      </div>

      {/* Side-by-Side Same-Board Synchronized 1v1 Arena */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))',
          gap: 24,
          alignItems: 'start',
        }}
      >
        {/* Player Board */}
        <div>
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              marginBottom: 10,
              fontSize: '0.86rem',
              fontWeight: 600,
            }}
          >
            <span>
              Your Board{' '}
              {waitingForAi && roundActive && (
                <span style={{ color: 'var(--warning)', fontSize: '0.78rem', marginLeft: 6 }}>
                  (Locked — waiting for opponent)
                </span>
              )}
            </span>
            <span className="mono" style={{ color: 'var(--success)' }}>
              {playerSafe}/{SAFE_TOTAL} safe
            </span>
          </div>
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: `repeat(${SIZE}, minmax(0, 1fr))`,
              gridTemplateRows: `repeat(${SIZE}, minmax(0, 1fr))`,
              gap: 6,
              opacity: waitingForAi && roundActive ? 0.72 : 1,
              transition: 'opacity 0.18s ease',
            }}
          >
            {playerGrid.map((row, r) =>
              row.map((cell, c) => (
                <button
                  key={`${r}-${c}`}
                  type="button"
                  disabled={!roundActive || (waitingForAi && !flagMode)}
                  onClick={() => handlePlayerReveal(r, c)}
                  onContextMenu={(e) => {
                    e.preventDefault();
                    toggleFlag(r, c);
                  }}
                  aria-label={`Your Row ${r + 1} Col ${c + 1}`}
                  className="mono"
                  style={{
                    aspectRatio: '1 / 1',
                    borderRadius: 9,
                    fontSize: '1.1rem',
                    fontWeight: 700,
                    display: 'grid',
                    placeItems: 'center',
                    cursor: waitingForAi && roundActive ? 'wait' : 'pointer',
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
                    : cell.flagged
                    ? '🚩'
                    : ''}
                </button>
              ))
            )}
          </div>
        </div>

        {/* Opponent Synchronized Mirror Board */}
        <div>
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              marginBottom: 10,
              fontSize: '0.86rem',
              fontWeight: 600,
            }}
          >
            <span style={{ color: 'var(--ink-2)' }}>
              Opponent (Same Board){' '}
              {waitingForAi && roundActive && (
                <span style={{ color: 'var(--accent)', fontSize: '0.78rem', marginLeft: 6 }}>
                  (Moving...)
                </span>
              )}
            </span>
            <span className="mono" style={{ color: 'var(--warning)' }}>
              {aiSafe}/{SAFE_TOTAL} safe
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
            {aiGrid.map((row, r) =>
              row.map((cell, c) => (
                <div
                  key={`ai-${r}-${c}`}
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

      {!roundActive && playerWins < 2 && aiWins < 2 && (
        <div style={{ marginTop: 20, textAlign: 'center' }}>
          <button type="button" className="btn btn-primary" onClick={startNextRound}>
            Start Round {round + 1} →
          </button>
        </div>
      )}
    </div>
  );
};

export const minesweeperModule = defineGameModule({
  id: 'minesweeper',
  title: 'Minesweeper 1v1',
  subtitle: 'Turn-Synced · Same Board · Bo3',
  category: 'Mini',
  icon: '💣',
  accent: '#C6F135',
  estimatedTime: '1–3 min',
  description: 'Same 6×6 minefield, turn-synced (1 move each). If both hit a bomb on the same turn, it is a Draw.',
  Component: MinesweeperGame,
});
