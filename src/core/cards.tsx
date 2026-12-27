import React from 'react';

export type Suit = 'S' | 'H' | 'D' | 'C';
export type Rank = 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12 | 13 | 14; // 11=J, 12=Q, 13=K, 14=A

export interface PlayingCard {
  id: string;
  suit: Suit;
  rank: Rank;
}

export const SUITS: Suit[] = ['S', 'H', 'D', 'C'];
export const RANKS: Rank[] = [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14];

export const SUIT_SYMBOL: Record<Suit, string> = {
  S: '♠',
  H: '♥',
  D: '♦',
  C: '♣',
};

export function isRedSuit(suit: Suit): boolean {
  return suit === 'H' || suit === 'D';
}

export function rankLabel(rank: Rank): string {
  if (rank === 14) return 'A';
  if (rank === 13) return 'K';
  if (rank === 12) return 'Q';
  if (rank === 11) return 'J';
  return String(rank);
}

export function createDeck(shuffle = true): PlayingCard[] {
  const deck: PlayingCard[] = [];
  for (const suit of SUITS) {
    for (const rank of RANKS) {
      deck.push({
        id: `${rank}${suit}-${Math.random().toString(36).slice(2, 6)}`,
        suit,
        rank,
      });
    }
  }
  return shuffle ? shuffleCards(deck) : deck;
}

export function shuffleCards<T>(items: T[]): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

interface CardViewProps {
  card?: PlayingCard;
  hidden?: boolean;
  selected?: boolean;
  selectable?: boolean;
  small?: boolean;
  onClick?: () => void;
}

export const CardView: React.FC<CardViewProps> = ({
  card,
  hidden = false,
  selected = false,
  selectable = false,
  small = false,
  onClick,
}) => {
  if (hidden || !card) {
    return (
      <div
        className={`playing-card card-back ${small ? 'sm' : ''}`}
        aria-label="Face down card"
      >
        <span style={{ fontSize: small ? '1rem' : '1.4rem' }}>✦</span>
      </div>
    );
  }

  const red = isRedSuit(card.suit);
  const label = rankLabel(card.rank);
  const symbol = SUIT_SYMBOL[card.suit];

  const classes = [
    'playing-card',
    red ? 'red' : '',
    small ? 'sm' : '',
    selectable ? 'selectable' : '',
    selected ? 'selected' : '',
  ]
    .filter(Boolean)
    .join(' ');

  if (selectable && onClick) {
    return (
      <button
        type="button"
        className={classes}
        onClick={onClick}
        aria-pressed={selected}
        aria-label={`${label} of ${card.suit}`}
      >
        <div className="card-corner">
          <span>{label}</span>
          <span>{symbol}</span>
        </div>
        <div className="card-center-suit">{symbol}</div>
        <div
          className="card-corner"
          style={{ alignSelf: 'flex-end', transform: 'rotate(180deg)' }}
        >
          <span>{label}</span>
          <span>{symbol}</span>
        </div>
      </button>
    );
  }

  return (
    <div className={classes} aria-label={`${label} of ${card.suit}`}>
      <div className="card-corner">
        <span>{label}</span>
        <span>{symbol}</span>
      </div>
      <div className="card-center-suit">{symbol}</div>
      <div
        className="card-corner"
        style={{ alignSelf: 'flex-end', transform: 'rotate(180deg)' }}
      >
        <span>{label}</span>
        <span>{symbol}</span>
      </div>
    </div>
  );
};
