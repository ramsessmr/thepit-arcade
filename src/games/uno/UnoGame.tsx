import React, { useEffect, useRef, useState } from 'react';
import { shuffleCards } from '../../core/cards';
import { defineGameModule, type GameComponentProps } from '../../core/types';
import { usePvpState } from '../../core/pvp';
import { sound } from '../../core/sound';

export type UnoColor = 'red' | 'yellow' | 'green' | 'blue';
export type UnoValue =
  | '0'
  | '1'
  | '2'
  | '3'
  | '4'
  | '5'
  | '6'
  | '7'
  | '8'
  | '9'
  | 'skip'
  | 'reverse'
  | 'draw2'
  | 'wild'
  | 'wild4';

export interface UnoCard {
  id: string;
  color: UnoColor | 'wild';
  value: UnoValue;
}

interface UnoPvpState extends Record<string, unknown> {
  hands: [UnoCard[], UnoCard[]];
  deck: UnoCard[];
  discardPile: UnoCard[];
  activeColor: UnoColor;
  turnSeat: 0 | 1;
  unoSafe: [boolean, boolean]; // true if player called UNO when at 1 card
  unoGraceUntil?: [number, number]; // timestamp (ms) until which Catch UNO is locked (3s grace)
  hasDrawnThisTurn: boolean;
  statusMsg: string;
}

const UNO_CATCH_GRACE_MS = 3000;

const UNO_COLORS: UnoColor[] = ['red', 'yellow', 'green', 'blue'];

const UNO_NEON: Record<
  UnoColor,
  { stroke: string; glow: string; bgTint: string; label: string }
> = {
  red: {
    stroke: '#FF3B5C',
    glow: 'rgba(255, 59, 92, 0.5)',
    bgTint: 'rgba(255, 59, 92, 0.14)',
    label: 'Red',
  },
  blue: {
    stroke: '#38A3FF',
    glow: 'rgba(56, 163, 255, 0.5)',
    bgTint: 'rgba(56, 163, 255, 0.14)',
    label: 'Blue',
  },
  green: {
    stroke: '#22E568',
    glow: 'rgba(34, 229, 104, 0.5)',
    bgTint: 'rgba(34, 229, 104, 0.14)',
    label: 'Green',
  },
  yellow: {
    stroke: '#FFE600',
    glow: 'rgba(255, 230, 0, 0.52)',
    bgTint: 'rgba(255, 230, 0, 0.14)',
    label: 'Yellow',
  },
};

function createUnoDeck(): UnoCard[] {
  const deck: UnoCard[] = [];
  let seq = 0;
  for (const color of UNO_COLORS) {
    deck.push({ id: `u-${seq++}`, color, value: '0' });
    const doubled: UnoValue[] = [
      '1',
      '2',
      '3',
      '4',
      '5',
      '6',
      '7',
      '8',
      '9',
      'skip',
      'reverse',
      'draw2',
    ];
    for (let copy = 0; copy < 2; copy++) {
      for (const value of doubled) {
        deck.push({ id: `u-${seq++}`, color, value });
      }
    }
  }
  for (let i = 0; i < 4; i++) {
    deck.push({ id: `u-${seq++}`, color: 'wild', value: 'wild' });
    deck.push({ id: `u-${seq++}`, color: 'wild', value: 'wild4' });
  }
  return shuffleCards(deck);
}

function cardCornerLabel(v: UnoValue): string {
  if (v === 'skip') return '⊘';
  if (v === 'reverse') return '⇄';
  if (v === 'draw2') return '+2';
  if (v === 'wild') return '✦';
  if (v === 'wild4') return '+4';
  return v;
}

function cardHumanValue(v: UnoValue): string {
  if (v === 'skip') return 'Skip';
  if (v === 'reverse') return 'Reverse';
  if (v === 'draw2') return '+2';
  if (v === 'wild') return 'Wild';
  if (v === 'wild4') return '+4';
  return v;
}

function canPlayUnoCard(
  card: UnoCard,
  topCard: UnoCard,
  activeColor: UnoColor
): boolean {
  if (card.color === 'wild') return true;
  if (card.color === activeColor) return true;
  if (card.value === topCard.value) return true;
  return false;
}

function drawFromDeck(
  deck: UnoCard[],
  discardPile: UnoCard[],
  count: number
): { drawn: UnoCard[]; nextDeck: UnoCard[]; nextDiscard: UnoCard[] } {
  let workingDeck = [...deck];
  let workingDiscard = [...discardPile];
  const drawn: UnoCard[] = [];

  for (let i = 0; i < count; i++) {
    if (workingDeck.length === 0 && workingDiscard.length > 1) {
      const top = workingDiscard[workingDiscard.length - 1];
      workingDeck = shuffleCards(workingDiscard.slice(0, -1));
      workingDiscard = [top];
    }
    if (workingDeck.length > 0) {
      drawn.push(workingDeck.pop()!);
    }
  }

  return { drawn, nextDeck: workingDeck, nextDiscard: workingDiscard };
}

function createInitialUnoState(): UnoPvpState {
  const deck = createUnoDeck();
  const h0 = deck.splice(0, 7);
  const h1 = deck.splice(0, 7);

  // Official rule: first flipped discard card must be a number card (0–9)
  let starterIdx = deck.findIndex(
    (c) =>
      c.color !== 'wild' && !['skip', 'reverse', 'draw2'].includes(c.value)
  );
  if (starterIdx < 0) starterIdx = 0;
  const [starter] = deck.splice(starterIdx, 1);

  return {
    hands: [h0, h1],
    deck,
    discardPile: [starter],
    activeColor: starter.color === 'wild' ? 'red' : starter.color,
    turnSeat: 0,
    unoSafe: [false, false],
    hasDrawnThisTurn: false,
    statusMsg: '',
  };
}

/** Neon-outlined ThePit UNO Card Back (with concentric arcs & emblem) */
const UnoCardBack: React.FC<{
  size?: 'sm' | 'md';
  className?: string;
  style?: React.CSSProperties;
}> = ({ size = 'md', className = '', style }) => {
  const w = size === 'sm' ? 62 : 94;
  const h = size === 'sm' ? 92 : 138;
  return (
    <div
      className={`uno-neon-back ${className}`}
      style={{
        width: w,
        height: h,
        ...style,
      }}
    >
      <svg
        viewBox="0 0 100 146"
        className="uno-back-lines"
        aria-hidden="true"
      >
        <circle
          cx="50"
          cy="73"
          r="46"
          fill="none"
          stroke="rgba(200, 255, 46, 0.24)"
          strokeWidth="1.2"
        />
        <circle
          cx="50"
          cy="73"
          r="30"
          fill="none"
          stroke="rgba(200, 255, 46, 0.32)"
          strokeWidth="1.2"
        />
        <path
          d="M 12 24 Q 50 4 88 24"
          fill="none"
          stroke="rgba(200, 255, 46, 0.28)"
          strokeWidth="1.2"
        />
        <path
          d="M 12 122 Q 50 142 88 122"
          fill="none"
          stroke="rgba(200, 255, 46, 0.28)"
          strokeWidth="1.2"
        />
      </svg>
      <div
        className="uno-back-medallion"
        style={{
          width: size === 'sm' ? 32 : 44,
          height: size === 'sm' ? 32 : 44,
        }}
      >
        <img src="/thepit-logo.jpg" alt="" />
      </div>
    </div>
  );
};

/** Crisp center graphic inside a Neon UNO face card */
const UnoCenterGraphic: React.FC<{ card: UnoCard; stroke: string }> = ({
  card,
  stroke,
}) => {
  if (card.value === 'draw2') {
    return (
      <svg viewBox="0 0 64 64" className="uno-center-svg" aria-hidden="true">
        <rect
          x="16"
          y="20"
          width="22"
          height="32"
          rx="4"
          fill={stroke}
          opacity="0.72"
        />
        <rect
          x="26"
          y="12"
          width="22"
          height="32"
          rx="4"
          fill={stroke}
          stroke="#111319"
          strokeWidth="2.5"
        />
      </svg>
    );
  }
  if (card.value === 'skip') {
    return (
      <svg viewBox="0 0 64 64" className="uno-center-svg" aria-hidden="true">
        <circle
          cx="32"
          cy="32"
          r="20"
          fill="none"
          stroke={stroke}
          strokeWidth="6"
        />
        <line
          x1="18"
          y1="46"
          x2="46"
          y2="18"
          stroke={stroke}
          strokeWidth="6"
          strokeLinecap="round"
        />
      </svg>
    );
  }
  if (card.value === 'reverse') {
    return (
      <svg viewBox="0 0 64 64" className="uno-center-svg" aria-hidden="true">
        <path
          d="M 20 26 L 38 14 L 38 22 L 48 22 L 42 30 L 20 30 Z"
          fill={stroke}
        />
        <path
          d="M 44 38 L 26 50 L 26 42 L 16 42 L 22 34 L 44 34 Z"
          fill={stroke}
        />
      </svg>
    );
  }
  if (card.value === 'wild' || card.value === 'wild4') {
    return (
      <div className="uno-wild-wheel-wrap">
        <svg viewBox="0 0 64 64" className="uno-center-svg" aria-hidden="true">
          <path d="M32 32 L32 8 A24 24 0 0 1 56 32 Z" fill="#FF3B5C" />
          <path d="M32 32 L56 32 A24 24 0 0 1 32 56 Z" fill="#FFE600" />
          <path d="M32 32 L32 56 A24 24 0 0 1 8 32 Z" fill="#22E568" />
          <path d="M32 32 L8 32 A24 24 0 0 1 32 8 Z" fill="#38A3FF" />
          <circle cx="32" cy="32" r="11" fill="#111319" />
          <text
            x="32"
            y="37"
            textAnchor="middle"
            fill="#FFFFFF"
            fontSize={card.value === 'wild4' ? '13' : '18'}
            fontWeight="900"
          >
            {card.value === 'wild4' ? '+4' : '+'}
          </text>
        </svg>
      </div>
    );
  }
  return (
    <span className="uno-center-num" style={{ color: stroke }}>
      {card.value}
    </span>
  );
};

/** Neon-Outlined Dark UNO Face Card */
export const UnoFaceCard: React.FC<{
  card: UnoCard;
  size?: 'hand' | 'discard';
  playable?: boolean;
  dimmed?: boolean;
  onClick?: () => void;
  style?: React.CSSProperties;
}> = ({ card, size = 'hand', playable, dimmed, onClick, style }) => {
  const isWild = card.color === 'wild';
  const stroke = card.color === 'wild' ? '#F4F4F8' : UNO_NEON[card.color].stroke;
  const glow =
    card.color === 'wild'
      ? 'rgba(244, 244, 248, 0.35)'
      : UNO_NEON[card.color].glow;
  const corner = cardCornerLabel(card.value);

  const cardStyle: React.CSSProperties = {
    borderColor: stroke,
    boxShadow:
      size === 'discard' || playable
        ? `0 0 18px ${glow}, inset 0 0 10px ${glow}`
        : `0 6px 16px rgba(0, 0, 0, 0.55)`,
    ...style,
  };

  const inner = (
    <>
      {/* Classic tilted neon oval ring */}
      <svg
        viewBox="0 0 100 148"
        className="uno-oval-svg"
        aria-hidden="true"
      >
        <ellipse
          cx="50"
          cy="74"
          rx="36"
          ry="58"
          transform="rotate(24 50 74)"
          fill="none"
          stroke={stroke}
          strokeWidth="2.4"
          opacity={isWild ? 0.72 : 0.85}
        />
      </svg>

      {/* Top-Left Corner */}
      <span className="uno-corner uno-corner-tl" style={{ color: stroke }}>
        {isWild && card.value === 'wild' ? (
          <span className="uno-mini-wheel" />
        ) : (
          corner
        )}
      </span>

      {/* Center Symbol / Number */}
      <div className="uno-center-slot">
        <UnoCenterGraphic card={card} stroke={stroke} />
      </div>

      {/* Bottom-Right Corner (Inverted) */}
      <span className="uno-corner uno-corner-br" style={{ color: stroke }}>
        {isWild && card.value === 'wild' ? (
          <span className="uno-mini-wheel" />
        ) : (
          corner
        )}
      </span>
    </>
  );

  const classes = [
    'uno-neon-card',
    size === 'discard' ? 'uno-neon-card-discard' : 'uno-neon-card-hand',
    playable ? 'is-playable' : '',
    dimmed ? 'is-dimmed' : '',
  ]
    .filter(Boolean)
    .join(' ');

  if (!onClick) {
    return (
      <div className={classes} style={cardStyle}>
        {inner}
      </div>
    );
  }

  return (
    <button
      type="button"
      className={classes}
      disabled={!playable}
      onClick={onClick}
      style={cardStyle}
      aria-label={`${card.color} ${card.value}`}
    >
      {inner}
    </button>
  );
};

/** 4-Segment Active Color Ring next to the Discard Pile */
export const ActiveColorRing: React.FC<{ activeColor: UnoColor }> = ({
  activeColor,
}) => {
  const segs: { color: UnoColor; d: string }[] = [
    { color: 'red', d: 'M 22 4 A 18 18 0 0 1 40 22' },
    { color: 'yellow', d: 'M 40 22 A 18 18 0 0 1 22 40' },
    { color: 'green', d: 'M 22 40 A 18 18 0 0 1 4 22' },
    { color: 'blue', d: 'M 4 22 A 18 18 0 0 1 22 4' },
  ];
  const activeMeta = UNO_NEON[activeColor];
  return (
    <div className="uno-color-ring-box" title={`Active color: ${activeMeta.label}`}>
      <svg viewBox="0 0 44 44" width="38" height="38" aria-hidden="true">
        {segs.map((s) => {
          const isActive = s.color === activeColor;
          return (
            <path
              key={s.color}
              d={s.d}
              fill="none"
              stroke={UNO_NEON[s.color].stroke}
              strokeWidth={isActive ? 6.5 : 4.2}
              strokeLinecap="round"
              opacity={isActive ? 1 : 0.28}
              style={
                isActive
                  ? { filter: `drop-shadow(0 0 5px ${UNO_NEON[s.color].stroke})` }
                  : undefined
              }
            />
          );
        })}
      </svg>
      <span
        className="uno-color-ring-label"
        style={{ color: activeMeta.stroke }}
      >
        {activeMeta.label.toUpperCase()}
      </span>
    </div>
  );
};

const UnoGame: React.FC<GameComponentProps> = ({ onFinish, pvp }) => {
  const { state, ready, remoteFinish, commitState } =
    usePvpState<UnoPvpState>(pvp, createInitialUnoState);

  const [pendingWildCard, setPendingWildCard] = useState<UnoCard | null>(null);
  const [turnSecLeft, setTurnSecLeft] = useState(15);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const finishedRef = useRef(false);
  const timeoutKeyRef = useRef('');

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 300);
    return () => window.clearInterval(id);
  }, []);

  const mySeat = pvp.mySeat;
  const oppSeat: 0 | 1 = mySeat === 0 ? 1 : 0;

  const finishOnce = (outcome: 'win' | 'loss' | 'draw', reason: string) => {
    if (finishedRef.current) return;
    finishedRef.current = true;
    onFinish({ outcome, reason });
  };

  useEffect(() => {
    if (!remoteFinish || finishedRef.current) return;
    if (remoteFinish.winnerId === null) finishOnce('draw', remoteFinish.reason);
    else if (remoteFinish.winnerId === pvp.myId)
      finishOnce('win', remoteFinish.reason);
    else finishOnce('loss', remoteFinish.reason);
  }, [remoteFinish, pvp.myId]);

  const applyPlayCard = (
    curState: UnoPvpState,
    actorSeat: 0 | 1,
    card: UnoCard,
    chosenColor?: UnoColor
  ) => {
    const otherSeat: 0 | 1 = actorSeat === 0 ? 1 : 0;
    const actorName = actorSeat === mySeat ? pvp.myName : pvp.opponentName;
    const otherName = otherSeat === mySeat ? pvp.myName : pvp.opponentName;

    const actorHand = curState.hands[actorSeat].filter((c) => c.id !== card.id);
    let otherHand = [...curState.hands[otherSeat]];
    let workingDeck = [...curState.deck];
    let workingDiscard = [...curState.discardPile, card];
    const nextColor: UnoColor =
      card.color === 'wild' ? chosenColor || 'red' : card.color;

    const nextUnoSafe: [boolean, boolean] = [...curState.unoSafe] as [
      boolean,
      boolean,
    ];
    if (actorHand.length !== 1) nextUnoSafe[actorSeat] = false;

    // Immediate win when hand hits 0
    if (actorHand.length === 0) {
      const nextHands: [UnoCard[], UnoCard[]] =
        actorSeat === 0 ? [actorHand, otherHand] : [otherHand, actorHand];
      const reason = `${actorName} played their final card and won UNO!`;
      void commitState(
        {
          ...curState,
          hands: nextHands,
          deck: workingDeck,
          discardPile: workingDiscard,
          activeColor: nextColor,
          hasDrawnThisTurn: false,
          statusMsg: reason,
        },
        { winnerSeat: actorSeat, reason }
      );
      if (actorSeat === mySeat) finishOnce('win', reason);
      return;
    }

    // Official 2-player action rules: Skip, Reverse, +2, Wild +4 let actor go again
    let nextTurnSeat: 0 | 1 = otherSeat;
    let msg = '';

    if (card.value === 'skip' || card.value === 'reverse') {
      nextTurnSeat = actorSeat;
      msg = `${actorName} played ${card.value === 'reverse' ? 'Reverse' : 'Skip'} — goes again!`;
    } else if (card.value === 'draw2') {
      const res = drawFromDeck(workingDeck, workingDiscard, 2);
      otherHand = [...otherHand, ...res.drawn];
      workingDeck = res.nextDeck;
      workingDiscard = res.nextDiscard;
      nextUnoSafe[otherSeat] = false;
      nextTurnSeat = actorSeat;
      msg = `${actorName} hit ${otherName} with +2 — goes again!`;
    } else if (card.value === 'wild4') {
      const res = drawFromDeck(workingDeck, workingDiscard, 4);
      otherHand = [...otherHand, ...res.drawn];
      workingDeck = res.nextDeck;
      workingDiscard = res.nextDiscard;
      nextUnoSafe[otherSeat] = false;
      nextTurnSeat = actorSeat;
      msg = `${actorName} played Wild +4 (${UNO_NEON[nextColor].label}) — goes again!`;
    }

    const nextHands: [UnoCard[], UnoCard[]] =
      actorSeat === 0 ? [actorHand, otherHand] : [otherHand, actorHand];

    const nextGrace: [number, number] = [
      curState.unoGraceUntil?.[0] ?? 0,
      curState.unoGraceUntil?.[1] ?? 0,
    ];
    if (actorHand.length === 1 && !nextUnoSafe[actorSeat]) {
      nextGrace[actorSeat] = Date.now() + UNO_CATCH_GRACE_MS;
    } else if (actorHand.length !== 1) {
      nextGrace[actorSeat] = 0;
    }
    if (otherHand.length !== 1) {
      nextGrace[otherSeat] = 0;
    }

    void commitState({
      hands: nextHands,
      deck: workingDeck,
      discardPile: workingDiscard,
      activeColor: nextColor,
      turnSeat: nextTurnSeat,
      unoSafe: nextUnoSafe,
      unoGraceUntil: nextGrace,
      hasDrawnThisTurn: false,
      statusMsg: msg,
    });
  };

  // Optional Pit Bot turn (Seat 1)
  useEffect(() => {
    if (
      !pvp.isBot ||
      !ready ||
      !state ||
      state.turnSeat !== 1 ||
      finishedRef.current
    )
      return;
    const t = window.setTimeout(() => {
      if (finishedRef.current) return;
      const top = state.discardPile[state.discardPile.length - 1];
      const botHand = state.hands[1];
      const playable = botHand.filter((c) =>
        canPlayUnoCard(c, top, state.activeColor)
      );

      if (playable.length > 0) {
        playable.sort(
          (a, b) => (a.color === 'wild' ? 1 : 0) - (b.color === 'wild' ? 1 : 0)
        );
        const pick = playable[0];
        let bestColor: UnoColor = 'red';
        if (pick.color === 'wild') {
          const counts: Record<UnoColor, number> = {
            red: 0,
            yellow: 0,
            green: 0,
            blue: 0,
          };
          for (const c of botHand) if (c.color !== 'wild') counts[c.color]++;
          bestColor = [...UNO_COLORS].sort(
            (a, b) => counts[b] - counts[a]
          )[0];
        }
        sound.card();
        const botState: UnoPvpState =
          botHand.length === 2
            ? { ...state, unoSafe: [state.unoSafe[0], true] }
            : state;
        applyPlayCard(botState, 1, pick, bestColor);
      } else {
        const res = drawFromDeck(state.deck, state.discardPile, 1);
        const drawnCard = res.drawn[0];
        const nextBotHand = drawnCard ? [...botHand, drawnCard] : botHand;
        sound.card();
        if (drawnCard && canPlayUnoCard(drawnCard, top, state.activeColor)) {
          const midState: UnoPvpState = {
            ...state,
            hands: [state.hands[0], nextBotHand],
            deck: res.nextDeck,
            discardPile: res.nextDiscard,
          };
          applyPlayCard(midState, 1, drawnCard, 'blue');
        } else {
          void commitState({
            ...state,
            hands: [state.hands[0], nextBotHand],
            deck: res.nextDeck,
            discardPile: res.nextDiscard,
            turnSeat: 0,
            hasDrawnThisTurn: false,
            statusMsg: 'Pit Bot drew a card and passed.',
          });
        }
      }
    }, 680);
    return () => window.clearTimeout(t);
  }, [pvp.isBot, ready, state]);

  // 15-second per-turn countdown (at 0s: auto-draw 1 card and pass turn)
  useEffect(() => {
    setTurnSecLeft(15);
    if (!ready || !state || finishedRef.current) return;
    const isMine = state.turnSeat === mySeat;
    if (!isMine) return;
    const key = `${state.discardPile.length}-${state.hands[mySeat].length}-${state.hasDrawnThisTurn}`;
    const id = window.setInterval(() => {
      setTurnSecLeft((prev) => {
        if (prev <= 1) {
          if (timeoutKeyRef.current !== key) {
            timeoutKeyRef.current = key;
            sound.click();
            const res = drawFromDeck(state.deck, state.discardPile, 1);
            const drawn = res.drawn[0];
            const nextMyHand = drawn ? [...state.hands[mySeat], drawn] : state.hands[mySeat];
            const nextHands: [UnoCard[], UnoCard[]] =
              mySeat === 0 ? [nextMyHand, state.hands[1]] : [state.hands[0], nextMyHand];
            const nextUnoSafe: [boolean, boolean] = [...state.unoSafe] as [boolean, boolean];
            nextUnoSafe[mySeat] = false;
            setPendingWildCard(null);
            void commitState({
              ...state,
              hands: nextHands,
              deck: res.nextDeck,
              discardPile: res.nextDiscard,
              unoSafe: nextUnoSafe,
              turnSeat: oppSeat,
              hasDrawnThisTurn: false,
              statusMsg: `⏰ ${pvp.myName} timed out (15s) — drew 1 card.`,
            });
          }
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [ready, state?.turnSeat, state?.discardPile.length, state?.hasDrawnThisTurn, mySeat]);

  if (!ready || !state) {
    return (
      <div
        className="game-surface"
        style={{ textAlign: 'center', padding: 48, color: 'var(--ink-2)' }}
      >
        Syncing live 1v1 UNO table with {pvp.opponentName}...
      </div>
    );
  }

  const isMyTurn = state.turnSeat === mySeat && !finishedRef.current;
  const topCard = state.discardPile[state.discardPile.length - 1];
  const myHand = state.hands[mySeat];
  const oppHandCount = state.hands[oppSeat].length;
  const canCallUno = myHand.length === 1 && !state.unoSafe[mySeat];
  const oppGraceUntil = state.unoGraceUntil?.[oppSeat] ?? 0;
  const oppInGrace = oppHandCount === 1 && !state.unoSafe[oppSeat] && nowMs < oppGraceUntil;
  const canCatchOpponent = oppHandCount === 1 && !state.unoSafe[oppSeat] && nowMs >= oppGraceUntil;
  const myGraceSecLeft = canCallUno && (state.unoGraceUntil?.[mySeat] ?? 0) > nowMs
    ? Math.ceil(((state.unoGraceUntil?.[mySeat] ?? 0) - nowMs) / 1000)
    : 0;
  const activeColorMeta = UNO_NEON[state.activeColor];

  const handleCardClick = (card: UnoCard) => {
    if (!isMyTurn || !canPlayUnoCard(card, topCard, state.activeColor)) return;
    sound.card();
    if (card.color === 'wild') {
      setPendingWildCard(card);
      return;
    }
    applyPlayCard(state, mySeat, card);
  };

  const handlePickWildColor = (color: UnoColor) => {
    if (!pendingWildCard) return;
    sound.rollSelect();
    const card = pendingWildCard;
    setPendingWildCard(null);
    applyPlayCard(state, mySeat, card, color);
  };

  const handleDrawClick = () => {
    if (!isMyTurn || state.hasDrawnThisTurn) return;
    sound.card();
    const res = drawFromDeck(state.deck, state.discardPile, 1);
    const drawn = res.drawn[0];
    const nextMyHand = drawn ? [...myHand, drawn] : myHand;
    const nextHands: [UnoCard[], UnoCard[]] =
      mySeat === 0
        ? [nextMyHand, state.hands[1]]
        : [state.hands[0], nextMyHand];
    const nextUnoSafe: [boolean, boolean] = [...state.unoSafe] as [
      boolean,
      boolean,
    ];
    nextUnoSafe[mySeat] = false;

    if (drawn && canPlayUnoCard(drawn, topCard, state.activeColor)) {
      void commitState({
        ...state,
        hands: nextHands,
        deck: res.nextDeck,
        discardPile: res.nextDiscard,
        unoSafe: nextUnoSafe,
        hasDrawnThisTurn: true,
        statusMsg: 'Drew a playable card! Play it or Pass Turn.',
      });
    } else {
      void commitState({
        ...state,
        hands: nextHands,
        deck: res.nextDeck,
        discardPile: res.nextDiscard,
        unoSafe: nextUnoSafe,
        turnSeat: oppSeat,
        hasDrawnThisTurn: false,
        statusMsg: '',
      });
    }
  };

  const handlePassTurn = () => {
    if (!isMyTurn || !state.hasDrawnThisTurn) return;
    sound.click();
    void commitState({
      ...state,
      turnSeat: oppSeat,
      hasDrawnThisTurn: false,
      statusMsg: '',
    });
  };

  const handleCallUno = () => {
    if (!canCallUno) return;
    sound.rollSelect();
    const nextSafe: [boolean, boolean] = [...state.unoSafe] as [
      boolean,
      boolean,
    ];
    nextSafe[mySeat] = true;
    void commitState({
      ...state,
      unoSafe: nextSafe,
      statusMsg: `${pvp.myName} called UNO!`,
    });
  };

  const handleCatchOpponentUno = () => {
    if (!canCatchOpponent) return;
    sound.win();
    const res = drawFromDeck(state.deck, state.discardPile, 2);
    const nextOppHand = [...state.hands[oppSeat], ...res.drawn];
    const nextHands: [UnoCard[], UnoCard[]] =
      oppSeat === 0
        ? [nextOppHand, state.hands[1]]
        : [state.hands[0], nextOppHand];
    void commitState({
      ...state,
      hands: nextHands,
      deck: res.nextDeck,
      discardPile: res.nextDiscard,
      statusMsg: `Caught! ${pvp.opponentName} forgot UNO (+2 cards)`,
    });
  };

  // Fan layout math for opponent cards & player hand (cleanly spread, zero scrollbars)
  const visibleOppCards = Math.min(6, oppHandCount);
  const handCount = myHand.length;
  const maxSpreadDeg = Math.min(20, Math.max(6, handCount * 2.4));
  const overlapPx =
    handCount <= 6 ? -8 : handCount <= 9 ? -16 : handCount <= 12 ? -24 : -30;

  const turnPrompt = isMyTurn
    ? state.hasDrawnThisTurn
      ? 'YOUR TURN · Play drawn card or Pass'
      : `YOUR TURN · Play ${activeColorMeta.label} or ${cardHumanValue(topCard.value)}`
    : `${pvp.opponentName.toUpperCase()}'S TURN · Waiting...`;

  return (
    <div className="game-surface uno-arena">
      {/* TOP OPPONENT ROW */}
      <div className="uno-opp-zone">
        <div className="uno-opp-profile">
          <div className="uno-opp-avatar">
            <img src="/thepit-logo.jpg" alt="" />
          </div>
          <div className="uno-opp-meta">
            <div className="uno-opp-name">{pvp.opponentName}</div>
            <div className="uno-opp-tag">
              {pvp.isBot ? 'PIT BOT' : '1V1 RIVAL'}
            </div>
          </div>
        </div>

        <div className="uno-opp-fan" aria-label={`${pvp.opponentName} has ${oppHandCount} cards`}>
          {Array.from({ length: visibleOppCards }).map((_, idx) => {
            const center = (visibleOppCards - 1) / 2;
            const offset = idx - center;
            return (
              <UnoCardBack
                key={idx}
                size="sm"
                style={{
                  marginLeft: idx === 0 ? 0 : -22,
                  transform: `rotate(${offset * 4.5}deg) translateY(${Math.abs(offset) * 2.5}px)`,
                  zIndex: idx + 1,
                }}
              />
            );
          })}
          {oppHandCount > visibleOppCards && (
            <span className="uno-opp-extra">+{oppHandCount - visibleOppCards}</span>
          )}
        </div>

        <div className="uno-opp-status">
          <div className="uno-cards-left-pill">
            {oppHandCount} {oppHandCount === 1 ? 'Card' : 'Cards'} left
          </div>
          <div className="uno-thinking-line">
            <span
              className={`uno-dot ${!isMyTurn ? 'is-active' : ''}`}
            />
            <span>
              {canCatchOpponent
                ? 'Forgot UNO!'
                : state.unoSafe[oppSeat]
                  ? 'Called UNO!'
                  : !isMyTurn
                    ? 'Thinking...'
                    : 'Waiting...'}
            </span>
          </div>
        </div>
      </div>

      {/* CENTER PLAY TABLE: DRAW STACK + ARROWS + DISCARD + COLOR RING + UNO CALL */}
      <div className="uno-center-stage">
        {/* Stacked 3D Draw Pile */}
        <button
          type="button"
          className={`uno-draw-stack ${isMyTurn && !state.hasDrawnThisTurn ? 'is-ready' : ''}`}
          disabled={!isMyTurn || state.hasDrawnThisTurn}
          onClick={handleDrawClick}
          title="Draw a card from the deck"
        >
          <span className="uno-stack-layer l3" aria-hidden="true" />
          <span className="uno-stack-layer l2" aria-hidden="true" />
          <UnoCardBack size="md" className="uno-stack-top" />
          <span className="uno-deck-count mono">{state.deck.length}</span>
        </button>

        {/* Left Curved Flow Arrow */}
        <svg
          viewBox="0 0 42 120"
          className={`uno-flow-arrow ${!isMyTurn ? 'is-lit' : ''}`}
          aria-hidden="true"
        >
          <path
            d="M 28 106 Q 8 60 26 16"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.4"
            strokeLinecap="round"
          />
          <path
            d="M 18 22 L 27 13 L 31 26"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.4"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>

        {/* Center Active Discard Card + 4-Color Ring */}
        <div className="uno-discard-cluster">
          <UnoFaceCard card={topCard} size="discard" />
          <ActiveColorRing activeColor={state.activeColor} />
        </div>

        {/* Right Curved Flow Arrow */}
        <svg
          viewBox="0 0 42 120"
          className={`uno-flow-arrow ${isMyTurn ? 'is-lit' : ''}`}
          aria-hidden="true"
        >
          <path
            d="M 14 14 Q 34 60 16 104"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.4"
            strokeLinecap="round"
          />
          <path
            d="M 11 94 L 15 107 L 24 98"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.4"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>

        {/* Floating Side UNO Callout Button */}
        <button
          type="button"
          className={`uno-side-callout ${
            canCatchOpponent
              ? 'is-catch'
              : canCallUno
                ? 'is-live'
                : ''
          }`}
          disabled={!canCallUno && !canCatchOpponent}
          onClick={canCatchOpponent ? handleCatchOpponentUno : handleCallUno}
        >
          <span aria-hidden="true">⚠</span>
          <span>
            {canCatchOpponent
              ? 'CATCH +2'
              : oppInGrace
              ? `CATCH (${Math.ceil((oppGraceUntil - nowMs) / 1000)}s)`
              : myGraceSecLeft > 0
              ? `UNO! (${myGraceSecLeft}s)`
              : 'UNO!'}
          </span>
        </button>
      </div>

      {/* TURN STATUS PILL */}
      <div className="uno-banner-wrap">
        <div className={`uno-turn-banner ${isMyTurn ? 'is-mine' : ''}`} style={{ display: 'inline-flex', alignItems: 'center', gap: 10 }}>
          <span>{turnPrompt}</span>
          {isMyTurn && (
            <span
              className="mono"
              style={{
                color: turnSecLeft <= 5 ? '#FF4557' : '#C8FF2E',
                fontWeight: 900,
              }}
            >
              ⏱ {turnSecLeft}s
            </span>
          )}
        </div>
        {state.statusMsg && (
          <div className="uno-event-note">{state.statusMsg}</div>
        )}
      </div>

      {/* WILD COLOR PICKER OVERLAY */}
      {pendingWildCard && (
        <div className="uno-wild-picker">
          <span className="uno-wild-picker-title">Choose Wild Color</span>
          <div className="uno-wild-picker-btns">
            {UNO_COLORS.map((c) => (
              <button
                key={c}
                type="button"
                className="uno-wild-swatch"
                onClick={() => handlePickWildColor(c)}
                style={{
                  borderColor: UNO_NEON[c].stroke,
                  color: UNO_NEON[c].stroke,
                  boxShadow: `0 0 14px ${UNO_NEON[c].glow}`,
                }}
              >
                <span
                  className="uno-wild-dot"
                  style={{ background: UNO_NEON[c].stroke }}
                />
                {UNO_NEON[c].label}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* BOTTOM FANNED PLAYER HAND */}
      <div className="uno-hand-section">
        <div className="uno-hand-fan">
          {myHand.map((card, idx) => {
            const playable =
              isMyTurn && canPlayUnoCard(card, topCard, state.activeColor);
            const center = (handCount - 1) / 2;
            const norm = handCount <= 1 ? 0 : (idx - center) / Math.max(1, center);
            const rot = norm * (maxSpreadDeg / 2);
            const arcY = norm * norm * 14;

            return (
              <div
                key={card.id}
                className={`uno-fan-slot ${playable ? 'is-playable' : ''}`}
                style={{
                  marginLeft: idx === 0 ? 0 : overlapPx,
                  transform: `translateY(${arcY}px) rotate(${rot}deg)`,
                  zIndex: idx + 1,
                }}
              >
                <UnoFaceCard
                  card={card}
                  size="hand"
                  playable={playable}
                  dimmed={!playable}
                  onClick={() => handleCardClick(card)}
                />
              </div>
            );
          })}
        </div>

        <div className="uno-hand-caption">
          Your Hand ({myHand.length} {myHand.length === 1 ? 'card' : 'cards'})
          {state.unoSafe[mySeat] && (
            <span className="uno-safe-badge">UNO SAFE ✓</span>
          )}
        </div>

        {/* BOTTOM ACTION CONTROLS */}
        <div className="uno-bottom-actions">
          {isMyTurn && state.hasDrawnThisTurn ? (
            <button
              type="button"
              className="uno-action-draw"
              onClick={handlePassTurn}
            >
              PASS TURN →
            </button>
          ) : (
            <button
              type="button"
              className="uno-action-draw"
              disabled={!isMyTurn || state.hasDrawnThisTurn}
              onClick={handleDrawClick}
            >
              <span aria-hidden="true">▯</span> DRAW CARD
            </button>
          )}

          <button
            type="button"
            className={`uno-action-uno ${
              canCatchOpponent
                ? 'is-catch'
                : canCallUno
                  ? 'is-live'
                  : ''
            }`}
            disabled={!canCallUno && !canCatchOpponent}
            onClick={canCatchOpponent ? handleCatchOpponentUno : handleCallUno}
          >
            <span aria-hidden="true">⚡</span>{' '}
            {canCatchOpponent
              ? 'CATCH UNO (+2)'
              : oppInGrace
              ? `CATCH IN ${Math.ceil((oppGraceUntil - nowMs) / 1000)}s`
              : myGraceSecLeft > 0
              ? `CALL UNO! (${myGraceSecLeft}s)`
              : 'UNO!'}
          </button>
        </div>
      </div>
    </div>
  );
};

export const unoModule = defineGameModule({
  id: 'uno',
  title: 'UNO 1v1',
  subtitle: 'Classic 2-Player · Action Cards',
  category: 'Card',
  icon: '🎴',
  accent: '#EF4444',
  estimatedTime: '2–4 min',
  description:
    'Official 2-player UNO: match color or number, chain Skip/Reverse/+2/+4, call UNO, and empty your hand first.',
  Component: UnoGame,
});
