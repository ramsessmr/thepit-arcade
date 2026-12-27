import React, { useEffect, useMemo, useRef, useState } from 'react';
import { defineGameModule, type GameComponentProps } from '../../core/types';
import { sound } from '../../core/sound';

// 0 = empty, 1 = player (vermilion, moves up), 2 = player king, -1 = AI (chalk/slate, moves down), -2 = AI king
type Piece = 0 | 1 | 2 | -1 | -2;
type Board = Piece[][];

interface CheckersMove {
  fromR: number;
  fromC: number;
  toR: number;
  toC: number;
  captured?: { r: number; c: number };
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
  const isPlayer = p > 0;
  const moves: CheckersMove[] = [];
  for (const [dr, dc] of getDirections(p)) {
    const midR = r + dr;
    const midC = c + dc;
    const toR = r + dr * 2;
    const toC = c + dc * 2;
    if (toR < 0 || toR >= 8 || toC < 0 || toC >= 8) continue;
    const mid = board[midR][midC];
    if (mid !== 0 && (mid > 0) !== isPlayer && board[toR][toC] === 0) {
      moves.push({ fromR: r, fromC: c, toR, toC, captured: { r: midR, c: midC } });
    }
  }
  return moves;
}

function getAllMoves(board: Board, forPlayer: boolean): CheckersMove[] {
  const captures: CheckersMove[] = [];
  const quiets: CheckersMove[] = [];

  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const p = board[r][c];
      if (p === 0 || (p > 0) !== forPlayer) continue;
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

function evaluateBoard(board: Board): number {
  let score = 0;
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const p = board[r][c];
      if (p === -1) score += 10 + r * 0.6;
      else if (p === -2) score += 18;
      else if (p === 1) score -= 10 + (7 - r) * 0.6;
      else if (p === 2) score -= 18;
    }
  }
  return score;
}

function pickBestAiMove(board: Board): CheckersMove | null {
  const moves = getAllMoves(board, false);
  if (moves.length === 0) return null;

  function minimax(b: Board, depth: number, alpha: number, beta: number, aiTurn: boolean): number {
    const legal = getAllMoves(b, !aiTurn);
    if (legal.length === 0) return aiTurn ? -9999 : 9999;
    if (depth === 0) return evaluateBoard(b);

    if (aiTurn) {
      let best = -Infinity;
      for (const m of legal) {
        const { next } = applyCheckersMove(b, m);
        const ev = minimax(next, depth - 1, alpha, beta, false);
        if (ev > best) best = ev;
        if (ev > alpha) alpha = ev;
        if (beta <= alpha) break;
      }
      return best;
    } else {
      let best = Infinity;
      for (const m of legal) {
        const { next } = applyCheckersMove(b, m);
        const ev = minimax(next, depth - 1, alpha, beta, true);
        if (ev < best) best = ev;
        if (ev < beta) beta = ev;
        if (beta <= alpha) break;
      }
      return best;
    }
  }

  let bestScore = -Infinity;
  let bestMove = moves[0];
  for (const m of moves) {
    const { next } = applyCheckersMove(board, m);
    const sc = minimax(next, 3, -Infinity, Infinity, false);
    if (sc > bestScore) {
      bestScore = sc;
      bestMove = m;
    }
  }
  return bestMove;
}

const CheckersGame: React.FC<GameComponentProps> = ({ onFinish }) => {
  const [board, setBoard] = useState<Board>(() => createInitialBoard());
  const [turn, setTurn] = useState<'player' | 'ai'>('player');
  const [selected, setSelected] = useState<{ r: number; c: number } | null>(null);
  const [chainPiece, setChainPiece] = useState<{ r: number; c: number } | null>(null);
  const finishedRef = useRef(false);

  const playerMoves = useMemo(() => {
    if (turn !== 'player') return [];
    if (chainPiece) return getPieceCaptures(board, chainPiece.r, chainPiece.c);
    return getAllMoves(board, true);
  }, [board, turn, chainPiece]);

  const targetsForSelected = useMemo(() => {
    if (!selected) return [];
    return playerMoves.filter((m) => m.fromR === selected.r && m.fromC === selected.c);
  }, [playerMoves, selected]);

  const finishOnce = (outcome: 'win' | 'loss', reason: string) => {
    if (finishedRef.current) return;
    finishedRef.current = true;
    window.setTimeout(() => onFinish({ outcome, reason }), 500);
  };

  const countPieces = (b: Board) => {
    let p = 0;
    let a = 0;
    for (const row of b) {
      for (const cell of row) {
        if (cell > 0) p++;
        else if (cell < 0) a++;
      }
    }
    return { p, a };
  };

  const handleSquareClick = (r: number, c: number) => {
    if (turn !== 'player' || finishedRef.current) return;

    const chosenMove = targetsForSelected.find((m) => m.toR === r && m.toC === c);
    if (chosenMove) {
      sound.move();
      const { next, promoted } = applyCheckersMove(board, chosenMove);
      setBoard(next);

      // Multi-jump check
      if (chosenMove.captured && !promoted) {
        const moreJumps = getPieceCaptures(next, chosenMove.toR, chosenMove.toC);
        if (moreJumps.length > 0) {
          setChainPiece({ r: chosenMove.toR, c: chosenMove.toC });
          setSelected({ r: chosenMove.toR, c: chosenMove.toC });
          return;
        }
      }

      setChainPiece(null);
      setSelected(null);

      const aiLegal = getAllMoves(next, false);
      const { a } = countPieces(next);
      if (a === 0 || aiLegal.length === 0) {
        finishOnce('win', 'All opponent pieces captured or blocked!');
        return;
      }
      setTurn('ai');
      return;
    }

    if (chainPiece) return;

    const hasMovesFromHere = playerMoves.some((m) => m.fromR === r && m.fromC === c);
    if (hasMovesFromHere) {
      sound.click();
      setSelected(selected && selected.r === r && selected.c === c ? null : { r, c });
    } else {
      setSelected(null);
    }
  };

  useEffect(() => {
    if (turn !== 'ai' || finishedRef.current) return;

    let cancelled = false;
    let working = board;

    const runStep = (forcedFrom: { r: number; c: number } | null) => {
      if (cancelled || finishedRef.current) return;
      const move = forcedFrom
        ? getPieceCaptures(working, forcedFrom.r, forcedFrom.c)[0] || null
        : pickBestAiMove(working);

      if (!move) {
        if (forcedFrom) {
          setTurn('player');
        } else {
          finishOnce('win', 'AI has no legal moves left!');
        }
        return;
      }

      const { next, promoted } = applyCheckersMove(working, move);
      working = next;
      sound.move();
      setBoard(working);

      if (move.captured && !promoted) {
        const nextJumps = getPieceCaptures(working, move.toR, move.toC);
        if (nextJumps.length > 0) {
          window.setTimeout(() => runStep({ r: move.toR, c: move.toC }), 360);
          return;
        }
      }

      const pLegal = getAllMoves(working, true);
      const { p } = countPieces(working);
      if (p === 0 || pLegal.length === 0) {
        finishOnce('loss', 'You have no pieces or legal moves left.');
        return;
      }
      setTurn('player');
    };

    const timer = window.setTimeout(() => runStep(null), 380);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [turn]);

  const counts = countPieces(board);
  const mustCapture = turn === 'player' && playerMoves.some((m) => m.captured);

  return (
    <div className="game-surface">
      <div className="game-status-bar">
        <div className="status-pill">
          <span className={`status-dot ${turn === 'player' ? 'turn-player' : 'turn-ai'}`} />
          <span>
            {turn === 'player'
              ? chainPiece
                ? 'Multi-jump! Continue capturing.'
                : mustCapture
                ? 'Your turn — Capture is mandatory!'
                : 'Your turn (Vermilion)'
              : 'AI is moving (Ivory)...'}
          </span>
        </div>
        <div style={{ display: 'flex', gap: 10 }}>
          <span className="elo-pill mono">You · {counts.p}</span>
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
          aspectRatio: '1 / 1',
          borderRadius: 12,
          overflow: 'hidden',
          border: '1px solid var(--border-strong)',
        }}
      >
        {board.map((row, r) =>
          row.map((cell, c) => {
            const dark = (r + c) % 2 === 1;
            const isSel = selected && selected.r === r && selected.c === c;
            const isTarget = targetsForSelected.some((m) => m.toR === r && m.toC === c);
            const movable = turn === 'player' && playerMoves.some((m) => m.fromR === r && m.fromC === c);

            return (
              <button
                key={`${r}-${c}`}
                type="button"
                onClick={() => handleSquareClick(r, c)}
                aria-label={`Row ${r + 1} Col ${c + 1}`}
                style={{
                  width: '100%',
                  height: '100%',
                  aspectRatio: '1 / 1',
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
                      width: '72%',
                      height: '72%',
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
                      height: '28%',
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
  subtitle: '8×8 Classic · Multi-Jump',
  category: 'Board',
  icon: '⛀',
  accent: '#E55336',
  estimatedTime: '2–4 min',
  description: '1v1 classic 8×8 checkers with mandatory captures, multi-jumps, and King crowns.',
  Component: CheckersGame,
});
