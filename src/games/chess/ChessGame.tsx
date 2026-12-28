import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Chess, type Move, type Square } from 'chess.js';
import { defineGameModule, type GameComponentProps } from '../../core/types';
import { usePvpState } from '../../core/pvp';
import { sound } from '../../core/sound';
import { ChessPieceSvg } from './ChessPieces';

interface ChessPvpState extends Record<string, unknown> {
  fen: string;
  lastMove: { from: Square; to: Square } | null;
  moveLog: string[];
  whiteTime: number;
  blackTime: number;
  turnStartedAt?: number;
  drawOfferBy: 0 | 1 | null;
}

const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
const RANKS_DISPLAY = ['8', '7', '6', '5', '4', '3', '2', '1'];

function formatClock(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${m}:${rem.toString().padStart(2, '0')}`;
}

const ChessGame: React.FC<GameComponentProps> = ({ onFinish, pvp }) => {
  const myColor: 'w' | 'b' = pvp.mySeat === 0 ? 'w' : 'b';
  const { state, ready, remoteFinish, commitState } = usePvpState<ChessPvpState>(pvp, () => ({
    fen: new Chess().fen(),
    lastMove: null,
    moveLog: [],
    whiteTime: 180,
    blackTime: 180,
    turnStartedAt: Date.now(),
    drawOfferBy: null,
  }));

  const [selectedSq, setSelectedSq] = useState<Square | null>(null);
  const [localClock, setLocalClock] = useState<{ w: number; b: number }>({ w: 180, b: 180 });
  const finishedRef = useRef(false);
  const prevMoveCountRef = useRef(0);

  const finishOnce = (outcome: 'win' | 'loss' | 'draw', reason: string, details?: string) => {
    if (finishedRef.current) return;
    finishedRef.current = true;
    onFinish({ outcome, reason, details });
  };

  useEffect(() => {
    if (!remoteFinish || finishedRef.current) return;
    if (remoteFinish.winnerId === null) {
      finishOnce('draw', remoteFinish.reason);
    } else if (remoteFinish.winnerId === pvp.myId) {
      finishOnce('win', remoteFinish.reason);
    } else {
      finishOnce('loss', remoteFinish.reason);
    }
  }, [remoteFinish, pvp.myId]);

  useEffect(() => {
    if (!state) return;
    if (state.moveLog.length > prevMoveCountRef.current) {
      sound.move();
      prevMoveCountRef.current = state.moveLog.length;
      setSelectedSq(null);
    }
  }, [state?.moveLog.length]);

  const game = useMemo(() => new Chess(state?.fen), [state?.fen]);
  const board = game.board();
  const turn = game.turn();
  const inCheck = game.inCheck();
  const isMyTurn = ready && turn === myColor && !finishedRef.current;

  // Live blitz countdown anchored to state.turnStartedAt (never bounces on poll!)
  useEffect(() => {
    if (!ready || !state) return;
    const baseStart = state.turnStartedAt || Date.now();
    const tick = () => {
      if (finishedRef.current) return;
      const elapsed = Math.max(0, Math.floor((Date.now() - baseStart) / 1000));
      const wRem = turn === 'w' ? Math.max(0, state.whiteTime - elapsed) : state.whiteTime;
      const bRem = turn === 'b' ? Math.max(0, state.blackTime - elapsed) : state.blackTime;
      setLocalClock({ w: wRem, b: bRem });

      if (turn === 'w' && wRem <= 0) {
        if (myColor === 'w') {
          void commitState(
            { ...state, whiteTime: 0 },
            { winnerSeat: 1, reason: 'White ran out of time (3:00 clock).' }
          );
          finishOnce('loss', 'Time expired on your 3-minute clock.');
        } else if (pvp.isBot) {
          void commitState(
            { ...state, whiteTime: 0 },
            { winnerSeat: 1, reason: 'Time expired on the 3-minute clock.' }
          );
        }
      } else if (turn === 'b' && bRem <= 0) {
        if (myColor === 'b') {
          void commitState(
            { ...state, blackTime: 0 },
            { winnerSeat: 0, reason: 'Black ran out of time (3:00 clock).' }
          );
          finishOnce('loss', 'Time expired on your 3-minute clock.');
        } else if (pvp.isBot) {
          void commitState(
            { ...state, blackTime: 0 },
            { winnerSeat: 0, reason: 'Pit Bot ran out of time (3:00 clock).' }
          );
          finishOnce('win', 'Pit Bot ran out of time!');
        }
      }
    };
    tick();
    const timer = window.setInterval(tick, 250);
    return () => window.clearInterval(timer);
  }, [ready, turn, state?.whiteTime, state?.blackTime, state?.turnStartedAt, myColor]);

  const legalTargets = useMemo(() => {
    if (!selectedSq || !isMyTurn) return new Map<Square, Move>();
    const moves = game.moves({ square: selectedSq, verbose: true });
    const map = new Map<Square, Move>();
    for (const m of moves) {
      if (!map.has(m.to) || m.promotion === 'q') {
        map.set(m.to, m);
      }
    }
    return map;
  }, [game, selectedSq, isMyTurn]);

  // Optional Pit Bot turn (Seat 1 = Black)
  useEffect(() => {
    if (!pvp.isBot || !ready || !state || turn !== 'b' || finishedRef.current) return;
    const t = window.setTimeout(() => {
      if (finishedRef.current) return;
      const inst = new Chess(state.fen);
      const moves = inst.moves({ verbose: true });
      if (moves.length === 0) return;
      const val: Record<string, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 100 };
      moves.sort(
        (a, b) =>
          ((b.captured ? val[b.captured] || 1 : 0) + (b.promotion ? 8 : 0) + (b.san.includes('+') ? 1.5 : 0)) -
          ((a.captured ? val[a.captured] || 1 : 0) + (a.promotion ? 8 : 0) + (a.san.includes('+') ? 1.5 : 0))
      );
      const topSlice = moves.slice(0, Math.min(3, moves.length));
      const pick = moves[0].captured ? moves[0] : topSlice[Math.floor(Math.random() * topSlice.length)];
      const applied = inst.move({ from: pick.from, to: pick.to, promotion: pick.promotion ? 'q' : undefined });
      if (!applied) return;
      sound.move();
      const nextState: ChessPvpState = {
        fen: inst.fen(),
        lastMove: { from: applied.from, to: applied.to },
        moveLog: [...state.moveLog, applied.san],
        whiteTime: localClock.w,
        blackTime: localClock.b,
        drawOfferBy: null,
      };
      if (inst.isGameOver()) {
        if (inst.isCheckmate()) {
          void commitState(nextState, { winnerSeat: 1, reason: 'Checkmate! Pit Bot won.' });
        } else {
          void commitState(nextState, { winnerSeat: 'draw', reason: 'Draw!' });
        }
      } else {
        void commitState(nextState);
      }
    }, 480);
    return () => window.clearTimeout(t);
  }, [pvp.isBot, ready, state, turn]);

  const executeMove = (moveObj: Move) => {
    if (!state || !isMyTurn) return;
    const instance = new Chess(state.fen);
    const applied = instance.move({
      from: moveObj.from,
      to: moveObj.to,
      promotion: moveObj.promotion ? 'q' : undefined,
    });
    if (!applied) return;

    sound.move();
    setSelectedSq(null);

    const nextState: ChessPvpState = {
      fen: instance.fen(),
      lastMove: { from: applied.from, to: applied.to },
      moveLog: [...state.moveLog, applied.san],
      whiteTime: localClock.w,
      blackTime: localClock.b,
      turnStartedAt: Date.now(),
      drawOfferBy: null,
    };

    if (instance.isGameOver()) {
      if (instance.isCheckmate()) {
        const winnerSeat: 0 | 1 = myColor === 'w' ? 0 : 1;
        void commitState(nextState, {
          winnerSeat,
          reason: `Checkmate! ${pvp.myName} won in ${nextState.moveLog.length} plies.`,
        });
        finishOnce('win', `Checkmate! You defeated ${pvp.opponentName}.`, `${nextState.moveLog.length} plies`);
      } else {
        const reason = instance.isStalemate()
          ? 'Draw by stalemate.'
          : instance.isThreefoldRepetition()
          ? 'Draw by threefold repetition.'
          : instance.isInsufficientMaterial()
          ? 'Draw by insufficient material.'
          : 'Draw by 50-move rule.';
        void commitState(nextState, { winnerSeat: 'draw', reason });
        finishOnce('draw', reason);
      }
      return;
    }

    void commitState(nextState);
  };

  const handleSquareClick = (sq: Square) => {
    if (!isMyTurn) return;
    if (selectedSq && legalTargets.has(sq)) {
      executeMove(legalTargets.get(sq)!);
      return;
    }
    const piece = game.get(sq);
    if (piece && piece.color === myColor) {
      sound.click();
      setSelectedSq(sq === selectedSq ? null : sq);
    } else {
      setSelectedSq(null);
    }
  };

  const handleOfferOrAcceptDraw = () => {
    if (!state || finishedRef.current) return;
    sound.click();
    if (state.drawOfferBy !== null && state.drawOfferBy !== pvp.mySeat) {
      void commitState(
        { ...state, drawOfferBy: null },
        { winnerSeat: 'draw', reason: 'Both players agreed to a draw.' }
      );
      finishOnce('draw', 'Both players agreed to a draw.');
    } else {
      void commitState({ ...state, drawOfferBy: pvp.mySeat });
    }
  };

  if (!ready || !state) {
    return (
      <div className="game-surface" style={{ textAlign: 'center', padding: 48, color: 'var(--ink-2)' }}>
        Syncing live 1v1 Chess board with {pvp.opponentName}...
      </div>
    );
  }

  const rowOrder = myColor === 'w' ? [0, 1, 2, 3, 4, 5, 6, 7] : [7, 6, 5, 4, 3, 2, 1, 0];
  const colOrder = myColor === 'w' ? [0, 1, 2, 3, 4, 5, 6, 7] : [7, 6, 5, 4, 3, 2, 1, 0];
  const oppClock = myColor === 'w' ? localClock.b : localClock.w;
  const myClock = myColor === 'w' ? localClock.w : localClock.b;

  return (
    <div className="game-surface">
      <div className="game-status-bar">
        <div className="status-pill">
          <span className={`status-dot ${isMyTurn ? 'turn-player' : 'turn-ai'}`} />
          <span>
            {isMyTurn
              ? inCheck
                ? `Your turn (${myColor === 'w' ? 'White' : 'Black'}) — Check!`
                : `Your turn (${myColor === 'w' ? 'White' : 'Black'})`
              : `Waiting for ${pvp.opponentName}...`}
          </span>
        </div>
        <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
          <div
            className="elo-pill mono"
            style={{
              borderColor: !isMyTurn ? 'var(--accent)' : undefined,
            }}
          >
            {pvp.opponentName} · {formatClock(oppClock)}
          </div>
          <div
            className="elo-pill mono"
            style={{
              borderColor: isMyTurn ? 'var(--accent)' : undefined,
            }}
          >
            You · {formatClock(myClock)}
          </div>
        </div>
      </div>

      <div className="chess-layout-grid">
        <div
          aria-label="Live 1v1 Chessboard"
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
          {rowOrder.map((r, dispR) =>
            colOrder.map((c, dispC) => {
              const piece = board[r][c];
              const sq = `${FILES[c]}${RANKS_DISPLAY[r]}` as Square;
              const isLight = (r + c) % 2 === 0;
              const isSelected = selectedSq === sq;
              const isTarget = legalTargets.has(sq);
              const isLast = state.lastMove && (state.lastMove.from === sq || state.lastMove.to === sq);
              const isKingInCheck = inCheck && piece?.type === 'k' && piece.color === turn;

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
                      (piece && piece.color === myColor && isMyTurn) || isTarget
                        ? 'pointer'
                        : 'default',
                    boxShadow: isSelected ? 'inset 0 0 0 2.5px #16794B' : undefined,
                    transition: 'background 0.12s ease',
                  }}
                >
                  {dispC === 0 && (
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
                  {dispR === 7 && (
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

        <div
          style={{
            background: 'var(--surface-subtle)',
            border: '1px solid var(--border)',
            borderRadius: 12,
            padding: 18,
          }}
        >
          <div style={{ fontWeight: 700, fontSize: '0.9rem', marginBottom: 10 }}>
            Live 1v1 Move List · 3:00 Blitz
          </div>
          <div
            className="mono"
            style={{
              maxHeight: 300,
              overflowY: 'auto',
              display: 'grid',
              gridTemplateColumns: '1fr 1fr',
              gap: '5px 12px',
              fontSize: '0.82rem',
              color: 'var(--ink-2)',
            }}
          >
            {state.moveLog.length === 0 ? (
              <span style={{ color: 'var(--ink-3)', gridColumn: '1 / -1', fontFamily: 'var(--font-sans)' }}>
                {isMyTurn ? 'Make your opening move.' : `Waiting for ${pvp.opponentName} to open.`}
              </span>
            ) : (
              state.moveLog.map((san, idx) => (
                <div key={`${san}-${idx}`}>
                  {idx % 2 === 0 ? `${Math.floor(idx / 2) + 1}. ` : ''}
                  <strong style={{ color: 'var(--ink)' }}>{san}</strong>
                </div>
              ))
            )}
          </div>
          <div style={{ marginTop: 18, paddingTop: 14, borderTop: '1px solid var(--border)' }}>
            {state.drawOfferBy !== null && state.drawOfferBy !== pvp.mySeat ? (
              <button type="button" className="btn btn-primary btn-sm" onClick={handleOfferOrAcceptDraw}>
                Accept Draw Offer
              </button>
            ) : (
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                disabled={state.drawOfferBy === pvp.mySeat}
                onClick={handleOfferOrAcceptDraw}
              >
                {state.drawOfferBy === pvp.mySeat ? 'Draw Offered...' : 'Offer Draw'}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

export const chessModule = defineGameModule({
  id: 'chess',
  title: 'Chess Blitz',
  subtitle: '8×8 Live 1v1 · 3:00 Clock',
  category: 'Strategy',
  icon: '♞',
  accent: '#111111',
  estimatedTime: '2–5 min',
  description: 'Real-time 1v1 8×8 blitz chess with crisp Staunton pieces and a strict 3-minute countdown clock.',
  Component: ChessGame,
});
