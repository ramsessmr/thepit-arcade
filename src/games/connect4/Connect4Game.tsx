import React, { useEffect, useRef, useState } from 'react';
import { defineGameModule, type GameComponentProps } from '../../core/types';
import { sound } from '../../core/sound';

const ROWS = 6;
const COLS = 7;
type Cell = 0 | 1 | 2;

function createBoard(): Cell[][] {
  return Array.from({ length: ROWS }, () => Array<Cell>(COLS).fill(0));
}

function getDropRow(board: Cell[][], col: number): number {
  for (let r = ROWS - 1; r >= 0; r--) {
    if (board[r][col] === 0) return r;
  }
  return -1;
}

function findWinningCells(board: Cell[][], player: Cell): Array<[number, number]> | null {
  const dirs: Array<[number, number]> = [
    [0, 1],
    [1, 0],
    [1, 1],
    [1, -1],
  ];
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      if (board[r][c] !== player) continue;
      for (const [dr, dc] of dirs) {
        const line: Array<[number, number]> = [[r, c]];
        for (let k = 1; k < 4; k++) {
          const nr = r + dr * k;
          const nc = c + dc * k;
          if (nr < 0 || nr >= ROWS || nc < 0 || nc >= COLS || board[nr][nc] !== player) break;
          line.push([nr, nc]);
        }
        if (line.length === 4) return line;
      }
    }
  }
  return null;
}

function isBoardFull(board: Cell[][]): boolean {
  return board[0].every((cell) => cell !== 0);
}

function scoreWindow(window: Cell[], player: Cell): number {
  const opp: Cell = player === 2 ? 1 : 2;
  let pCount = 0;
  let oCount = 0;
  let empty = 0;
  for (const c of window) {
    if (c === player) pCount++;
    else if (c === opp) oCount++;
    else empty++;
  }
  if (pCount === 4) return 10000;
  if (pCount === 3 && empty === 1) return 12;
  if (pCount === 2 && empty === 2) return 3;
  if (oCount === 3 && empty === 1) return -16;
  return 0;
}

function evaluate(board: Cell[][]): number {
  let score = 0;
  const centerCol = Math.floor(COLS / 2);
  for (let r = 0; r < ROWS; r++) {
    if (board[r][centerCol] === 2) score += 4;
    if (board[r][centerCol] === 1) score -= 3;
  }
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS - 3; c++) {
      score += scoreWindow([board[r][c], board[r][c + 1], board[r][c + 2], board[r][c + 3]], 2);
    }
  }
  for (let c = 0; c < COLS; c++) {
    for (let r = 0; r < ROWS - 3; r++) {
      score += scoreWindow([board[r][c], board[r + 1][c], board[r + 2][c], board[r + 3][c]], 2);
    }
  }
  for (let r = 0; r < ROWS - 3; r++) {
    for (let c = 0; c < COLS - 3; c++) {
      score += scoreWindow([board[r][c], board[r + 1][c + 1], board[r + 2][c + 2], board[r + 3][c + 3]], 2);
      score += scoreWindow([board[r + 3][c], board[r + 2][c + 1], board[r + 1][c + 2], board[r][c + 3]], 2);
    }
  }
  return score;
}

const COL_ORDER = [3, 2, 4, 1, 5, 0, 6];

function pickBestAiCol(board: Cell[][]): number {
  const validCols = COL_ORDER.filter((c) => board[0][c] === 0);
  if (validCols.length === 0) return -1;

  function minimax(depth: number, alpha: number, beta: number, maximizing: boolean): [number, number] {
    if (findWinningCells(board, 2)) return [-1, 100000 + depth];
    if (findWinningCells(board, 1)) return [-1, -100000 - depth];
    const cols = COL_ORDER.filter((c) => board[0][c] === 0);
    if (cols.length === 0) return [-1, 0];
    if (depth === 0) return [-1, evaluate(board)];

    if (maximizing) {
      let bestScore = -Infinity;
      let bestCol = cols[0];
      for (const c of cols) {
        const r = getDropRow(board, c);
        board[r][c] = 2;
        const [, sc] = minimax(depth - 1, alpha, beta, false);
        board[r][c] = 0;
        if (sc > bestScore) {
          bestScore = sc;
          bestCol = c;
        }
        alpha = Math.max(alpha, bestScore);
        if (alpha >= beta) break;
      }
      return [bestCol, bestScore];
    } else {
      let bestScore = Infinity;
      let bestCol = cols[0];
      for (const c of cols) {
        const r = getDropRow(board, c);
        board[r][c] = 1;
        const [, sc] = minimax(depth - 1, alpha, beta, true);
        board[r][c] = 0;
        if (sc < bestScore) {
          bestScore = sc;
          bestCol = c;
        }
        beta = Math.min(beta, bestScore);
        if (alpha >= beta) break;
      }
      return [bestCol, bestScore];
    }
  }

  const clone = board.map((row) => [...row]);
  const [col] = minimax(5, -Infinity, Infinity, true);
  return col >= 0 ? col : validCols[0];
}

const Connect4Game: React.FC<GameComponentProps> = ({ onFinish }) => {
  const [round, setRound] = useState(1);
  const [playerWins, setPlayerWins] = useState(0);
  const [aiWins, setAiWins] = useState(0);
  const [board, setBoard] = useState<Cell[][]>(() => createBoard());
  const [turn, setTurn] = useState<1 | 2>(1);
  const [hoverCol, setHoverCol] = useState<number>(3);
  const [winLine, setWinLine] = useState<Array<[number, number]>>([]);
  const [roundOverMsg, setRoundOverMsg] = useState<string | null>(null);
  const finishedRef = useRef(false);

  const settleRound = (outcome: 'player' | 'ai' | 'draw', msg: string) => {
    setRoundOverMsg(msg);
    const nextP = playerWins + (outcome === 'player' ? 1 : 0);
    const nextA = aiWins + (outcome === 'ai' ? 1 : 0);
    setPlayerWins(nextP);
    setAiWins(nextA);

    if (outcome === 'player') sound.win();
    else if (outcome === 'ai') sound.lose();
    else sound.draw();

    if (nextP >= 2) {
      finishedRef.current = true;
      window.setTimeout(() => {
        onFinish({ outcome: 'win', reason: `Won Connect 4 series (${nextP}–${nextA})!` });
      }, 800);
    } else if (nextA >= 2) {
      finishedRef.current = true;
      window.setTimeout(() => {
        onFinish({ outcome: 'loss', reason: `AI won Connect 4 series (${nextA}–${nextP}).` });
      }, 800);
    }
  };

  const startNextRound = () => {
    sound.click();
    const nextR = round + 1;
    setRound(nextR);
    setBoard(createBoard());
    setWinLine([]);
    setRoundOverMsg(null);
    // Alternate first mover for fairness
    setTurn(nextR % 2 === 1 ? 1 : 2);
  };

  const dropInCol = (col: number, player: 1 | 2, currentBoard: Cell[][]) => {
    const r = getDropRow(currentBoard, col);
    if (r < 0) return null;
    const next = currentBoard.map((row) => [...row]);
    next[r][col] = player;
    return next;
  };

  const handlePlayerDrop = (col: number) => {
    if (turn !== 1 || roundOverMsg !== null || finishedRef.current) return;
    const next = dropInCol(col, 1, board);
    if (!next) {
      sound.error();
      return;
    }
    sound.move();
    setBoard(next);

    const win = findWinningCells(next, 1);
    if (win) {
      setWinLine(win);
      settleRound('player', `Round ${round} won! Four in a row.`);
      return;
    }
    if (isBoardFull(next)) {
      settleRound('draw', `Round ${round} draw — board full.`);
      return;
    }
    setTurn(2);
  };

  useEffect(() => {
    if (turn !== 2 || roundOverMsg !== null || finishedRef.current) return;
    const timer = window.setTimeout(() => {
      if (finishedRef.current) return;
      const col = pickBestAiCol(board);
      if (col < 0) return;
      const next = dropInCol(col, 2, board);
      if (!next) return;
      sound.move();
      setBoard(next);

      const win = findWinningCells(next, 2);
      if (win) {
        setWinLine(win);
        settleRound('ai', `AI took Round ${round}.`);
        return;
      }
      if (isBoardFull(next)) {
        settleRound('draw', `Round ${round} draw — board full.`);
        return;
      }
      setTurn(1);
    }, 340);
    return () => window.clearTimeout(timer);
  }, [turn, board, roundOverMsg]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (turn !== 1 || roundOverMsg !== null || finishedRef.current) return;
      if (e.key >= '1' && e.key <= '7') {
        handlePlayerDrop(Number(e.key) - 1);
      } else if (e.key === 'ArrowLeft') {
        setHoverCol((c) => Math.max(0, c - 1));
      } else if (e.key === 'ArrowRight') {
        setHoverCol((c) => Math.min(COLS - 1, c + 1));
      } else if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        handlePlayerDrop(hoverCol);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [turn, hoverCol, board, roundOverMsg]);

  const isWinningCell = (r: number, c: number) =>
    winLine.some(([wr, wc]) => wr === r && wc === c);

  return (
    <div className="game-surface">
      <div className="game-status-bar">
        <div className="status-pill">
          <span className={`status-dot ${turn === 1 ? 'turn-player' : 'turn-ai'}`} />
          <span>
            {roundOverMsg
              ? roundOverMsg
              : turn === 1
              ? 'Your turn (Vermilion) — click a column or press 1–7'
              : 'AI is thinking (Gold)...'}
          </span>
        </div>
        <div className="elo-pill mono">
          Best of 3 · You {playerWins} – {aiWins} AI
        </div>
      </div>

      <div style={{ maxWidth: 480, margin: '0 auto' }}>
        <div style={{ display: 'grid', gridTemplateColumns: `repeat(${COLS}, 1fr)`, gap: 8, marginBottom: 10 }}>
          {Array.from({ length: COLS }).map((_, c) => (
            <button
              key={c}
              type="button"
              disabled={turn !== 1 || roundOverMsg !== null || board[0][c] !== 0}
              onMouseEnter={() => setHoverCol(c)}
              onClick={() => handlePlayerDrop(c)}
              className="mono"
              style={{
                padding: '6px 0',
                borderRadius: 8,
                fontSize: '0.8rem',
                fontWeight: 600,
                background: hoverCol === c && turn === 1 && !roundOverMsg ? '#F4F4F6' : 'var(--surface-subtle)',
                color: hoverCol === c && turn === 1 && !roundOverMsg ? '#0B0B0D' : 'var(--ink-2)',
                border: '1px solid var(--border-strong)',
              }}
            >
              {c + 1}
            </button>
          ))}
        </div>

        <div
          style={{
            background: '#1C1C23',
            padding: 14,
            borderRadius: 16,
            border: '1px solid #30303B',
            display: 'grid',
            gridTemplateColumns: `repeat(${COLS}, minmax(0, 1fr))`,
            gridTemplateRows: `repeat(${ROWS}, minmax(0, 1fr))`,
            gap: 9,
          }}
        >
          {board.map((row, r) =>
            row.map((cell, c) => {
              const highlight = isWinningCell(r, c);
              return (
                <button
                  key={`${r}-${c}`}
                  type="button"
                  onMouseEnter={() => setHoverCol(c)}
                  onClick={() => handlePlayerDrop(c)}
                  aria-label={`Row ${r + 1} Column ${c + 1}`}
                  style={{
                    aspectRatio: '1 / 1',
                    borderRadius: '50%',
                    background:
                      cell === 1
                        ? '#E55336'
                        : cell === 2
                        ? '#FACC15'
                        : '#0D0D11',
                    boxShadow: highlight
                      ? '0 0 0 3px #FFFFFF, 0 0 0 5px #34D399'
                      : cell === 0
                      ? 'inset 0 2px 6px rgba(0,0,0,0.65)'
                      : 'inset 0 -2px 4px rgba(0,0,0,0.22)',
                    transition: 'background 0.14s ease',
                  }}
                />
              );
            })
          )}
        </div>

        {roundOverMsg && playerWins < 2 && aiWins < 2 && (
          <div style={{ marginTop: 18, textAlign: 'center' }}>
            <button type="button" className="btn btn-primary" onClick={startNextRound}>
              Start Round {round + 1} →
            </button>
          </div>
        )}
      </div>
    </div>
  );
};

export const connect4Module = defineGameModule({
  id: 'connect4',
  title: 'Connect 4',
  subtitle: '7×6 Grid · Best of 3',
  category: 'Mini',
  icon: '🔴',
  accent: '#E55336',
  estimatedTime: '1–3 min',
  description: 'Best-of-3 drop-grid duel against a minimax AI. First to 2 round wins takes the match.',
  Component: Connect4Game,
});
