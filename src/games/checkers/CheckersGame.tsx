import React, { useEffect, useMemo, useRef, useState } from 'react';
import { defineGameModule, type GameComponentProps } from '../../core/types';
import { usePvpState } from '../../core/pvp';
import { sound } from '../../core/sound';

// 0 = empty, 1 = Seat 0 (vermilion, moves up), 2 = Seat 0 king, -1 = Seat 1 (ivory, moves down), -2 = Seat 1 king
type Piece = 0 | 1 | 2 | -1 | -2;
type Board = Piece[][];

interface CheckersMove {
  fromR: number;
  fromC: number;
  toR: number;
  toC: number;
  captured?: { r: number; c: number };
}

interface CheckersPvpState extends Record<string, unknown> {
  board: Board;
  turnSeat: 0 | 1;
  chainPiece: { r: number; c: number } | null;
}

function createInitialBoard(): Board {
  const b: Board = Array.from({ length: 8 }, () => Array<Piece>(8).fill(0));
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 8; c++) {
      if ((r + c) % 2 === 1) b[r][c] = -1;
    }
  }
  for (let r = 5; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      if ((r + c) % 2 === 1) b[r][c] = 1;
    }
  }
  return b;
}

function getDirections(piece: Piece): Array<[number, number]> {
  if (piece === 1) return [[-1, -1], [-1, 1]];
  if (piece === -1) return [[1, -1], [1, 1]];
  return [[-1, -1], [-1, 1], [1, -1], [1, 1]];
}

function getPieceCaptures(board: Board, r: number, c: number): CheckersMove[] {
  const p = board[r][c];
  if (p === 0) return [];
  const isSeat0 = p > 0;
  const moves: CheckersMove[] = [];
  for (const [dr, dc] of getDirections(p)) {
    const midR = r + dr;
    const midC = c + dc;
    const toR = r + dr * 2;
    const toC = c + dc * 2;
    if (toR < 0 || toR >= 8 || toC < 0 || toC >= 8) continue;
    const mid = board[midR][midC];
    if (mid !== 0 && (mid > 0) !== isSeat0 && board[toR][toC] === 0) {
      moves.push({ fromR: r, fromC: c, toR, toC, captured: { r: midR, c: midC } });
    }
  }
  return moves;
}

function getAllMoves(board: Board, seat: 0 | 1): CheckersMove[] {
  const isSeat0 = seat === 0;
  const captures: CheckersMove[] = [];
  const quiets: CheckersMove[] = [];

  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const p = board[r][c];
      if (p === 0 || (p > 0) !== isSeat0) continue;
      captures.push(...getPieceCaptures(board, r, c));
      for (const [dr, dc] of getDirections(p)) {
        const toR = r + dr;
        const toC = c + dc;
        if (toR >= 0 && toR < 8 && toC >= 0 && toC < 8 && board[toR][toC] === 0) {
          quiets.push({ fromR: r, fromC: c, toR, toC });
        }
      }
    }
  }
  return captures.length > 0 ? captures : quiets;
}

function applyCheckersMove(board: Board, move: CheckersMove): { next: Board; promoted: boolean } {
  const next = board.map((row) => [...row]);
  let piece = next[move.fromR][move.fromC];
  next[move.fromR][move.fromC] = 0;
  if (move.captured) {
    next[move.captured.r][move.captured.c] = 0;
  }
  let promoted = false;
  if (piece === 1 && move.toR === 0) {
    piece = 2;
    promoted = true;
  } else if (piece === -1 && move.toR === 7) {
    piece = -2;
    promoted = true;
  }
  next[move.toR][move.toC] = piece;
  return { next, promoted };
}

function countPieces(b: Board) {
  let s0 = 0;
  let s1 = 0;
  for (const row of b) {
    for (const cell of row) {
      if (cell > 0) s0++;
      else if (cell < 0) s1++;
    }
  }
  return { s0, s1 };
}

const CheckersGame: React.FC<GameComponentProps> = ({ onFinish, pvp }) => {
  const { state, ready, remoteFinish, commitState } = usePvpState<CheckersPvpState>(pvp, () => ({
    board: createInitialBoard(),
    turnSeat: 0,
    chainPiece: null,
  }));

  const [selected, setSelected] = useState<{ r: number; c: number } | null>(null);
  const [turnSecLeft, setTurnSecLeft] = useState(15);
  const finishedRef = useRef(false);

  const finishOnce = (outcome: 'win' | 'loss' | 'draw', reason: string) => {
    if (finishedRef.current) return;
    finishedRef.current = true;
    window.setTimeout(() => onFinish({ outcome, reason }), 350);
  };

  useEffect(() => {
    if (!remoteFinish || finishedRef.current) return;
    if (remoteFinish.winnerId === null) finishOnce('draw', remoteFinish.reason);
    else if (remoteFinish.winnerId === pvp.myId) finishOnce('win', remoteFinish.reason);
    else finishOnce('loss', remoteFinish.reason);
  }, [remoteFinish, pvp.myId]);

  const isMyTurn = ready && state?.turnSeat === pvp.mySeat && !finishedRef.current;

  const myMoves = useMemo(() => {
    if (!state || !isMyTurn) return [];
    if (state.chainPiece) return getPieceCaptures(state.board, state.chainPiece.r, state.chainPiece.c);
    return getAllMoves(state.board, pvp.mySeat);
  }, [state, isMyTurn, pvp.mySeat]);

  const targetsForSelected = useMemo(() => {
    if (!selected) return [];
    return myMoves.filter((m) => m.fromR === selected.r && m.fromC === selected.c);
  }, [myMoves, selected]);

  // Optional Pit Bot turn (Seat 1)
  useEffect(() => {
    if (!pvp.isBot || !ready || !state || state.turnSeat !== 1 || finishedRef.current) return;
    const t = window.setTimeout(() => {
      if (finishedRef.current) return;
      const moves = state.chainPiece
        ? getPieceCaptures(state.board, state.chainPiece.r, state.chainPiece.c)
        : getAllMoves(state.board, 1);
      if (moves.length === 0) {
        void commitState(state, { winnerSeat: 0, reason: 'Pit Bot has no legal moves left!' });
        return;
      }
      const chosen = moves[Math.floor(Math.random() * moves.length)];
      sound.move();
      const { next, promoted } = applyCheckersMove(state.board, chosen);
      if (chosen.captured && !promoted) {
        const more = getPieceCaptures(next, chosen.toR, chosen.toC);
        if (more.length > 0) {
          void commitState({ board: next, turnSeat: 1, chainPiece: { r: chosen.toR, c: chosen.toC } });
          return;
        }
      }
      const oppLegal = getAllMoves(next, 0);
      const { s0 } = countPieces(next);
      if (s0 === 0 || oppLegal.length === 0) {
        void commitState(
          { board: next, turnSeat: 0, chainPiece: null },
          { winnerSeat: 1, reason: 'Pit Bot captured or blocked all your pieces.' }
        );
        return;
      }
      void commitState({ board: next, turnSeat: 0, chainPiece: null });
    }, 480);
    return () => window.clearTimeout(t);
  }, [pvp.isBot, ready, state]);

  const handleSquareClick = (r: number, c: number) => {
    if (!state || !isMyTurn) return;

    const chosenMove = targetsForSelected.find((m) => m.toR === r && m.toC === c);
    if (chosenMove) {
      sound.move();
      const { next, promoted } = applyCheckersMove(state.board, chosenMove);

      if (chosenMove.captured && !promoted) {
        const moreJumps = getPieceCaptures(next, chosenMove.toR, chosenMove.toC);
        if (moreJumps.length > 0) {
          setSelected({ r: chosenMove.toR, c: chosenMove.toC });
          void commitState({
            board: next,
            turnSeat: pvp.mySeat,
            chainPiece: { r: chosenMove.toR, c: chosenMove.toC },
          });
          return;
        }
      }

      setSelected(null);
      const nextSeat: 0 | 1 = pvp.mySeat === 0 ? 1 : 0;
      const oppLegal = getAllMoves(next, nextSeat);
      const { s0, s1 } = countPieces(next);
      const oppCount = nextSeat === 0 ? s0 : s1;

      if (oppCount === 0 || oppLegal.length === 0) {
        const reason = `${pvp.myName} captured or blocked all opponent pieces!`;
        void commitState({ board: next, turnSeat: nextSeat, chainPiece: null }, { winnerSeat: pvp.mySeat, reason });
        finishOnce('win', reason);
        return;
      }

      void commitState({ board: next, turnSeat: nextSeat, chainPiece: null });
      return;
    }

    if (state.chainPiece) return;

    const hasMovesFromHere = myMoves.some((m) => m.fromR === r && m.fromC === c);
    if (hasMovesFromHere) {
      sound.click();
      setSelected(selected && selected.r === r && selected.c === c ? null : { r, c });
    } else {
      setSelected(null);
    }
  };

  // 15-second per-turn timer (at 0s: auto-play a random legal move to end turn)
  useEffect(() => {
    setTurnSecLeft(15);
    if (!isMyTurn || !state || myMoves.length === 0) return;
    const id = window.setInterval(() => {
      setTurnSecLeft((prev) => {
        if (prev <= 1) {
          const mv = myMoves[Math.floor(Math.random() * myMoves.length)];
          if (mv) {
            sound.move();
            const { next, promoted } = applyCheckersMove(state.board, mv);
            const otherSeat: 0 | 1 = pvp.mySeat === 0 ? 1 : 0;
            if (mv.captured && !promoted) {
              const more = getPieceCaptures(next, mv.toR, mv.toC);
              if (more.length > 0) {
                setSelected({ r: mv.toR, c: mv.toC });
                void commitState({ board: next, turnSeat: pvp.mySeat, chainPiece: { r: mv.toR, c: mv.toC } });
                return 15;
              }
            }
            setSelected(null);
            const oppLegal = getAllMoves(next, otherSeat);
            const counts = countPieces(next);
            const oppCount = otherSeat === 0 ? counts.s0 : counts.s1;
            if (oppCount === 0 || oppLegal.length === 0) {
              const reason = `${pvp.myName} captured or blocked all opponent pieces!`;
              void commitState({ board: next, turnSeat: otherSeat, chainPiece: null }, { winnerSeat: pvp.mySeat, reason });
              finishOnce('win', reason);
            } else {
              void commitState({ board: next, turnSeat: otherSeat, chainPiece: null });
            }
          }
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [isMyTurn, state?.turnSeat, state?.chainPiece?.r, state?.chainPiece?.c, myMoves.length]);

  if (!ready || !state) {
    return (
      <div className="game-surface" style={{ textAlign: 'center', padding: 48, color: 'var(--ink-2)' }}>
        Syncing live 1v1 Checkers board with {pvp.opponentName}...
      </div>
    );
  }

  const counts = countPieces(state.board);
  const myCount = pvp.mySeat === 0 ? counts.s0 : counts.s1;
  const oppCount = pvp.mySeat === 0 ? counts.s1 : counts.s0;
  const mustCapture = isMyTurn && myMoves.some((m) => m.captured);
  const rowOrder = pvp.mySeat === 0 ? [0, 1, 2, 3, 4, 5, 6, 7] : [7, 6, 5, 4, 3, 2, 1, 0];
  const colOrder = pvp.mySeat === 0 ? [0, 1, 2, 3, 4, 5, 6, 7] : [7, 6, 5, 4, 3, 2, 1, 0];

  return (
    <div className="game-surface">
      <div className="game-status-bar">
        <div className="status-pill" style={{ gap: 10 }}>
          <span className={`status-dot ${isMyTurn ? 'turn-player' : 'turn-ai'}`} />
          <span>
            {isMyTurn
              ? state.chainPiece
                ? 'Multi-jump! Continue capturing.'
                : mustCapture
                ? 'Your turn — Capture is mandatory!'
                : `Your turn (${pvp.mySeat === 0 ? 'Vermilion' : 'Ivory'})`
              : `Waiting for ${pvp.opponentName}...`}
          </span>
          {isMyTurn && (
            <span className="mono" style={{ fontWeight: 800, color: turnSecLeft <= 5 ? 'var(--danger)' : 'var(--accent)' }}>
              ⏱ {turnSecLeft}s
            </span>
          )}
        </div>
        <div style={{ display: 'flex', gap: 10 }}>
          <span className="elo-pill mono">You · {myCount}</span>
          <span className="elo-pill mono">{pvp.opponentName} · {oppCount}</span>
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
          aspectRatio: '1 / 1',
          borderRadius: 12,
          overflow: 'hidden',
          border: '1px solid var(--border-strong)',
        }}
      >
        {rowOrder.map((r) =>
          colOrder.map((c) => {
            const cell = state.board[r][c];
            const dark = (r + c) % 2 === 1;
            const isSel = selected && selected.r === r && selected.c === c;
            const isTarget = targetsForSelected.some((m) => m.toR === r && m.toC === c);
            const movable = isMyTurn && myMoves.some((m) => m.fromR === r && m.fromC === c);

            return (
              <button
                key={`${r}-${c}`}
                type="button"
                onClick={() => handleSquareClick(r, c)}
                aria-label={`Row ${r + 1} Col ${c + 1}`}
                style={{
                  width: '100%',
                  height: '100%',
                  minWidth: 0,
                  minHeight: 0,
                  padding: 0,
                  border: 'none',
                  position: 'relative',
                  display: 'grid',
                  placeItems: 'center',
                  background: isSel
                    ? '#234435'
                    : isTarget
                    ? '#1D3A2D'
                    : dark
                    ? '#23232B'
                    : '#3A3A44',
                  boxShadow: isSel ? 'inset 0 0 0 2px #34D399' : undefined,
                }}
              >
                {cell !== 0 && (
                  <div
                    style={{
                      width: '74%',
                      aspectRatio: '1 / 1',
                      borderRadius: '50%',
                      display: 'grid',
                      placeItems: 'center',
                      background: cell > 0 ? '#E55336' : '#E7E5E0',
                      color: cell > 0 ? '#FFFFFF' : '#111111',
                      border: movable
                        ? '2px solid #34D399'
                        : cell > 0
                        ? '2px solid #B63820'
                        : '2px solid #A8A59D',
                      boxShadow: 'inset 0 -3px 5px rgba(0,0,0,0.28), 0 2px 5px rgba(0,0,0,0.35)',
                      fontWeight: 800,
                      fontSize: '0.95rem',
                    }}
                  >
                    {Math.abs(cell) === 2 ? '♛' : ''}
                  </div>
                )}
                {isTarget && cell === 0 && (
                  <span
                    style={{
                      width: '28%',
                      aspectRatio: '1 / 1',
                      borderRadius: '50%',
                      background: '#34D399',
                    }}
                  />
                )}
              </button>
            );
          })
        )}
      </div>
    </div>
  );
};

export const checkersModule = defineGameModule({
  id: 'checkers',
  title: 'Checkers',
  subtitle: '8×8 Live 1v1 · Multi-Jump',
  category: 'Board',
  icon: '⛀',
  accent: '#E55336',
  estimatedTime: '2–4 min',
  description: 'Real-time 1v1 8×8 checkers with mandatory captures, multi-jumps, and King crowns.',
  Component: CheckersGame,
});
