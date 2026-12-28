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
    sentence: 'Checkmate the opponent king or win on the strict 3:00 countdown clock.',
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
    sentence: '8×8 minefield (14 mines) generated AFTER click #1 so your first click is always safe. Simultaneous bomb = Draw.',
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
  uno: {
    sentence: 'Match the active color or number. In 1v1, Skip, Reverse, +2, and Wild +4 give you another turn — call UNO at 1 card!',
    diagram: (
      <svg viewBox="0 0 120 34" width="120" height="34" aria-hidden="true">
        <rect x="6" y="3" width="24" height="28" rx="4" fill="#DC2626" stroke="#F87171" />
        <text x="12" y="21" fill="#FFF" fontSize="11" fontWeight="800">+2</text>
        <rect x="36" y="3" width="24" height="28" rx="4" fill="#2563EB" stroke="#60A5FA" />
        <text x="43" y="21" fill="#FFF" fontSize="11" fontWeight="800">⇄</text>
        <rect x="66" y="3" width="24" height="28" rx="4" fill="#16A34A" stroke="#4ADE80" />
        <text x="73" y="21" fill="#FFF" fontSize="11" fontWeight="800">7</text>
        <text x="95" y="21" fill="#FACC15" fontSize="9" fontWeight="800">UNO!</text>
      </svg>
    ),
  },
  blackjack: {
    sentence: 'Dealer Hits Soft 17 (H17). Natural Blackjack beats 21. Outscore your rival & beat the Dealer — first to 3 wins (1× Double = 2 pts).',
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
  armwrestle: {
    sentence: 'Hit SPACE or click inside the shared circular skill check: Medium Green = +5 pts, inner Gold = +12 pts. First to 50 pts wins the round (Bo5).',
    diagram: (
      <svg viewBox="0 0 120 34" width="120" height="34" aria-hidden="true">
        <circle cx="20" cy="17" r="12" fill="none" stroke="#2A2D38" strokeWidth="4" />
        <path d="M 28 8 A 12 12 0 0 1 31 22" fill="none" stroke="#84CC16" strokeWidth="4" />
        <path d="M 31 14 A 12 12 0 0 1 31 19" fill="none" stroke="#FFE600" strokeWidth="5" />
        <line x1="20" y1="17" x2="31" y2="16" stroke="#FFF" strokeWidth="2" />
        <text x="42" y="21" fill="#FFE600" fontSize="11" fontWeight="800">+12 · 50 pts</text>
      </svg>
    ),
  },
};
