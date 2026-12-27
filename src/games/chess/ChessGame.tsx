import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Chess, type Move, type PieceSymbol, type Square } from 'chess.js';
import { defineGameModule, type GameComponentProps } from '../../core/types';
import { sound } from '../../core/sound';
import { ChessPieceSvg } from './ChessPieces';

const PIECE_VALUE: Record<PieceSymbol, number> = {
  p: 100,
  n: 320,
  b: 330,
  r: 500,
  q: 900,
  k: 20000,
};

const CENTER_BONUS = [
  0, 0, 0, 0, 0, 0, 0, 0,
  0, 4, 4, 4, 4, 4, 4, 0,
  0, 4, 12, 16, 16, 12, 4, 0,
  0, 6, 16, 26, 26, 16, 6, 0,
  0, 6, 16, 26, 26, 16, 6, 0,
  0, 4, 12, 16, 16, 12, 4, 0,
  0, 4, 4, 4, 4, 4, 4, 0,
  0, 0, 0, 0, 0, 0, 0, 0,
];

function evaluateBoard(game: Chess): number {
  if (game.isCheckmate()) {
    return game.turn() === 'w' ? -99999 : 99999;
  }
  if (game.isDraw()) return 0;

  const board = game.board();
  let score = 0;
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const piece = board[r][c];
      if (!piece) continue;
      const base = PIECE_VALUE[piece.type];
      const pos = piece.type === 'k' ? 0 : CENTER_BONUS[r * 8 + c];
      const pawnAdvance =
        piece.type === 'p'
          ? piece.color === 'w'
            ? (6 - r) * 8
            : (r - 1) * 8
          : 0;
      const val = base + pos + pawnAdvance;
      score += piece.color === 'w' ? val : -val;
    }
  }
  return score;
}

function pickBestBlackMove(fen: string): Move | null {
  const game = new Chess(fen);
  const moves = game.moves({ verbose: true });
  if (moves.length === 0) return null;

  moves.sort((a, b) => {
    const scoreA = (a.captured ? PIECE_VALUE[a.captured] : 0) + (a.promotion ? 600 : 0);
    const scoreB = (b.captured ? PIECE_VALUE[b.captured] : 0) + (b.promotion ? 600 : 0);
    return scoreB - scoreA;
  });

  function minimax(depth: number, alpha: number, beta: number, maximizingWhite: boolean): number {
    if (depth === 0 || game.isGameOver()) {
      return evaluateBoard(game);
    }
    const legal = game.moves({ verbose: true });
    if (maximizingWhite) {
      let maxEval = -Infinity;
      for (const m of legal) {
        game.move(m);
        const ev = minimax(depth - 1, alpha, beta, false);
        game.undo();
        if (ev > maxEval) maxEval = ev;
        if (ev > alpha) alpha = ev;
        if (beta <= alpha) break;
      }
      return maxEval;
    } else {
      let minEval = Infinity;
      for (const m of legal) {
        game.move(m);
        const ev = minimax(depth - 1, alpha, beta, true);
        game.undo();
        if (ev < minEval) minEval = ev;
        if (ev < beta) beta = ev;
        if (beta <= alpha) break;
      }
      return minEval;
    }
  }

  let bestScore = Infinity;
  let bestMoves: Move[] = [];
  const depth = moves.length > 34 ? 1 : 2;

  for (const m of moves) {
    game.move(m);
    const ev = minimax(depth, -Infinity, Infinity, true);
    game.undo();
    if (ev < bestScore - 4) {
      bestScore = ev;
      bestMoves = [m];
    } else if (Math.abs(ev - bestScore) <= 4) {
      bestMoves.push(m);
    }
  }

  return bestMoves[Math.floor(Math.random() * bestMoves.length)] || moves[0];
}

const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
const RANKS_DISPLAY = ['8', '7', '6', '5', '4', '3', '2', '1'];

function formatClock(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${m}:${rem.toString().padStart(2, '0')}`;
}

const ChessGame: React.FC<GameComponentProps> = ({ onFinish }) => {
  const chessRef = useRef(new Chess());
  const [fen, setFen] = useState(() => chessRef.current.fen());
  const [selectedSq, setSelectedSq] = useState<Square | null>(null);
  const [cursorSq, setCursorSq] = useState<{ r: number; c: number } | null>(null);
  const [lastMove, setLastMove] = useState<{ from: Square; to: Square } | null>(null);
  const [aiThinking, setAiThinking] = useState(false);
  const [whiteTime, setWhiteTime] = useState(180);
  const [blackTime, setBlackTime] = useState(180);
  const [moveLog, setMoveLog] = useState<string[]>([]);
  const finishedRef = useRef(false);

  const game = useMemo(() => new Chess(fen), [fen]);
  const board = game.board();
  const turn = game.turn();
  const inCheck = game.inCheck();

  const legalTargets = useMemo(() => {
    if (!selectedSq || turn !== 'w' || aiThinking || finishedRef.current) return new Map<Square, Move>();
    const moves = game.moves({ square: selectedSq, verbose: true });
    const map = new Map<Square, Move>();
    for (const m of moves) {
      if (!map.has(m.to) || m.promotion === 'q') {
        map.set(m.to, m);
      }
    }
    return map;
  }, [game, selectedSq, turn, aiThinking]);

  const finishOnce = (outcome: 'win' | 'loss' | 'draw', reason: string, details?: string) => {
    if (finishedRef.current) return;
    finishedRef.current = true;
    onFinish({ outcome, reason, details });
  };

  const checkGameOver = (instance: Chess) => {
    if (!instance.isGameOver()) return false;
    if (instance.isCheckmate()) {
      if (instance.turn() === 'b') {
        finishOnce('win', 'Checkmate! You defeated the AI.', `${instance.history().length} plies`);
      } else {
        finishOnce('loss', 'Checkmate! AI won the match.', `${instance.history().length} plies`);
      }
      return true;
    }
    if (instance.isStalemate()) {
      finishOnce('draw', 'Draw by stalemate.');
      return true;
    }
    if (instance.isThreefoldRepetition()) {
      finishOnce('draw', 'Draw by threefold repetition.');
      return true;
    }
    if (instance.isInsufficientMaterial()) {
      finishOnce('draw', 'Draw by insufficient material.');
      return true;
    }
    finishOnce('draw', 'Draw by 50-move rule.');
    return true;
  };

  useEffect(() => {
    const timer = window.setInterval(() => {
      if (finishedRef.current) return;
      if (chessRef.current.turn() === 'w') {
        setWhiteTime((prev) => {
          if (prev <= 1) {
            finishOnce('loss', 'Time expired on your blitz clock.');
            return 0;
          }
          return prev - 1;
        });
      } else {
        setBlackTime((prev) => {
          if (prev <= 1) {
            finishOnce('win', 'AI ran out of time!');
            return 0;
          }
          return prev - 1;
        });
      }
    }, 1000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    if (turn !== 'b' || finishedRef.current) return;
    setAiThinking(true);
    const delay = window.setTimeout(() => {
      if (finishedRef.current) return;
      const best = pickBestBlackMove(chessRef.current.fen());
      if (best) {
        const applied = chessRef.current.move({
          from: best.from,
          to: best.to,
          promotion: best.promotion || 'q',
        });
        if (applied) {
          sound.move();
          setLastMove({ from: applied.from, to: applied.to });
          setMoveLog((prev) => [...prev, applied.san]);
          setBlackTime((t) => t + 2);
          setFen(chessRef.current.fen());
          checkGameOver(chessRef.current);
        }
      }
      setAiThinking(false);
    }, 240);
    return () => window.clearTimeout(delay);
  }, [turn, fen]);

  const executePlayerMove = (moveObj: Move) => {
    const applied = chessRef.current.move({
      from: moveObj.from,
      to: moveObj.to,
      promotion: moveObj.promotion ? 'q' : undefined,
    });
    if (applied) {
      sound.move();
      setSelectedSq(null);
      setLastMove({ from: applied.from, to: applied.to });
      setMoveLog((prev) => [...prev, applied.san]);
      setWhiteTime((t) => t + 2);
      setFen(chessRef.current.fen());
      checkGameOver(chessRef.current);
    }
  };

  const handleSquareClick = (sq: Square) => {
    if (finishedRef.current || turn !== 'w' || aiThinking) return;

    if (selectedSq && legalTargets.has(sq)) {
      executePlayerMove(legalTargets.get(sq)!);
      return;
    }

    const piece = game.get(sq);
    if (piece && piece.color === 'w') {
      sound.click();
      setSelectedSq(sq === selectedSq ? null : sq);
    } else {
      setSelectedSq(null);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    const cur = cursorSq || { r: 6, c: 4 };
    if (e.key === 'ArrowUp') {
      e.preventDefault();
      setCursorSq({ r: Math.max(0, cur.r - 1), c: cur.c });
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      setCursorSq({ r: Math.min(7, cur.r + 1), c: cur.c });
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      setCursorSq({ r: cur.r, c: Math.max(0, cur.c - 1) });
    } else if (e.key === 'ArrowRight') {
      e.preventDefault();
      setCursorSq({ r: cur.r, c: Math.min(7, cur.c + 1) });
    } else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      const sq = `${FILES[cur.c]}${RANKS_DISPLAY[cur.r]}` as Square;
      handleSquareClick(sq);
    } else if (e.key === 'Escape') {
      setSelectedSq(null);
    }
  };

  return (
    <div className="game-surface">
      <div className="game-status-bar">
        <div className="status-pill">
          <span className={`status-dot ${turn === 'w' ? 'turn-player' : 'turn-ai'}`} />
          <span>
            {turn === 'w'
              ? inCheck
                ? 'Your turn — Check'
                : 'Your turn (White)'
              : 'AI is thinking (Black)...'}
          </span>
        </div>
        <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
          <div
            className="elo-pill mono"
            style={{
              borderColor: turn === 'b' ? '#111111' : undefined,
              background: turn === 'b' ? '#111111' : undefined,
              color: turn === 'b' ? '#FFFFFF' : undefined,
            }}
          >
            AI · {formatClock(blackTime)}
          </div>
          <div
            className="elo-pill mono"
            style={{
              borderColor: turn === 'w' ? '#111111' : undefined,
              background: turn === 'w' ? '#111111' : undefined,
              color: turn === 'w' ? '#FFFFFF' : undefined,
            }}
          >
            You · {formatClock(whiteTime)}
          </div>
        </div>
      </div>

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'minmax(0, 520px) minmax(220px, 1fr)',
          gap: 24,
          alignItems: 'start',
          justifyContent: 'center',
        }}
      >
        {/* 8x8 Editorial Walnut & Ivory Chessboard */}
        <div
          tabIndex={0}
          onKeyDown={handleKeyDown}
          aria-label="Chessboard, click or use arrow keys and Enter to move"
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(8, minmax(0, 1fr))',
            gridTemplateRows: 'repeat(8, minmax(0, 1fr))',
            width: '100%',
            aspectRatio: '1 / 1',
            borderRadius: 12,
            overflow: 'hidden',
            border: '1px solid #C8C1B4',
            userSelect: 'none',
          }}
        >
          {board.map((row, r) =>
            row.map((piece, c) => {
              const sq = `${FILES[c]}${RANKS_DISPLAY[r]}` as Square;
              const isLight = (r + c) % 2 === 0;
              const isSelected = selectedSq === sq;
              const isTarget = legalTargets.has(sq);
              const isLast = lastMove && (lastMove.from === sq || lastMove.to === sq);
              const isKingInCheck = inCheck && piece?.type === 'k' && piece.color === turn;
              const isCursor = cursorSq && cursorSq.r === r && cursorSq.c === c;

              let bg = isLight ? '#EFECE4' : '#B5A287';
              if (isLast) bg = isLight ? '#ECE3B8' : '#C7BA76';
              if (isSelected) bg = '#D8E7DC';
              if (isKingInCheck) bg = '#E89B9B';

              return (
                <button
                  key={sq}
                  type="button"
                  onClick={() => handleSquareClick(sq)}
                  aria-label={`${sq}${piece ? ` ${piece.color === 'w' ? 'White' : 'Black'} ${piece.type}` : ''}`}
                  style={{
                    position: 'relative',
                    width: '100%',
                    height: '100%',
                    aspectRatio: '1 / 1',
                    background: bg,
                    display: 'grid',
                    placeItems: 'center',
                    padding: 0,
                    cursor:
                      (piece && piece.color === 'w' && turn === 'w') || isTarget
                        ? 'pointer'
                        : 'default',
                    boxShadow: isSelected
                      ? 'inset 0 0 0 2.5px #16794B'
                      : isCursor
                      ? 'inset 0 0 0 2px #111111'
                      : undefined,
                    transition: 'background 0.12s ease',
                  }}
                >
                  {c === 0 && (
                    <span
                      className="mono"
                      style={{
                        position: 'absolute',
                        top: 3,
                        left: 4,
                        fontSize: '0.62rem',
                        fontWeight: 600,
                        color: isLight ? '#8F7F67' : '#F4F1EA',
                        pointerEvents: 'none',
                      }}
                    >
                      {RANKS_DISPLAY[r]}
                    </span>
                  )}
                  {r === 7 && (
                    <span
                      className="mono"
                      style={{
                        position: 'absolute',
                        bottom: 2,
                        right: 4,
                        fontSize: '0.62rem',
                        fontWeight: 600,
                        color: isLight ? '#8F7F67' : '#F4F1EA',
                        pointerEvents: 'none',
                      }}
                    >
                      {FILES[c]}
                    </span>
                  )}

                  {piece && <ChessPieceSvg type={piece.type} color={piece.color} />}

                  {isTarget && !piece && (
                    <span
                      style={{
                        position: 'absolute',
                        width: '28%',
                        height: '28%',
                        borderRadius: '50%',
                        background: 'rgba(17, 17, 17, 0.24)',
                        pointerEvents: 'none',
                      }}
                    />
                  )}
                  {isTarget && piece && (
                    <span
                      style={{
                        position: 'absolute',
                        inset: 4,
                        borderRadius: '50%',
                        border: '3.5px solid rgba(22, 121, 75, 0.55)',
                        pointerEvents: 'none',
                      }}
                    />
                  )}
                </button>
              );
            })
          )}
        </div>

        {/* Clean Move History Sidebar */}
        <div
          style={{
            background: 'var(--surface-subtle)',
            border: '1px solid var(--border)',
            borderRadius: 12,
            padding: 18,
          }}
        >
          <div style={{ fontWeight: 700, fontSize: '0.9rem', marginBottom: 10 }}>
            Move List · 3+2 Blitz
          </div>
          <div
            className="mono"
            style={{
              maxHeight: 320,
              overflowY: 'auto',
              display: 'grid',
              gridTemplateColumns: '1fr 1fr',
              gap: '5px 12px',
              fontSize: '0.82rem',
              color: 'var(--ink-2)',
            }}
          >
            {moveLog.length === 0 ? (
              <span style={{ color: 'var(--ink-3)', gridColumn: '1 / -1', fontFamily: 'var(--font-sans)' }}>
                Select a White piece to see legal moves.
              </span>
            ) : (
              moveLog.map((san, idx) => (
                <div key={`${san}-${idx}`}>
                  {idx % 2 === 0 ? `${Math.floor(idx / 2) + 1}. ` : ''}
                  <strong style={{ color: 'var(--ink)' }}>{san}</strong>
                </div>
              ))
            )}
          </div>
          <div style={{ marginTop: 18, paddingTop: 14, borderTop: '1px solid var(--border)' }}>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => finishOnce('draw', 'Agreed to a draw.')}
            >
              Offer Draw
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

export const chessModule = defineGameModule({
  id: 'chess',
  title: 'Chess Blitz',
  subtitle: '8×8 Standard · 3+2 Clock',
  category: 'Strategy',
  icon: '♞',
  accent: '#111111',
  estimatedTime: '2–5 min',
  description: 'Standard 8×8 blitz with crisp Staunton pieces and a tactical minimax AI.',
  Component: ChessGame,
});
