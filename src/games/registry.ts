import type { GameModule } from '../core/types';
import { chessModule } from './chess/ChessGame';
import { backgammonModule } from './backgammon/BackgammonGame';
import { rummyModule } from './rummy/RummyGame';
import { blackjackModule } from './blackjack/BlackjackGame';
import { checkersModule } from './checkers/CheckersGame';
import { othelloModule } from './othello/OthelloGame';
import { connect4Module } from './connect4/Connect4Game';
import { minesweeperModule } from './minesweeper/MinesweeperGame';

export const GAMES: GameModule[] = [
  chessModule,
  backgammonModule,
  rummyModule,
  blackjackModule,
  checkersModule,
  othelloModule,
  connect4Module,
  minesweeperModule,
];

export function getGameById(id: string): GameModule | undefined {
  return GAMES.find((g) => g.id === id);
}

export function pickRandomGame(excludeId?: string): GameModule {
  const pool = excludeId && GAMES.length > 1 ? GAMES.filter((g) => g.id !== excludeId) : GAMES;
  return pool[Math.floor(Math.random() * pool.length)];
}
