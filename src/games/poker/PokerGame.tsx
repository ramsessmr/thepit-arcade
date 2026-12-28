import React, { useEffect, useRef } from 'react';
import { CardView, createDeck, type PlayingCard, rankLabel } from '../../core/cards';
import { defineGameModule, type GameComponentProps } from '../../core/types';
import { usePvpState } from '../../core/pvp';
import { sound } from '../../core/sound';

interface EvaluatedHand {
  category: number; // 8=Straight Flush ... 0=High Card
  tiebreakers: number[];
  label: string;
}

const HAND_NAMES = [
  'High Card',
  'One Pair',
  'Two Pair',
  'Three of a Kind',
  'Straight',
  'Flush',
  'Full House',
  'Four of a Kind',
  'Straight Flush',
];

function evaluateFive(cards: PlayingCard[]): EvaluatedHand {
  const ranks = cards.map((c) => c.rank).sort((a, b) => b - a);
  const isFlush = cards.every((c) => c.suit === cards[0].suit);

  // Straight check
  const uniqueRanks = Array.from(new Set(ranks));
  let isStraight = false;
  let straightHigh = 0;
  if (uniqueRanks.length === 5) {
    if (uniqueRanks[0] - uniqueRanks[4] === 4) {
      isStraight = true;
      straightHigh = uniqueRanks[0];
    } else if (
      uniqueRanks[0] === 14 &&
      uniqueRanks[1] === 5 &&
      uniqueRanks[2] === 4 &&
      uniqueRanks[3] === 3 &&
      uniqueRanks[4] === 2
    ) {
      isStraight = true;
      straightHigh = 5;
    }
  }

  const counts = new Map<number, number>();
  for (const r of ranks) counts.set(r, (counts.get(r) || 0) + 1);
  const groups = Array.from(counts.entries()).sort((a, b) => b[1] - a[1] || b[0] - a[0]);

  if (isStraight && isFlush) {
    const label = straightHigh === 14 ? 'Royal Flush' : `Straight Flush (${rankLabel(straightHigh as PlayingCard['rank'])} high)`;
    return { category: 8, tiebreakers: [straightHigh], label };
  }
  if (groups[0][1] === 4) {
    return {
      category: 7,
      tiebreakers: [groups[0][0], groups[1][0]],
      label: `Four of a Kind (${rankLabel(groups[0][0] as PlayingCard['rank'])}s)`,
    };
  }
  if (groups[0][1] === 3 && groups[1][1] === 2) {
    return {
      category: 6,
      tiebreakers: [groups[0][0], groups[1][0]],
      label: `Full House (${rankLabel(groups[0][0] as PlayingCard['rank'])}s full of ${rankLabel(groups[1][0] as PlayingCard['rank'])}s)`,
    };
  }
  if (isFlush) {
    return { category: 5, tiebreakers: ranks, label: `Flush (${rankLabel(ranks[0] as PlayingCard['rank'])} high)` };
  }
  if (isStraight) {
    return { category: 4, tiebreakers: [straightHigh], label: `Straight (${rankLabel(straightHigh as PlayingCard['rank'])} high)` };
  }
  if (groups[0][1] === 3) {
    return {
      category: 3,
      tiebreakers: [groups[0][0], groups[1][0], groups[2][0]],
      label: `Three of a Kind (${rankLabel(groups[0][0] as PlayingCard['rank'])}s)`,
    };
  }
  if (groups[0][1] === 2 && groups[1][1] === 2) {
    return {
      category: 2,
      tiebreakers: [groups[0][0], groups[1][0], groups[2][0]],
      label: `Two Pair (${rankLabel(groups[0][0] as PlayingCard['rank'])}s & ${rankLabel(groups[1][0] as PlayingCard['rank'])}s)`,
    };
  }
  if (groups[0][1] === 2) {
    return {
      category: 1,
      tiebreakers: [groups[0][0], groups[1][0], groups[2][0], groups[3][0]],
      label: `Pair of ${rankLabel(groups[0][0] as PlayingCard['rank'])}s`,
    };
  }
  return {
    category: 0,
    tiebreakers: ranks,
    label: `${HAND_NAMES[0]} (${rankLabel(ranks[0] as PlayingCard['rank'])})`,
  };
}

function compareHands(a: EvaluatedHand, b: EvaluatedHand): number {
  if (a.category !== b.category) return a.category - b.category;
  const len = Math.max(a.tiebreakers.length, b.tiebreakers.length);
  for (let i = 0; i < len; i++) {
    const diff = (a.tiebreakers[i] || 0) - (b.tiebreakers[i] || 0);
    if (diff !== 0) return diff;
  }
  return 0;
}

function evaluateBestHand(cards: PlayingCard[]): EvaluatedHand {
  if (cards.length < 5) {
    // Fallback for preflop display
    const sorted = [...cards].sort((a, b) => b.rank - a.rank);
    if (sorted.length === 2 && sorted[0].rank === sorted[1].rank) {
      return {
        category: 1,
        tiebreakers: [sorted[0].rank],
        label: `Pocket ${rankLabel(sorted[0].rank)}s`,
      };
    }
    return {
      category: 0,
      tiebreakers: sorted.map((c) => c.rank),
      label: `${rankLabel(sorted[0].rank)} High`,
    };
  }
  let best: EvaluatedHand | null = null;
  const n = cards.length;
  for (let a = 0; a < n - 4; a++) {
    for (let b = a + 1; b < n - 3; b++) {
      for (let c = b + 1; c < n - 2; c++) {
        for (let d = c + 1; d < n - 1; d++) {
          for (let e = d + 1; e < n; e++) {
            const ev = evaluateFive([cards[a], cards[b], cards[c], cards[d], cards[e]]);
            if (!best || compareHands(ev, best) > 0) best = ev;
          }
        }
      }
    }
  }
  return best!;
}

function estimateAiStrength(hole: PlayingCard[], board: PlayingCard[]): number {
  if (board.length === 0) {
    const [c1, c2] = hole;
    const high = Math.max(c1.rank, c2.rank);
    const low = Math.min(c1.rank, c2.rank);
    const paired = c1.rank === c2.rank;
    const suited = c1.suit === c2.suit;
    const connected = high - low <= 2;
    let s = (high + low) / 28;
    if (paired) s += 0.36 + (high / 14) * 0.2;
    if (suited) s += 0.08;
    if (connected) s += 0.06;
    return Math.min(0.98, s);
  }
  const ev = evaluateBestHand([...hole, ...board]);
  const baseByCat = [0.22, 0.46, 0.68, 0.78, 0.85, 0.89, 0.94, 0.97, 0.99];
  let s = baseByCat[ev.category] || 0.25;
  if (ev.category === 1 && ev.tiebreakers[0] >= 11) s += 0.1;
  return Math.min(0.99, s);
}

type Street = 'preflop' | 'flop' | 'turn' | 'river' | 'showdown';

const STARTING_CHIPS = 1000;
const SMALL_BLIND = 20;
const BIG_BLIND = 40;

interface PokerPvpState extends Record<string, unknown> {
  chips: [number, number];
  handNum: number;
  dealerSeat: 0 | 1;
  deck: PlayingCard[];
  holes: [PlayingCard[], PlayingCard[]];
  community: PlayingCard[];
  street: Street;
  pot: number;
  bets: [number, number];
  turnSeat: 0 | 1 | -1;
  acted: [boolean, boolean];
  message: string;
  showdownInfo: string | null;
}

function createDealtHand(
  chips: [number, number],
  dealerSeat: 0 | 1,
  handNum: number
): PokerPvpState {
  const freshDeck = createDeck(true);
  const h0 = [freshDeck[0], freshDeck[1]];
  const h1 = [freshDeck[2], freshDeck[3]];
  const rest = freshDeck.slice(4);

  const b0 = Math.min(chips[0], dealerSeat === 0 ? SMALL_BLIND : BIG_BLIND);
  const b1 = Math.min(chips[1], dealerSeat === 1 ? SMALL_BLIND : BIG_BLIND);

  return {
    chips: [chips[0] - b0, chips[1] - b1],
    handNum,
    dealerSeat,
    deck: rest,
    holes: [h0, h1],
    community: [],
    street: 'preflop',
    pot: b0 + b1,
    bets: [b0, b1],
    turnSeat: dealerSeat,
    acted: [false, false],
    message: `Hand #${handNum} · Blinds $${SMALL_BLIND}/$${BIG_BLIND}.`,
    showdownInfo: null,
  };
}

const PokerGame: React.FC<GameComponentProps> = ({ onFinish, pvp }) => {
  const { state, ready, remoteFinish, commitState } = usePvpState<PokerPvpState>(pvp, () =>
    createDealtHand([STARTING_CHIPS, STARTING_CHIPS], 0, 1)
  );

  const finishedRef = useRef(false);
  const mySeat = pvp.mySeat;
  const oppSeat: 0 | 1 = mySeat === 0 ? 1 : 0;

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

  if (!ready || !state) {
    return (
      <div className="game-surface" style={{ textAlign: 'center', padding: 48, color: 'var(--ink-2)' }}>
        Syncing live 1v1 Texas Hold&apos;em table with {pvp.opponentName}...
      </div>
    );
  }

  const isMyTurn = state.turnSeat === mySeat && state.street !== 'showdown' && !finishedRef.current;

  const resolveShowdownState = (s: PokerPvpState): { next: PokerPvpState; winnerSeat?: 0 | 1 } => {
    const e0 = evaluateBestHand([...s.holes[0], ...s.community]);
    const e1 = evaluateBestHand([...s.holes[1], ...s.community]);
    const cmp = compareHands(e0, e1);

    const nextChips: [number, number] = [...s.chips] as [number, number];
    let summary = '';

    if (cmp > 0) {
      nextChips[0] += s.pot;
      summary = `Seat 1 wins $${s.pot} with ${e0.label} (vs ${e1.label})`;
    } else if (cmp < 0) {
      nextChips[1] += s.pot;
      summary = `Seat 2 wins $${s.pot} with ${e1.label} (vs ${e0.label})`;
    } else {
      const half = Math.floor(s.pot / 2);
      nextChips[0] += half;
      nextChips[1] += s.pot - half;
      summary = `Split Pot ($${s.pot}) — both have ${e0.label}`;
    }

    const next: PokerPvpState = {
      ...s,
      chips: nextChips,
      street: 'showdown',
      turnSeat: -1,
      showdownInfo: summary,
      message: summary,
    };

    const winnerSeat = nextChips[0] <= 0 ? 1 : nextChips[1] <= 0 ? 0 : undefined;
    return { next, winnerSeat };
  };

  const advanceStreetState = (s: PokerPvpState): { next: PokerPvpState; winnerSeat?: 0 | 1 } => {
    let working = { ...s };

    while (true) {
      if (working.street === 'river') {
        return resolveShowdownState(working);
      }
      const addCount = working.street === 'preflop' ? 3 : 1;
      const nextStreet: Street =
        working.street === 'preflop'
          ? 'flop'
          : working.street === 'flop'
          ? 'turn'
          : 'river';
      const dealt = working.deck.slice(0, addCount);
      working = {
        ...working,
        deck: working.deck.slice(addCount),
        community: [...working.community, ...dealt],
        street: nextStreet,
        bets: [0, 0],
        acted: [false, false],
        turnSeat: working.dealerSeat === 0 ? 1 : 0,
        message: `${nextStreet.toUpperCase()} dealt.`,
      };

      // If either player is all-in, run out remaining streets straight to showdown
      if (working.chips[0] === 0 || working.chips[1] === 0) {
        continue;
      }
      return { next: working };
    }
  };

  const handleAction = (action: 'fold' | 'call' | 'raise', raiseBy = BIG_BLIND) => {
    if (!isMyTurn) return;

    if (action === 'fold') {
      sound.lose();
      const nextChips: [number, number] = [...state.chips] as [number, number];
      nextChips[oppSeat] += state.pot;
      const msg = `${pvp.myName} folded. ${pvp.opponentName} takes $${state.pot}.`;
      const nextState: PokerPvpState = {
        ...state,
        chips: nextChips,
        street: 'showdown',
        turnSeat: -1,
        showdownInfo: msg,
        message: msg,
      };
      if (nextChips[mySeat] <= 0) {
        void commitState(nextState, { winnerSeat: oppSeat, reason: `${pvp.myName} busted out of chips.` });
        finishOnce('loss', 'You busted out of chips.');
      } else {
        void commitState(nextState);
      }
      return;
    }

    const toCall = Math.max(0, state.bets[oppSeat] - state.bets[mySeat]);

    if (action === 'call') {
      const paid = Math.min(state.chips[mySeat], toCall);
      const nextChips: [number, number] = [...state.chips] as [number, number];
      const nextBets: [number, number] = [...state.bets] as [number, number];
      const nextActed: [boolean, boolean] = [...state.acted] as [boolean, boolean];
      nextChips[mySeat] -= paid;
      nextBets[mySeat] += paid;
      nextActed[mySeat] = true;
      const nextPot = state.pot + paid;

      sound.click();
      const midState: PokerPvpState = {
        ...state,
        chips: nextChips,
        bets: nextBets,
        pot: nextPot,
        acted: nextActed,
        turnSeat: oppSeat,
        message: paid === 0 ? `${pvp.myName} checked.` : `${pvp.myName} called $${paid}.`,
      };

      if (nextActed[oppSeat] && (nextBets[mySeat] === nextBets[oppSeat] || nextChips[mySeat] === 0)) {
        const { next, winnerSeat } = advanceStreetState(midState);
        if (winnerSeat !== undefined) {
          const reason = `${winnerSeat === mySeat ? pvp.myName : pvp.opponentName} won all chips at showdown!`;
          void commitState(next, { winnerSeat, reason });
          finishOnce(winnerSeat === mySeat ? 'win' : 'loss', reason, next.showdownInfo || undefined);
        } else {
          void commitState(next);
        }
      } else {
        void commitState(midState);
      }
      return;
    }

    // Raise
    const totalNeeded = toCall + raiseBy;
    const paid = Math.min(state.chips[mySeat], Math.max(toCall + BIG_BLIND, totalNeeded));
    const nextChips: [number, number] = [...state.chips] as [number, number];
    const nextBets: [number, number] = [...state.bets] as [number, number];
    nextChips[mySeat] -= paid;
    nextBets[mySeat] += paid;

    sound.move();
    const nextActed: [boolean, boolean] = mySeat === 0 ? [true, false] : [false, true];
    void commitState({
      ...state,
      chips: nextChips,
      bets: nextBets,
      pot: state.pot + paid,
      acted: nextActed,
      turnSeat: oppSeat,
      message: `${pvp.myName} raised to $${nextBets[mySeat]}.`,
    });
  };

  const handleDealNextHand = () => {
    sound.card();
    const nextDealer: 0 | 1 = state.dealerSeat === 0 ? 1 : 0;
    void commitState(createDealtHand(state.chips, nextDealer, state.handNum + 1));
  };

  const myChips = state.chips[mySeat];
  const oppChips = state.chips[oppSeat];
  const myBet = state.bets[mySeat];
  const oppBet = state.bets[oppSeat];
  const myHole = state.holes[mySeat];
  const oppHole = state.holes[oppSeat];
  const toCall = Math.max(0, oppBet - myBet);
  const myCurrentHand = myHole.length === 2 ? evaluateBestHand([...myHole, ...state.community]) : null;

  return (
    <div className="game-surface">
      <div className="game-status-bar">
        <div className="status-pill">
          <span className={`status-dot ${isMyTurn ? 'turn-player' : 'turn-ai'}`} />
          <span>{state.message}</span>
        </div>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          <span className="elo-pill mono">Hand #{state.handNum}</span>
          <span className="elo-pill mono" style={{ background: '#F4F4F6', color: '#0B0B0D', borderColor: '#F4F4F6' }}>
            Pot · ${state.pot}
          </span>
        </div>
      </div>

      <div
        style={{
          borderRadius: 16,
          padding: 26,
          background: '#171E1A',
          border: '1px solid #26332B',
          display: 'flex',
          flexDirection: 'column',
          gap: 22,
          alignItems: 'center',
        }}
      >
        <div style={{ textAlign: 'center' }}>
          <div style={{ fontSize: '0.86rem', fontWeight: 600, marginBottom: 8, color: 'var(--ink-2)' }}>
            {pvp.opponentName} · <span className="mono" style={{ color: 'var(--ink)' }}>${oppChips}</span>{' '}
            {state.dealerSeat === oppSeat && <span className="tier-chip" style={{ background: '#24242C', color: '#F4F4F6' }}>Dealer</span>}
            {oppBet > 0 && <span className="mono" style={{ marginLeft: 8, color: 'var(--warning)' }}>Bet ${oppBet}</span>}
          </div>
          <div style={{ display: 'flex', gap: 8, justifyContent: 'center' }}>
            {oppHole.map((c) => (
              <CardView key={c.id} card={c} hidden={state.street !== 'showdown'} />
            ))}
          </div>
        </div>

        <div style={{ textAlign: 'center' }}>
          <div style={{ fontSize: '0.75rem', fontWeight: 600, color: 'var(--ink-3)', marginBottom: 8 }}>
            Community · {state.street.charAt(0).toUpperCase() + state.street.slice(1)}
          </div>
          <div style={{ display: 'flex', gap: 8, justifyContent: 'center', flexWrap: 'wrap', minHeight: 98 }}>
            {[0, 1, 2, 3, 4].map((idx) =>
              state.community[idx] ? (
                <CardView key={state.community[idx].id} card={state.community[idx]} />
              ) : (
                <div
                  key={idx}
                  className="playing-card"
                  style={{
                    background: 'rgba(255,255,255,0.04)',
                    border: '1px dashed #324439',
                    boxShadow: 'none',
                  }}
                />
              )
            )}
          </div>
        </div>

        <div style={{ textAlign: 'center' }}>
          <div style={{ display: 'flex', gap: 8, justifyContent: 'center', marginBottom: 8 }}>
            {myHole.map((c) => (
              <CardView key={c.id} card={c} />
            ))}
          </div>
          <div style={{ fontSize: '0.88rem', fontWeight: 700, color: 'var(--ink)' }}>
            You · <span className="mono">${myChips}</span>{' '}
            {state.dealerSeat === mySeat && <span className="tier-chip" style={{ background: '#24242C', color: '#F4F4F6' }}>Dealer</span>}
            {myBet > 0 && <span className="mono" style={{ marginLeft: 8, color: 'var(--success)' }}>Bet ${myBet}</span>}
          </div>
          {myCurrentHand && (
            <div style={{ fontSize: '0.82rem', color: 'var(--ink-2)', marginTop: 4, fontWeight: 600 }}>
              Best Hand: <strong style={{ color: 'var(--ink)' }}>{myCurrentHand.label}</strong>
            </div>
          )}
        </div>
      </div>

      <div style={{ marginTop: 16, display: 'flex', justifyContent: 'center', gap: 10, flexWrap: 'wrap' }}>
        {state.street === 'showdown' && myChips > 0 && oppChips > 0 ? (
          <button type="button" className="btn btn-primary" onClick={handleDealNextHand}>
            Deal Next Hand →
          </button>
        ) : (
          <>
            <button type="button" className="btn btn-danger" disabled={!isMyTurn} onClick={() => handleAction('fold')}>
              Fold
            </button>
            <button type="button" className="btn btn-secondary" disabled={!isMyTurn} onClick={() => handleAction('call')}>
              {toCall === 0 ? 'Check' : `Call $${Math.min(myChips, toCall)}`}
            </button>
            <button type="button" className="btn btn-primary" disabled={!isMyTurn || myChips <= toCall} onClick={() => handleAction('raise', BIG_BLIND)}>
              Raise +${BIG_BLIND}
            </button>
            <button type="button" className="btn btn-primary" disabled={!isMyTurn || myChips <= toCall + BIG_BLIND} onClick={() => handleAction('raise', Math.max(BIG_BLIND * 2, Math.round(state.pot / 2)))}>
              Raise 1/2 Pot
            </button>
            <button type="button" className="btn btn-success" disabled={!isMyTurn || myChips <= toCall} onClick={() => handleAction('raise', myChips)}>
              All-In (${myChips})
            </button>
          </>
        )}
      </div>

      {state.showdownInfo && (
        <div style={{ marginTop: 14, textAlign: 'center', fontSize: '0.9rem', color: 'var(--ink)', fontWeight: 600 }}>
          {state.showdownInfo}
        </div>
      )}
    </div>
  );
};

export const pokerModule = defineGameModule({
  id: 'poker',
  title: 'Texas Hold\'em',
  subtitle: 'Live 1v1 Heads-Up · $1,000 Stack',
  category: 'Card',
  icon: '♠️',
  accent: '#ec4899',
  estimatedTime: '2–5 min',
  description: 'Real-time 1v1 Heads-Up No-Limit Hold\'em with live betting and 7-card hand evaluation.',
  Component: PokerGame,
});
