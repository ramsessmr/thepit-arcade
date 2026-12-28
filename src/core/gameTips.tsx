import React from 'react';

export interface GameQuickTip {
  sentence: string;
  diagram: React.ReactNode;
}

export const GAME_QUICK_TIPS: Record<string, GameQuickTip> = {
  othello: {
    sentence: "Flip your opponent's discs trapped between yours. Most discs at the end wins.",
    diagram: (
      <svg viewBox="0 0 120 34" width="120" height="34" aria-hidden="true">
        <rect x="2" y="2" width="116" height="30" rx="6" fill="#182D24" stroke="#2B4C3D" />
        <circle cx="18" cy="17" r="9" fill="#10B981" />
        <circle cx="40" cy="17" r="9" fill="#F4F4F6" />
        <circle cx="62" cy="17" r="9" fill="#10B981" />
        <text x="77" y="21" fill="#C6F135" fontSize="12" fontWeight="800">→</text>
        <circle cx="100" cy="17" r="9" fill="#10B981" />
      </svg>
    ),
  },
  chess: {
    sentence: 'Checkmate the opponent king or win on the 3+2 blitz clock.',
    diagram: (
      <svg viewBox="0 0 120 34" width="120" height="34" aria-hidden="true">
        <rect x="2" y="2" width="28" height="30" rx="4" fill="#EFECE4" />
        <rect x="30" y="2" width="28" height="30" rx="4" fill="#B5A287" />
        <rect x="58" y="2" width="28" height="30" rx="4" fill="#EFECE4" />
        <rect x="86" y="2" width="32" height="30" rx="4" fill="#E89B9B" />
        <text x="10" y="22" fontSize="16" fill="#111">♞</text>
        <text x="95" y="22" fontSize="16" fill="#111">♚</text>
        <path d="M26 17 L86 17" stroke="#16794B" strokeWidth="2" strokeDasharray="3 2" />
      </svg>
    ),
  },
  checkers: {
    sentence: 'Move diagonally, captures are mandatory, and crown Kings on the back row.',
    diagram: (
      <svg viewBox="0 0 120 34" width="120" height="34" aria-hidden="true">
        <rect x="2" y="2" width="116" height="30" rx="6" fill="#23232B" stroke="#3A3A44" />
        <circle cx="24" cy="22" r="8" fill="#E55336" />
        <circle cx="56" cy="17" r="8" fill="#E7E5E0" opacity="0.55" />
        <path d="M32 18 Q56 2 84 13" fill="none" stroke="#34D399" strokeWidth="2" />
        <circle cx="92" cy="14" r="8" fill="#E55336" stroke="#34D399" strokeWidth="1.5" />
      </svg>
    ),
  },
  connect4: {
    sentence: 'Drop discs into columns to connect 4 in a row. Best of 3 rounds wins.',
    diagram: (
      <svg viewBox="0 0 120 34" width="120" height="34" aria-hidden="true">
        <rect x="2" y="2" width="116" height="30" rx="6" fill="#1C1C23" stroke="#30303B" />
        <circle cx="22" cy="17" r="8" fill="#E55336" />
        <circle cx="46" cy="17" r="8" fill="#E55336" />
        <circle cx="70" cy="17" r="8" fill="#E55336" />
        <circle cx="94" cy="17" r="8" fill="#E55336" stroke="#34D399" strokeWidth="2" />
      </svg>
    ),
  },
  minesweeper: {
    sentence: 'Same 6×6 minefield, 1 synced move each. Hit a mine alone and you lose; both hit = Draw.',
    diagram: (
      <svg viewBox="0 0 120 34" width="120" height="34" aria-hidden="true">
        <rect x="4" y="4" width="26" height="26" rx="5" fill="#121216" stroke="#353542" />
        <text x="13" y="22" fill="#60A5FA" fontSize="13" fontWeight="800">1</text>
        <rect x="34" y="4" width="26" height="26" rx="5" fill="#121216" stroke="#353542" />
        <text x="43" y="22" fill="#34D399" fontSize="13" fontWeight="800">2</text>
        <rect x="64" y="4" width="26" height="26" rx="5" fill="rgba(248,113,113,0.22)" stroke="#F87171" />
        <text x="70" y="22" fontSize="13">💣</text>
        <text x="97" y="21" fill="#A1A1AA" fontSize="10" fontWeight="700">1v1</text>
      </svg>
    ),
  },
  backgammon: {
    sentence: 'Roll dice, race all 15 checkers into your home quadrant, and bear them off first.',
    diagram: (
      <svg viewBox="0 0 120 34" width="120" height="34" aria-hidden="true">
        <rect x="2" y="2" width="116" height="30" rx="6" fill="#1A1917" stroke="#2F2D28" />
        <polygon points="10,4 28,4 19,28" fill="#5C4B3B" />
        <polygon points="34,4 52,4 43,28" fill="#35322F" />
        <circle cx="19" cy="11" r="6" fill="#FFFFFF" />
        <rect x="68" y="8" width="18" height="18" rx="4" fill="#FFF" />
        <text x="73" y="21" fill="#111" fontSize="11" fontWeight="800">6</text>
        <rect x="92" y="8" width="18" height="18" rx="4" fill="#FFF" />
        <text x="97" y="21" fill="#111" fontSize="11" fontWeight="800">5</text>
      </svg>
    ),
  },
  rummy: {
    sentence: 'Arrange 14 tiles into valid runs (3+ same color) or sets (3–4 same number) and Close Board.',
    diagram: (
      <svg viewBox="0 0 120 34" width="120" height="34" aria-hidden="true">
        {[
          { x: 4, n: '4', c: '#2563EB' },
          { x: 30, n: '5', c: '#2563EB' },
          { x: 56, n: '6', c: '#2563EB' },
          { x: 90, n: '★', c: '#B45309' },
        ].map((t) => (
          <g key={t.x}>
            <rect x={t.x} y="3" width="22" height="28" rx="4" fill="#FAF8F3" stroke="#34D399" strokeWidth="1.2" />
            <text x={t.x + 7} y="21" fill={t.c} fontSize="12" fontWeight="800">{t.n}</text>
          </g>
        ))}
      </svg>
    ),
  },
  blackjack: {
    sentence: 'Beat the shared Dealer (<=21) and outscore your rival. First to 3 hand wins takes the match (1× Double = 2 pts).',
    diagram: (
      <svg viewBox="0 0 120 34" width="120" height="34" aria-hidden="true">
        <rect x="4" y="3" width="22" height="28" rx="4" fill="#FAF8F3" />
        <text x="8" y="21" fill="#111" fontSize="11" fontWeight="800">A♠</text>
        <rect x="22" y="3" width="22" height="28" rx="4" fill="#FAF8F3" stroke="#10B981" strokeWidth="1.2" />
        <text x="26" y="21" fill="#DC2626" fontSize="11" fontWeight="800">10</text>
        <text x="52" y="21" fill="#C6F135" fontSize="11" fontWeight="800">21 · 2x</text>
      </svg>
    ),
  },
};
