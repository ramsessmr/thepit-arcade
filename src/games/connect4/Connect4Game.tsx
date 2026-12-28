import React, { useEffect, useRef, useState } from 'react';
import { defineGameModule, type GameComponentProps } from '../../core/types';
import { usePvpState } from '../../core/pvp';
import { sound } from '../../core/sound';

const ROWS = 6;
const COLS = 7;
type Cell = 0 | 1 | 2;

interface Connect4PvpState extends Record<string, unknown> {
  round: number;
  scores: [number, number];
  board: Cell[][];
  turnSeat: 0 | 1;
  winLine: Array<[number, number]>;
  roundOverMsg: string | null;
}

function createBoard(): Cell[][] {
  return Array.from({ length: ROWS }, () => Array<Cell>(COLS).fill(0));
}

function getDropRow(board: Cell[][], col: number): number {
  for (let r = ROWS - 1; r >= 0; r--) {
    if (board[r][col] === 0) return r;
  }
  return -1;
}

function findWinningCells(board: Cell[][], disc: Cell): Array<[number, number]> | null {
  const dirs: Array<[number, number]> = [
    [0, 1],
    [1, 0],
    [1, 1],
    [1, -1],
  ];
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      if (board[r][c] !== disc) continue;
      for (const [dr, dc] of dirs) {
        const line: Array<[number, number]> = [[r, c]];
        for (let k = 1; k < 4; k++) {
          const nr = r + dr * k;
          const nc = c + dc * k;
          if (nr < 0 || nr >= ROWS || nc < 0 || nc >= COLS || board[nr][nc] !== disc) break;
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

const Connect4Game: React.FC<GameComponentProps> = ({ onFinish, pvp }) => {
  const myDisc: 1 | 2 = pvp.mySeat === 0 ? 1 : 2;
  const { state, ready, remoteFinish, commitState } = usePvpState<Connect4PvpState>(pvp, () => ({
    round: 1,
    scores: [0, 0],
    board: createBoard(),
    turnSeat: 0,
    winLine: [],
    roundOverMsg: null,
  }));

  const [hoverCol, setHoverCol] = useState<number>(3);
  const finishedRef = useRef(false);

  const finishOnce = (outcome: 'win' | 'loss' | 'draw', reason: string) => {
    if (finishedRef.current) return;
    finishedRef.current = true;
    window.setTimeout(() => onFinish({ outcome, reason }), 450);
  };

  useEffect(() => {
    if (!remoteFinish || finishedRef.current) return;
    if (remoteFinish.winnerId === null) finishOnce('draw', remoteFinish.reason);
    else if (remoteFinish.winnerId === pvp.myId) finishOnce('win', remoteFinish.reason);
    else finishOnce('loss', remoteFinish.reason);
  }, [remoteFinish, pvp.myId]);

  const isMyTurn = ready && state?.turnSeat === pvp.mySeat && !state.roundOverMsg && !finishedRef.current;

  // Optional Pit Bot turn (Seat 1 = Disc 2)
  useEffect(() => {
    if (!pvp.isBot || !ready || !state || state.turnSeat !== 1 || state.roundOverMsg || finishedRef.current) return;
    const t = window.setTimeout(() => {
      if (finishedRef.current) return;
      const validCols = [3, 2, 4, 1, 5, 0, 6].filter((c) => state.board[0][c] === 0);
      if (validCols.length === 0) return;

      // Win immediately if possible, else block player win, else prefer center
      let chosenCol = validCols[0];
      for (const c of validCols) {
        const r = getDropRow(state.board, c);
        const test = state.board.map((row) => [...row]);
        test[r][c] = 2;
        if (findWinningCells(test, 2)) {
          chosenCol = c;
          break;
        }
      }
      if (chosenCol === validCols[0]) {
        for (const c of validCols) {
          const r = getDropRow(state.board, c);
          const test = state.board.map((row) => [...row]);
          test[r][c] = 1;
          if (findWinningCells(test, 1)) {
            chosenCol = c;
            break;
          }
        }
      }

      const r = getDropRow(state.board, chosenCol);
      const nextBoard = state.board.map((row) => [...row]);
      nextBoard[r][chosenCol] = 2;
      sound.move();

      const win = findWinningCells(nextBoard, 2);
      if (win) {
        const nextScores: [number, number] = [state.scores[0], state.scores[1] + 1];
        const msg = `Pit Bot won Round ${state.round}.`;
        if (nextScores[1] >= 2) {
          void commitState(
            { ...state, board: nextBoard, scores: nextScores, winLine: win, roundOverMsg: msg },
            { winnerSeat: 1, reason: `Pit Bot won Connect 4 series (${nextScores[1]}–${nextScores[0]}).` }
          );
        } else {
          void commitState({ ...state, board: nextBoard, scores: nextScores, winLine: win, roundOverMsg: msg });
        }
        return;
      }
      if (isBoardFull(nextBoard)) {
        void commitState({ ...state, board: nextBoard, winLine: [], roundOverMsg: `Round ${state.round} draw — board full.` });
        return;
      }
      void commitState({ ...state, board: nextBoard, turnSeat: 0, winLine: [], roundOverMsg: null });
    }, 460);
    return () => window.clearTimeout(t);
  }, [pvp.isBot, ready, state]);

  const handleDrop = (col: number) => {
    if (!state || !isMyTurn) return;
    const r = getDropRow(state.board, col);
    if (r < 0) {
      sound.error();
      return;
    }
    sound.move();
    const nextBoard = state.board.map((row) => [...row]);
    nextBoard[r][col] = myDisc;

    const win = findWinningCells(nextBoard, myDisc);
    if (win) {
      const nextScores: [number, number] = [...state.scores] as [number, number];
      nextScores[pvp.mySeat] += 1;
      const msg = `${pvp.myName} won Round ${state.round}!`;
      if (nextScores[pvp.mySeat] >= 2) {
        const reason = `${pvp.myName} won Connect 4 series (${nextScores[pvp.mySeat]}–${nextScores[1 - pvp.mySeat]})!`;
        void commitState(
          { ...state, board: nextBoard, scores: nextScores, winLine: win, roundOverMsg: msg },
          { winnerSeat: pvp.mySeat, reason }
        );
        finishOnce('win', reason);
      } else {
        void commitState({
          ...state,
          board: nextBoard,
          scores: nextScores,
          winLine: win,
          roundOverMsg: msg,
        });
      }
      return;
    }

    if (isBoardFull(nextBoard)) {
      void commitState({
        ...state,
        board: nextBoard,
        winLine: [],
        roundOverMsg: `Round ${state.round} draw — board full.`,
      });
      return;
    }

    void commitState({
      ...state,
      board: nextBoard,
      turnSeat: pvp.mySeat === 0 ? 1 : 0,
      winLine: [],
      roundOverMsg: null,
    });
  };

  // Auto-start next round after 2.4s when a round finishes (no manual click required!)
  useEffect(() => {
    if (!ready || !state || !state.roundOverMsg || finishedRef.current) return;
    if (state.scores[0] >= 2 || state.scores[1] >= 2) return;
    if (pvp.mySeat !== 0) return;
    const t = window.setTimeout(() => {
      if (finishedRef.current) return;
      sound.click();
      const nextRound = state.round + 1;
      void commitState({
        round: nextRound,
        scores: state.scores,
        board: createBoard(),
        turnSeat: nextRound % 2 === 1 ? 0 : 1,
        winLine: [],
        roundOverMsg: null,
      });
    }, 2400);
    return () => window.clearTimeout(t);
  }, [ready, state?.roundOverMsg, state?.round, state?.scores[0], state?.scores[1], pvp.mySeat]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!isMyTurn) return;
      if (e.key >= '1' && e.key <= '7') {
        handleDrop(Number(e.key) - 1);
      } else if (e.key === 'ArrowLeft') {
        setHoverCol((c) => Math.max(0, c - 1));
      } else if (e.key === 'ArrowRight') {
        setHoverCol((c) => Math.min(COLS - 1, c + 1));
      } else if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        handleDrop(hoverCol);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isMyTurn, hoverCol, state]);

  const [turnSecLeft, setTurnSecLeft] = useState(15);

  // 15-second per-turn timer (at 0s: auto-drop in a valid column to end turn)
  useEffect(() => {
    setTurnSecLeft(15);
    if (!isMyTurn || !state || state.roundOverMsg) return;
    const id = window.setInterval(() => {
      setTurnSecLeft((prev) => {
        if (prev <= 1) {
          const validCols: number[] = [];
          for (let c = 0; c < COLS; c++) {
            if (state.board[0][c] === 0) validCols.push(c);
          }
          if (validCols.length > 0) {
            handleDrop(validCols[Math.floor(Math.random() * validCols.length)]);
          }
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [isMyTurn, state?.turnSeat, state?.round, state?.roundOverMsg]);

  if (!ready || !state) {
    return (
      <div className="game-surface" style={{ textAlign: 'center', padding: 48, color: 'var(--ink-2)' }}>
        Syncing live 1v1 Connect 4 board with {pvp.opponentName}...
      </div>
    );
  }

  const myWins = state.scores[pvp.mySeat];
  const oppWins = state.scores[1 - pvp.mySeat];
  const isWinningCell = (r: number, c: number) =>
    state.winLine.some(([wr, wc]) => wr === r && wc === c);

  return (
    <div className="game-surface">
      <div className="game-status-bar">
        <div className="status-pill" style={{ gap: 10 }}>
          <span className={`status-dot ${isMyTurn ? 'turn-player' : 'turn-ai'}`} />
          <span>
            {state.roundOverMsg
              ? state.roundOverMsg
              : isMyTurn
              ? `Your turn (${pvp.mySeat === 0 ? 'Vermilion' : 'Gold'}) — click a column or press 1–7`
              : `Waiting for ${pvp.opponentName}...`}
          </span>
          {isMyTurn && !state.roundOverMsg && (
            <span className="mono" style={{ fontWeight: 800, color: turnSecLeft <= 5 ? 'var(--danger)' : 'var(--accent)' }}>
              ⏱ {turnSecLeft}s
            </span>
          )}
        </div>
        <div className="elo-pill mono">
          Best of 3 · You {myWins} – {oppWins} {pvp.opponentName}
        </div>
      </div>

      <div style={{ maxWidth: 480, margin: '0 auto' }}>
        <div style={{ display: 'grid', gridTemplateColumns: `repeat(${COLS}, 1fr)`, gap: 8, marginBottom: 10 }}>
          {Array.from({ length: COLS }).map((_, c) => (
            <button
              key={c}
              type="button"
              disabled={!isMyTurn || state.board[0][c] !== 0}
              onMouseEnter={() => setHoverCol(c)}
              onClick={() => handleDrop(c)}
              className="mono"
              style={{
                padding: '6px 0',
                borderRadius: 8,
                fontSize: '0.8rem',
                fontWeight: 600,
                background: hoverCol === c && isMyTurn ? '#F4F4F6' : 'var(--surface-subtle)',
                color: hoverCol === c && isMyTurn ? '#0B0B0D' : 'var(--ink-2)',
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
          {state.board.map((row, r) =>
            row.map((cell, c) => {
              const highlight = isWinningCell(r, c);
              return (
                <button
                  key={`${r}-${c}`}
                  type="button"
                  onMouseEnter={() => setHoverCol(c)}
                  onClick={() => handleDrop(c)}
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

        {state.roundOverMsg && myWins < 2 && oppWins < 2 && (
          <div style={{ marginTop: 14, textAlign: 'center', fontSize: '0.84rem', color: 'var(--accent)', fontWeight: 700 }}>
            Starting Round {state.round + 1} automatically...
          </div>
        )}
      </div>
    </div>
  );
};

export const connect4Module = defineGameModule({
  id: 'connect4',
  title: 'Connect 4',
  subtitle: '7×6 Live 1v1 · Best of 3',
  category: 'Mini',
  icon: '🔴',
  accent: '#E55336',
  estimatedTime: '1–3 min',
  description: 'Real-time 1v1 Best-of-3 Connect 4. First to 2 round wins takes the match.',
  Component: Connect4Game,
});
