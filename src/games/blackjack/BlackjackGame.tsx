import React, { useEffect, useRef, useState } from 'react';
import { CardView, createDeck, type PlayingCard } from '../../core/cards';
import { defineGameModule, type GameComponentProps } from '../../core/types';
import { usePvpState } from '../../core/pvp';
import { sound } from '../../core/sound';

const TURN_SECONDS = 15;
const TARGET_WINS = 3;

type PlayerHandStatus = 'waiting' | 'thinking' | 'stood' | 'bust';
type RoundPhase = 'playing' | 'dealer_reveal' | 'round_over';

interface BlackjackPvpState extends Record<string, unknown> {
  round: number;
  scores: [number, number];
  doubleUsed: [boolean, boolean]; // 1x per duel per player
  doubledThisHand: [boolean, boolean];
  deck: PlayingCard[];
  hands: [PlayingCard[], PlayingCard[]];
  splitHands?: [PlayingCard[] | null, PlayingCard[] | null];
  activeSubHand?: [0 | 1, 0 | 1];
  dealerHand: PlayingCard[];
  statuses: [PlayerHandStatus, PlayerHandStatus];
  turnSeat: 0 | 1 | -1;
  starterSeat: 0 | 1;
  phase: RoundPhase;
  roundBanner: string;
  handWinnerSeat: 0 | 1 | 'push' | null;
  turnStartedAt: number;
}

function cardPipValue(card: PlayingCard): number {
  if (card.rank === 14) return 11;
  if (card.rank >= 10) return 10;
  return card.rank;
}

function evalBlackjack(cards: PlayingCard[]): {
  total: number;
  lowTotal: number;
  isSoft: boolean;
  isBust: boolean;
  isNatural: boolean;
  label: string;
} {
  let sum = 0;
  let aces = 0;
  for (const c of cards) {
    if (c.rank === 14) {
      aces++;
      sum += 11;
    } else {
      sum += cardPipValue(c);
    }
  }
  let softAces = aces;
  while (sum > 21 && softAces > 0) {
    sum -= 10;
    softAces--;
  }
  const isSoft = softAces > 0 && sum < 21;
  const lowTotal = isSoft ? sum - 10 : sum;
  const isBust = sum > 21;
  const isNatural = cards.length === 2 && sum === 21;
  const label = isBust
    ? `BUST (${sum})`
    : isNatural
    ? 'BLACKJACK (21)'
    : isSoft
    ? `${lowTotal} / ${sum}`
    : String(sum);
  return { total: sum, lowTotal, isSoft, isBust, isNatural, label };
}

function createDealtRound(
  round: number,
  scores: [number, number],
  doubleUsed: [boolean, boolean],
  starterSeat: 0 | 1
): BlackjackPvpState {
  const deck = createDeck(true);
  const h0 = [deck[0], deck[2]];
  const h1 = [deck[1], deck[3]];
  const dealer = [deck[4], deck[5]];
  const rest = deck.slice(6);

  const statuses: [PlayerHandStatus, PlayerHandStatus] = [
    starterSeat === 0 ? 'thinking' : 'waiting',
    starterSeat === 1 ? 'thinking' : 'waiting',
  ];

  return {
    round,
    scores,
    doubleUsed,
    doubledThisHand: [false, false],
    deck: rest,
    hands: [h0, h1],
    splitHands: [null, null],
    activeSubHand: [0, 0],
    dealerHand: dealer,
    statuses,
    turnSeat: starterSeat,
    starterSeat,
    phase: 'playing',
    roundBanner: `Hand #${round} — First to ${TARGET_WINS} wins`,
    handWinnerSeat: null,
    turnStartedAt: Date.now(),
  };
}

function resolveDealerAndScore(
  s: BlackjackPvpState,
  p1Name: string,
  p2Name: string
): { next: BlackjackPvpState; matchWinner?: 0 | 1 } {
  const workingDeck = [...s.deck];
  const dealer = [...s.dealerHand];

  // Popular Casino H17 Rule: Common Dealer hits on < 17 AND hits on Soft 17!
  while (workingDeck.length > 0) {
    const cur = evalBlackjack(dealer);
    if (cur.total < 17 || (cur.total === 17 && cur.isSoft)) {
      dealer.push(workingDeck.shift()!);
    } else {
      break;
    }
  }

  const dEval = evalBlackjack(dealer);
  const pickBestEval = (primary: PlayingCard[], split?: PlayingCard[] | null) => {
    const eA = evalBlackjack(primary);
    if (!split || split.length === 0) return eA;
    const eB = evalBlackjack(split);
    if (eA.isBust && eB.isBust) return eA;
    if (eA.isBust) return eB;
    if (eB.isBust) return eA;
    return eB.total > eA.total ? eB : eA;
  };
  const e0 = pickBestEval(s.hands[0], s.splitHands?.[0]);
  const e1 = pickBestEval(s.hands[1], s.splitHands?.[1]);

  // Natural Blackjack (2-card 21) beats a non-natural 21!
  const beatsDealer = (e: ReturnType<typeof evalBlackjack>) => {
    if (e.isBust) return false;
    if (dEval.isBust) return true;
    if (e.isNatural && !dEval.isNatural) return true;
    if (!e.isNatural && dEval.isNatural) return false;
    return e.total > dEval.total;
  };

  const p0Valid = beatsDealer(e0);
  const p1Valid = beatsDealer(e1);

  let handWinnerSeat: 0 | 1 | 'push' = 'push';
  const nextScores: [number, number] = [...s.scores] as [number, number];
  let banner = '';

  if (p0Valid && !p1Valid) {
    handWinnerSeat = 0;
  } else if (p1Valid && !p0Valid) {
    handWinnerSeat = 1;
  } else if (p0Valid && p1Valid) {
    if (e0.isNatural && !e1.isNatural) handWinnerSeat = 0;
    else if (e1.isNatural && !e0.isNatural) handWinnerSeat = 1;
    else if (e0.total > e1.total) handWinnerSeat = 0;
    else if (e1.total > e0.total) handWinnerSeat = 1;
    else handWinnerSeat = 'push';
  } else {
    handWinnerSeat = 'push';
  }

  if (handWinnerSeat === 0) {
    const pts = s.doubledThisHand[0] ? 2 : 1;
    nextScores[0] = Math.min(TARGET_WINS, nextScores[0] + pts);
    banner = `${p1Name} wins Hand #${s.round} (+${pts}${pts === 2 ? ' DOUBLE!' : ''}) · Dealer ${dEval.label}`;
  } else if (handWinnerSeat === 1) {
    const pts = s.doubledThisHand[1] ? 2 : 1;
    nextScores[1] = Math.min(TARGET_WINS, nextScores[1] + pts);
    banner = `${p2Name} wins Hand #${s.round} (+${pts}${pts === 2 ? ' DOUBLE!' : ''}) · Dealer ${dEval.label}`;
  } else {
    banner = `Push / Tie on Hand #${s.round} (Dealer ${dEval.label}) — Replay hand!`;
  }

  const next: BlackjackPvpState = {
    ...s,
    deck: workingDeck,
    dealerHand: dealer,
    scores: nextScores,
    turnSeat: -1,
    phase: 'round_over',
    handWinnerSeat,
    roundBanner: banner,
  };

  const matchWinner =
    nextScores[0] >= TARGET_WINS ? 0 : nextScores[1] >= TARGET_WINS ? 1 : undefined;
  return { next, matchWinner };
}

const ScorePips: React.FC<{ score: number; accent: string }> = ({ score, accent }) => (
  <div style={{ display: 'inline-flex', gap: 5, alignItems: 'center' }} aria-label={`Score ${score} of ${TARGET_WINS}`}>
    {Array.from({ length: TARGET_WINS }).map((_, i) => (
      <span
        key={i}
        style={{
          width: 11,
          height: 11,
          borderRadius: '50%',
          background: i < score ? accent : 'transparent',
          border: i < score ? `1.5px solid ${accent}` : '1.5px solid var(--border-strong)',
          boxShadow: i < score ? `0 0 8px ${accent}` : undefined,
        }}
      />
    ))}
  </div>
);

const BlackjackGame: React.FC<GameComponentProps> = ({ onFinish, pvp }) => {
  const { state, ready, remoteFinish, commitState } = usePvpState<BlackjackPvpState>(pvp, () =>
    createDealtRound(1, [0, 0], [false, false], 0)
  );

  const [secondsLeft, setSecondsLeft] = useState(TURN_SECONDS);
  const [dealingAnim, setDealingAnim] = useState(false);
  const finishedRef = useRef(false);
  const lastRoundRef = useRef(0);
  const dealerTimerRef = useRef<number | null>(null);

  const mySeat = pvp.mySeat;
  const oppSeat: 0 | 1 = mySeat === 0 ? 1 : 0;
  const p1Name = mySeat === 0 ? pvp.myName : pvp.opponentName;
  const p2Name = mySeat === 1 ? pvp.myName : pvp.opponentName;

  const finishOnce = (outcome: 'win' | 'loss' | 'draw', reason: string, details?: string) => {
    if (finishedRef.current) return;
    finishedRef.current = true;
    onFinish({ outcome, reason, details });
  };

  useEffect(() => {
    if (!remoteFinish || finishedRef.current) return;
    if (remoteFinish.winnerId === null) finishOnce('draw', remoteFinish.reason);
    else if (remoteFinish.winnerId === pvp.myId) finishOnce('win', remoteFinish.reason);
    else finishOnce('loss', remoteFinish.reason);
  }, [remoteFinish, pvp.myId]);

  // Brief deal animation whenever a new round begins
  useEffect(() => {
    if (!state) return;
    if (state.round !== lastRoundRef.current) {
      lastRoundRef.current = state.round;
      sound.card();
      setDealingAnim(true);
      const t = window.setTimeout(() => setDealingAnim(false), 420);
      return () => window.clearTimeout(t);
    }
  }, [state?.round]);

  // Dealer draw reveal step (Seat 0 triggers the authoritative dealer resolution after 750ms)
  useEffect(() => {
    if (!state || state.phase !== 'dealer_reveal' || finishedRef.current) return;
    if (mySeat !== 0) return;

    dealerTimerRef.current = window.setTimeout(() => {
      if (finishedRef.current) return;
      sound.card();
      const { next, matchWinner } = resolveDealerAndScore(state, p1Name, p2Name);
      if (matchWinner !== undefined) {
        const winnerName = matchWinner === 0 ? p1Name : p2Name;
        const reason = `${winnerName} won Blackjack 1v1 (${next.scores[matchWinner]}–${next.scores[1 - matchWinner]})!`;
        void commitState(next, { winnerSeat: matchWinner, reason });
        finishOnce(matchWinner === mySeat ? 'win' : 'loss', reason, next.roundBanner);
      } else {
        void commitState(next);
      }
    }, 780);

    return () => {
      if (dealerTimerRef.current) window.clearTimeout(dealerTimerRef.current);
    };
  }, [state?.phase, state?.round, mySeat]);

  const isMyTurn =
    ready &&
    state?.phase === 'playing' &&
    state.turnSeat === mySeat &&
    !finishedRef.current;

  // Optional Pit Bot turn (Seat 1): hits up to 16 (or soft 17), stands on 17+
  useEffect(() => {
    if (!pvp.isBot || !ready || !state || state.phase !== 'playing' || state.turnSeat !== 1 || finishedRef.current) {
      return;
    }
    const t = window.setTimeout(() => {
      if (finishedRef.current) return;
      const botEval = evalBlackjack(state.hands[1]);
      const shouldHit = botEval.total < 17 || (botEval.isSoft && botEval.total === 17);
      if (shouldHit && state.deck.length > 0) {
        sound.card();
        const drawn = state.deck[0];
        const nextDeck = state.deck.slice(1);
        const nextHand = [...state.hands[1], drawn];
        const nextEval = evalBlackjack(nextHand);
        const updated: BlackjackPvpState = {
          ...state,
          deck: nextDeck,
          hands: [state.hands[0], nextHand],
          turnStartedAt: Date.now(),
        };
        if (nextEval.isBust) {
          sound.error();
          advanceAfterSeatFinishes(updated, 1, 'bust');
        } else if (nextEval.total === 21) {
          advanceAfterSeatFinishes(updated, 1, 'stood');
        } else {
          void commitState(updated);
        }
      } else {
        sound.click();
        advanceAfterSeatFinishes(state, 1, 'stood');
      }
    }, 650);
    return () => window.clearTimeout(t);
  }, [pvp.isBot, ready, state]);

  const advanceAfterSeatFinishes = (
    baseState: BlackjackPvpState,
    finishedSeat: 0 | 1,
    finalStatus: 'stood' | 'bust'
  ) => {
    const nextStatuses: [PlayerHandStatus, PlayerHandStatus] = [...baseState.statuses] as [
      PlayerHandStatus,
      PlayerHandStatus,
    ];
    nextStatuses[finishedSeat] = finalStatus;
    const other: 0 | 1 = finishedSeat === 0 ? 1 : 0;

    if (nextStatuses[other] === 'waiting') {
      nextStatuses[other] = 'thinking';
      void commitState({
        ...baseState,
        statuses: nextStatuses,
        turnSeat: other,
        turnStartedAt: Date.now(),
      });
    } else {
      // Both players finished -> transition to Dealer draws...
      void commitState({
        ...baseState,
        statuses: nextStatuses,
        turnSeat: -1,
        phase: 'dealer_reveal',
        roundBanner: 'Dealer reveals & draws...',
      });
    }
  };

  const finishCurrentSubHand = (
    baseState: BlackjackPvpState,
    seat: 0 | 1,
    subStatus: 'stood' | 'bust'
  ) => {
    const hasSplit = Boolean(baseState.splitHands?.[seat]);
    const subIdx = baseState.activeSubHand?.[seat] ?? 0;
    if (hasSplit && subIdx === 0) {
      const nextSub: [0 | 1, 0 | 1] = [
        seat === 0 ? 1 : baseState.activeSubHand?.[0] ?? 0,
        seat === 1 ? 1 : baseState.activeSubHand?.[1] ?? 0,
      ];
      void commitState({
        ...baseState,
        activeSubHand: nextSub,
        turnStartedAt: Date.now(),
      });
      return;
    }
    const primaryEval = evalBlackjack(baseState.hands[seat]);
    const splitEval = baseState.splitHands?.[seat] ? evalBlackjack(baseState.splitHands[seat]!) : null;
    const bothBust = primaryEval.isBust && (!splitEval || splitEval.isBust);
    advanceAfterSeatFinishes(baseState, seat, bothBust ? 'bust' : subStatus === 'bust' && !hasSplit ? 'bust' : 'stood');
  };

  const handleStand = () => {
    if (!state || !isMyTurn) return;
    sound.click();
    finishCurrentSubHand(state, mySeat, 'stood');
  };

  const handleHit = () => {
    if (!state || !isMyTurn || state.deck.length === 0) return;
    sound.card();
    const drawn = state.deck[0];
    const nextDeck = state.deck.slice(1);
    const subIdx = state.activeSubHand?.[mySeat] ?? 0;
    const isPlayingSplit = Boolean(state.splitHands?.[mySeat]) && subIdx === 1;

    let nextHands = state.hands;
    let nextSplitHands: [PlayingCard[] | null, PlayingCard[] | null] = [
      state.splitHands?.[0] ?? null,
      state.splitHands?.[1] ?? null,
    ];
    let activeCards: PlayingCard[];

    if (isPlayingSplit) {
      activeCards = [...(nextSplitHands[mySeat] || []), drawn];
      nextSplitHands = mySeat === 0 ? [activeCards, nextSplitHands[1]] : [nextSplitHands[0], activeCards];
    } else {
      activeCards = [...state.hands[mySeat], drawn];
      nextHands = mySeat === 0 ? [activeCards, state.hands[1]] : [state.hands[0], activeCards];
    }

    const ev = evalBlackjack(activeCards);
    const updated: BlackjackPvpState = {
      ...state,
      deck: nextDeck,
      hands: nextHands,
      splitHands: nextSplitHands,
      turnStartedAt: Date.now(),
    };

    if (ev.isBust) {
      sound.error();
      finishCurrentSubHand(updated, mySeat, 'bust');
    } else if (ev.total === 21) {
      finishCurrentSubHand(updated, mySeat, 'stood');
    } else {
      void commitState(updated);
    }
  };

  const handleSplit = () => {
    if (!state || !isMyTurn || state.splitHands?.[mySeat] || state.deck.length < 2) return;
    const hand = state.hands[mySeat];
    if (hand.length !== 2 || cardPipValue(hand[0]) !== cardPipValue(hand[1])) return;
    sound.rollSelect();
    const [d1, d2, ...rest] = state.deck;
    const handA = [hand[0], d1];
    const handB = [hand[1], d2];
    const nextHands: [PlayingCard[], PlayingCard[]] =
      mySeat === 0 ? [handA, state.hands[1]] : [state.hands[0], handA];
    const nextSplits: [PlayingCard[] | null, PlayingCard[] | null] = [
      mySeat === 0 ? handB : state.splitHands?.[0] ?? null,
      mySeat === 1 ? handB : state.splitHands?.[1] ?? null,
    ];
    const nextSub: [0 | 1, 0 | 1] = [
      mySeat === 0 ? 0 : state.activeSubHand?.[0] ?? 0,
      mySeat === 1 ? 0 : state.activeSubHand?.[1] ?? 0,
    ];
    void commitState({
      ...state,
      deck: rest,
      hands: nextHands,
      splitHands: nextSplits,
      activeSubHand: nextSub,
      turnStartedAt: Date.now(),
    });
  };

  const handleDouble = () => {
    if (!state || !isMyTurn || state.doubleUsed[mySeat] || state.deck.length === 0) return;
    sound.rollSelect();
    const drawn = state.deck[0];
    const nextDeck = state.deck.slice(1);
    const subIdx = state.activeSubHand?.[mySeat] ?? 0;
    const isPlayingSplit = Boolean(state.splitHands?.[mySeat]) && subIdx === 1;

    let nextHands = state.hands;
    let nextSplitHands: [PlayingCard[] | null, PlayingCard[] | null] = [
      state.splitHands?.[0] ?? null,
      state.splitHands?.[1] ?? null,
    ];
    let activeCards: PlayingCard[];
    if (isPlayingSplit) {
      activeCards = [...(nextSplitHands[mySeat] || []), drawn];
      nextSplitHands = mySeat === 0 ? [activeCards, nextSplitHands[1]] : [nextSplitHands[0], activeCards];
    } else {
      activeCards = [...state.hands[mySeat], drawn];
      nextHands = mySeat === 0 ? [activeCards, state.hands[1]] : [state.hands[0], activeCards];
    }

    const nextDoubleUsed: [boolean, boolean] = [...state.doubleUsed] as [boolean, boolean];
    nextDoubleUsed[mySeat] = true;
    const nextDoubledThisHand: [boolean, boolean] = [...state.doubledThisHand] as [boolean, boolean];
    nextDoubledThisHand[mySeat] = true;

    const ev = evalBlackjack(activeCards);
    const updated: BlackjackPvpState = {
      ...state,
      deck: nextDeck,
      hands: nextHands,
      splitHands: nextSplitHands,
      doubleUsed: nextDoubleUsed,
      doubledThisHand: nextDoubledThisHand,
    };

    finishCurrentSubHand(updated, mySeat, ev.isBust ? 'bust' : 'stood');
  };

  // Auto-deal next hand after 2.6s when round_over (no manual button click required!)
  useEffect(() => {
    if (!state || state.phase !== 'round_over' || finishedRef.current) return;
    if (state.scores[0] >= TARGET_WINS || state.scores[1] >= TARGET_WINS) return;
    if (mySeat !== 0) return;
    const t = window.setTimeout(() => {
      if (finishedRef.current) return;
      sound.card();
      const isPush = state.handWinnerSeat === 'push';
      const nextRound = isPush ? state.round : state.round + 1;
      const nextStarter: 0 | 1 = state.starterSeat === 0 ? 1 : 0;
      void commitState(createDealtRound(nextRound, state.scores, state.doubleUsed, nextStarter));
    }, 2400);
    return () => window.clearTimeout(t);
  }, [state?.phase, state?.round, state?.handWinnerSeat, state?.scores[0], state?.scores[1], mySeat]);

  // 10-second turn countdown + Auto-Stand on expiry (Seat 0 also enforces fallback if opponent lags)
  const timeoutGuardRef = useRef<string>('');
  useEffect(() => {
    if (!state || state.phase !== 'playing') {
      setSecondsLeft(TURN_SECONDS);
      return;
    }
    const updateClock = () => {
      const elapsed = Math.floor((Date.now() - state.turnStartedAt) / 1000);
      const rem = Math.max(0, TURN_SECONDS - elapsed);
      setSecondsLeft(rem);
      const turnKey = `${state.round}-${state.turnSeat}-${state.turnStartedAt}`;
      if (rem === 0 && !finishedRef.current && timeoutGuardRef.current !== turnKey) {
        if (state.turnSeat === mySeat) {
          timeoutGuardRef.current = turnKey;
          advanceAfterSeatFinishes(state, mySeat, 'stood');
        } else if (mySeat === 0 && elapsed >= TURN_SECONDS + 2 && (state.turnSeat === 0 || state.turnSeat === 1)) {
          timeoutGuardRef.current = turnKey;
          advanceAfterSeatFinishes(state, state.turnSeat, 'stood');
        }
      }
    };
    updateClock();
    const id = window.setInterval(updateClock, 400);
    return () => window.clearInterval(id);
  }, [state?.turnStartedAt, state?.turnSeat, state?.phase, mySeat]);

  if (!ready || !state) {
    return (
      <div className="game-surface" style={{ textAlign: 'center', padding: 48, color: 'var(--ink-2)' }}>
        Syncing live 1v1 Blackjack table with {pvp.opponentName}...
      </div>
    );
  }

  const dealerRevealed = state.phase === 'dealer_reveal' || state.phase === 'round_over';
  const dealerEval = evalBlackjack(dealerRevealed ? state.dealerHand : state.dealerHand.slice(0, 1));

  const myHand = state.hands[mySeat];
  const oppHand = state.hands[oppSeat];
  const mySplitHand = state.splitHands?.[mySeat] ?? null;
  const oppSplitHand = state.splitHands?.[oppSeat] ?? null;
  const mySubIdx = state.activeSubHand?.[mySeat] ?? 0;
  const myEval = evalBlackjack(myHand);
  const mySplitEval = mySplitHand ? evalBlackjack(mySplitHand) : null;
  const oppEval = evalBlackjack(oppHand);
  const myScore = state.scores[mySeat];
  const oppScore = state.scores[oppSeat];
  const myStatus = state.statuses[mySeat];
  const oppStatus = state.statuses[oppSeat];
  const myDoubled = state.doubledThisHand[mySeat];
  const oppDoubled = state.doubledThisHand[oppSeat];
  const canDouble = isMyTurn && !state.doubleUsed[mySeat];
  const canSplit =
    isMyTurn &&
    !mySplitHand &&
    myHand.length === 2 &&
    cardPipValue(myHand[0]) === cardPipValue(myHand[1]);

  const centerStatusText =
    state.phase === 'dealer_reveal'
      ? 'Dealer draws...'
      : state.phase === 'round_over'
      ? state.roundBanner
      : isMyTurn
      ? 'Your turn'
      : `${pvp.opponentName} is thinking...`;

  const statusBadgeText = (st: PlayerHandStatus) => {
    if (st === 'thinking') return 'Thinking...';
    if (st === 'stood') return 'Stood';
    if (st === 'bust') return 'BUST';
    return 'Waiting';
  };

  const renderOverlappedHand = (cards: PlayingCard[], large = false) => (
    <div
      style={{
        display: 'flex',
        justifyContent: 'center',
        alignItems: 'center',
        minHeight: large ? 108 : 96,
        paddingLeft: cards.length > 1 ? 22 : 0,
        transform: dealingAnim ? 'translateY(-6px) scale(0.97)' : 'none',
        transition: 'transform 0.28s cubic-bezier(0.22, 1, 0.36, 1)',
      }}
    >
      {cards.map((c, idx) => (
        <div
          key={c.id}
          style={{
            marginLeft: idx === 0 ? 0 : -24, // ~32% card overlap
            zIndex: idx + 1,
            transform: large ? 'scale(1.06)' : 'scale(0.98)',
            transition: 'transform 0.2s ease',
          }}
        >
          <CardView card={c} />
        </div>
      ))}
    </div>
  );

  return (
    <div
      className="game-surface"
      style={{
        background: 'radial-gradient(circle at 50% 18%, #1A241E 0%, #101412 72%)',
        border: '1px solid #25332A',
        padding: '20px 24px 24px',
        display: 'flex',
        flexDirection: 'column',
        gap: 18,
      }}
    >
      {/* TOP (CENTER): Round & Timer Banner + Common Dealer Zone */}
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 10 }}>
        <div
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 12,
            padding: '6px 16px',
            borderRadius: 999,
            background: 'rgba(10, 10, 12, 0.72)',
            border: '1px solid var(--border-strong)',
            fontSize: '0.82rem',
            fontWeight: 700,
          }}
        >
          <span style={{ color: 'var(--accent)' }}>HAND #{state.round}</span>
          <span style={{ color: 'var(--ink-3)' }}>·</span>
          <span style={{ color: 'var(--ink-2)' }}>Best of 5 (First to 3)</span>
          {state.phase === 'playing' && (
            <>
              <span style={{ color: 'var(--ink-3)' }}>·</span>
              <span
                className="mono"
                style={{
                  color: secondsLeft <= 4 ? 'var(--danger)' : 'var(--accent)',
                  fontWeight: 800,
                }}
              >
                ⏱ {secondsLeft}s
              </span>
            </>
          )}
        </div>

        {/* Common Dealer Zone */}
        <div
          style={{
            padding: '12px 24px',
            borderRadius: 14,
            background: 'rgba(15, 19, 17, 0.78)',
            border: '1px solid #28362D',
            textAlign: 'center',
            minWidth: 280,
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', gap: 10, marginBottom: 8 }}>
            <span style={{ fontSize: '0.74rem', fontWeight: 800, letterSpacing: '0.08em', color: 'var(--ink-3)', textTransform: 'uppercase' }}>
              COMMON DEALER · HITS SOFT 17
            </span>
            <span
              className="mono"
              style={{
                padding: '2px 8px',
                borderRadius: 999,
                fontSize: '0.78rem',
                fontWeight: 800,
                background: dealerRevealed && dealerEval.isBust ? 'rgba(248,113,113,0.18)' : 'var(--surface-subtle)',
                color: dealerRevealed && dealerEval.isBust ? 'var(--danger)' : 'var(--ink)',
                border: '1px solid var(--border)',
              }}
            >
              {dealerRevealed ? dealerEval.label : `${dealerEval.total} + ?`}
            </span>
          </div>
          <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', paddingLeft: state.dealerHand.length > 1 ? 18 : 0 }}>
            {state.dealerHand.map((c, idx) => (
              <div key={c.id} style={{ marginLeft: idx === 0 ? 0 : -22, zIndex: idx + 1 }}>
                <CardView card={c} hidden={!dealerRevealed && idx === 1} />
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* CENTER: Deck + Short Live Status */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 18,
          flexWrap: 'wrap',
        }}
      >
        <div
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 10,
            padding: '6px 12px',
            borderRadius: 10,
            background: 'rgba(15, 19, 17, 0.75)',
            border: '1px solid var(--border)',
          }}
        >
          <div
            style={{
              width: 28,
              height: 38,
              borderRadius: 5,
              background: 'linear-gradient(135deg, #27272A, #18181B)',
              border: '1.5px solid #D4AF6A',
              display: 'grid',
              placeItems: 'center',
              fontSize: '0.7rem',
              color: '#D4AF6A',
              transform: dealingAnim ? 'rotate(-8deg) scale(1.08)' : 'none',
              transition: 'transform 0.2s ease',
            }}
          >
            ✦
          </div>
          <div className="mono" style={{ fontSize: '0.76rem', color: 'var(--ink-3)' }}>
            Deck · {state.deck.length}
          </div>
        </div>

        <div
          className="status-pill"
          style={{
            borderColor:
              state.phase === 'round_over'
                ? 'var(--accent)'
                : isMyTurn
                ? 'rgba(52, 211, 153, 0.5)'
                : undefined,
          }}
        >
          <span className={`status-dot ${isMyTurn ? 'turn-player' : 'turn-ai'}`} />
          <span style={{ fontWeight: 700 }}>{centerStatusText}</span>
        </div>

        {state.phase === 'round_over' && myScore < TARGET_WINS && oppScore < TARGET_WINS && (
          <span className="elo-pill mono" style={{ color: 'var(--accent)', fontSize: '0.76rem' }}>
            {state.handWinnerSeat === 'push' ? 'Replaying hand...' : `Dealing Hand #${state.round + 1}...`}
          </span>
        )}
      </div>

      {/* BOTTOM (50% / 50% side-by-side on desktop, stacked on mobile): Left = YOU, Right = OPPONENT */}
      <div className="blackjack-seats-grid">
        {/* LEFT (YOU) */}
        <div
          style={{
            padding: '18px 20px',
            borderRadius: 16,
            background: isMyTurn ? 'rgba(198, 241, 53, 0.06)' : 'rgba(15, 19, 17, 0.78)',
            border: isMyTurn ? '1.5px solid var(--accent)' : '1px solid #28362D',
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
            gap: 14,
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <div
                className="avatar-badge sm"
                style={{ background: '#23232B', border: '1.5px solid var(--accent)', color: '#F4F4F6' }}
              >
                {pvp.myName.slice(0, 2).toUpperCase()}
              </div>
              <div>
                <div style={{ fontWeight: 800, fontSize: '0.96rem', display: 'flex', alignItems: 'center', gap: 6 }}>
                  {pvp.myName} <span style={{ color: 'var(--ink-3)', fontSize: '0.76rem' }}>(You)</span>
                  {myDoubled && (
                    <span className="tier-chip" style={{ background: 'rgba(234, 179, 8, 0.22)', color: '#FDE047', fontWeight: 800 }}>
                      2x
                    </span>
                  )}
                </div>
                <div style={{ marginTop: 4 }}>
                  <ScorePips score={myScore} accent="#C6F135" />
                </div>
              </div>
            </div>

            <div style={{ textAlign: 'right' }}>
              <div
                className="mono"
                style={{
                  fontSize: '1.15rem',
                  fontWeight: 800,
                  color: myEval.isBust ? 'var(--danger)' : myEval.total === 21 ? 'var(--success)' : 'var(--ink)',
                }}
              >
                {myEval.label}
              </div>
              <div style={{ fontSize: '0.72rem', color: 'var(--ink-3)', fontWeight: 600 }}>
                {statusBadgeText(myStatus)}
              </div>
            </div>
          </div>

          {mySplitHand ? (
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
              <div style={{ padding: 8, borderRadius: 10, border: isMyTurn && mySubIdx === 0 ? '1.5px solid var(--accent)' : '1px solid var(--border)', textAlign: 'center' }}>
                <div className="mono" style={{ fontSize: '0.72rem', color: isMyTurn && mySubIdx === 0 ? 'var(--accent)' : 'var(--ink-3)', marginBottom: 4 }}>
                  Hand 1 · {myEval.label}
                </div>
                {renderOverlappedHand(myHand, false)}
              </div>
              <div style={{ padding: 8, borderRadius: 10, border: isMyTurn && mySubIdx === 1 ? '1.5px solid var(--accent)' : '1px solid var(--border)', textAlign: 'center' }}>
                <div className="mono" style={{ fontSize: '0.72rem', color: isMyTurn && mySubIdx === 1 ? 'var(--accent)' : 'var(--ink-3)', marginBottom: 4 }}>
                  Hand 2 · {mySplitEval?.label}
                </div>
                {renderOverlappedHand(mySplitHand, false)}
              </div>
            </div>
          ) : (
            renderOverlappedHand(myHand, true)
          )}

          {/* HIT / STAND / DOUBLE / SPLIT directly under your hand */}
          <div style={{ display: 'grid', gridTemplateColumns: canSplit ? 'repeat(4, 1fr)' : 'repeat(3, 1fr)', gap: 8 }}>
            <button
              type="button"
              className="btn btn-primary"
              disabled={!isMyTurn}
              onClick={handleHit}
            >
              HIT
            </button>
            <button
              type="button"
              className="btn btn-secondary"
              disabled={!isMyTurn}
              onClick={handleStand}
            >
              STAND
            </button>
            <button
              type="button"
              className="btn btn-success"
              disabled={!canDouble}
              onClick={handleDouble}
              title={
                state.doubleUsed[mySeat]
                  ? 'Double already used (1× per duel)'
                  : '1× per duel: draw 1 card, auto-Stand, and win 2 points if you win this hand!'
              }
            >
              {state.doubleUsed[mySeat] ? '2x Used' : 'DOUBLE 2x'}
            </button>
            {canSplit && (
              <button
                type="button"
                className="btn btn-secondary"
                onClick={handleSplit}
                style={{ borderColor: '#FACC15', color: '#FACC15' }}
                title="Split pair into 2 hands — your best valid hand scores!"
              >
                SPLIT
              </button>
            )}
          </div>
        </div>

        {/* RIGHT (OPPONENT) */}
        <div
          style={{
            padding: '18px 20px',
            borderRadius: 16,
            background: state.turnSeat === oppSeat ? 'rgba(56, 189, 248, 0.06)' : 'rgba(15, 19, 17, 0.78)',
            border: state.turnSeat === oppSeat ? '1.5px solid #38BDF8' : '1px solid #28362D',
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
            gap: 14,
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <div
                className="avatar-badge sm"
                style={{ background: '#23232B', border: '1.5px solid var(--border-strong)', color: '#F4F4F6' }}
              >
                {pvp.opponentName.slice(0, 2).toUpperCase()}
              </div>
              <div>
                <div style={{ fontWeight: 800, fontSize: '0.96rem', display: 'flex', alignItems: 'center', gap: 6 }}>
                  {pvp.opponentName}
                  {oppDoubled && (
                    <span className="tier-chip" style={{ background: 'rgba(234, 179, 8, 0.22)', color: '#FDE047', fontWeight: 800 }}>
                      2x
                    </span>
                  )}
                </div>
                <div style={{ marginTop: 4 }}>
                  <ScorePips score={oppScore} accent="#38BDF8" />
                </div>
              </div>
            </div>

            <div style={{ textAlign: 'right' }}>
              <div
                className="mono"
                style={{
                  fontSize: '1.15rem',
                  fontWeight: 800,
                  color: oppEval.isBust ? 'var(--danger)' : oppEval.total === 21 ? 'var(--success)' : 'var(--ink)',
                }}
              >
                {oppEval.label}
              </div>
              <div
                style={{
                  fontSize: '0.74rem',
                  fontWeight: 700,
                  color:
                    oppStatus === 'bust'
                      ? 'var(--danger)'
                      : oppStatus === 'thinking'
                      ? '#38BDF8'
                      : 'var(--ink-3)',
                }}
              >
                {statusBadgeText(oppStatus)}
              </div>
            </div>
          </div>

          {oppSplitHand ? (
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
              {renderOverlappedHand(oppHand, false)}
              {renderOverlappedHand(oppSplitHand, false)}
            </div>
          ) : (
            renderOverlappedHand(oppHand, false)
          )}

          <div
            style={{
              padding: '10px 12px',
              borderRadius: 10,
              background: 'rgba(10, 10, 12, 0.45)',
              border: '1px solid var(--border)',
              textAlign: 'center',
              fontSize: '0.8rem',
              color: 'var(--ink-2)',
              fontWeight: 600,
            }}
          >
            {oppStatus === 'thinking'
              ? `${pvp.opponentName} is deciding... (${secondsLeft}s)`
              : oppStatus === 'bust'
              ? `${pvp.opponentName} BUSTED`
              : oppStatus === 'stood'
              ? `${pvp.opponentName} stood on ${oppEval.total}`
              : `Waiting for ${pvp.myName}'s turn`}
          </div>
        </div>
      </div>
    </div>
  );
};

export const blackjackModule = defineGameModule({
  id: 'blackjack',
  title: 'Blackjack 1v1',
  subtitle: 'Common Dealer (H17) · First to 3 · 2x Double',
  category: 'Card',
  icon: '🃏',
  accent: '#10B981',
  estimatedTime: '2–4 min',
  description: 'Head-to-head Blackjack vs shared Dealer (Hits Soft 17, Natural Blackjack beats 21). First to 3 wins.',
  Component: BlackjackGame,
});
