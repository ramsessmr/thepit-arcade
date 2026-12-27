import React, { useEffect, useRef, useState } from 'react';
import { CardView, createDeck, type PlayingCard, rankLabel } from '../../core/cards';
import { defineGameModule, type GameComponentProps } from '../../core/types';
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

const PokerGame: React.FC<GameComponentProps> = ({ onFinish }) => {
  const [playerChips, setPlayerChips] = useState(STARTING_CHIPS);
  const [aiChips, setAiChips] = useState(STARTING_CHIPS);
  const [handNum, setHandNum] = useState(1);
  const [dealerIsPlayer, setDealerIsPlayer] = useState(true);

  const [deck, setDeck] = useState<PlayingCard[]>([]);
  const [playerHole, setPlayerHole] = useState<PlayingCard[]>([]);
  const [aiHole, setAiHole] = useState<PlayingCard[]>([]);
  const [community, setCommunity] = useState<PlayingCard[]>([]);

  const [street, setStreet] = useState<Street>('preflop');
  const [pot, setPot] = useState(0);
  const [playerBet, setPlayerBet] = useState(0);
  const [aiBet, setAiBet] = useState(0);
  const [turn, setTurn] = useState<'player' | 'ai' | 'done'>('player');
  const [actedThisStreet, setActedThisStreet] = useState<{ player: boolean; ai: boolean }>({
    player: false,
    ai: false,
  });
  const [message, setMessage] = useState('Welcome to Heads-Up Hold\'em!');
  const [showdownInfo, setShowdownInfo] = useState<string | null>(null);
  const finishedRef = useRef(false);

  const finishOnce = (outcome: 'win' | 'loss', reason: string, details?: string) => {
    if (finishedRef.current) return;
    finishedRef.current = true;
    onFinish({ outcome, reason, details });
  };

  const startNewHand = (pChips: number, aChips: number, pIsDealer: boolean, nextHandNum: number) => {
    if (pChips <= 0) {
      finishOnce('loss', 'You busted out of chips.', `Played ${nextHandNum - 1} hands`);
      return;
    }
    if (aChips <= 0) {
      finishOnce('win', 'You won all of the AI\'s chips!', `Played ${nextHandNum - 1} hands`);
      return;
    }

    const freshDeck = createDeck(true);
    const pHole = [freshDeck[0], freshDeck[1]];
    const aHole = [freshDeck[2], freshDeck[3]];
    const rest = freshDeck.slice(4);

    const pBlind = Math.min(pChips, pIsDealer ? SMALL_BLIND : BIG_BLIND);
    const aBlind = Math.min(aChips, pIsDealer ? BIG_BLIND : SMALL_BLIND);

    sound.card();
    setDeck(rest);
    setPlayerHole(pHole);
    setAiHole(aHole);
    setCommunity([]);
    setPlayerChips(pChips - pBlind);
    setAiChips(aChips - aBlind);
    setPlayerBet(pBlind);
    setAiBet(aBlind);
    setPot(pBlind + aBlind);
    setStreet('preflop');
    setHandNum(nextHandNum);
    setDealerIsPlayer(pIsDealer);
    setShowdownInfo(null);
    setActedThisStreet({ player: false, ai: false });

    const firstToAct = pIsDealer ? 'player' : 'ai';
    setTurn(firstToAct);
    setMessage(
      `Hand #${nextHandNum} · Blinds $${SMALL_BLIND}/$${BIG_BLIND}. ${
        firstToAct === 'player' ? 'Your action!' : 'AI to act...'
      }`
    );
  };

  useEffect(() => {
    startNewHand(STARTING_CHIPS, STARTING_CHIPS, true, 1);
  }, []);

  const resolveShowdown = (
    pHole: PlayingCard[],
    aHole: PlayingCard[],
    board: PlayingCard[],
    currentPot: number,
    pChips: number,
    aChips: number
  ) => {
    const pEval = evaluateBestHand([...pHole, ...board]);
    const aEval = evaluateBestHand([...aHole, ...board]);
    const cmp = compareHands(pEval, aEval);

    let nextP = pChips;
    let nextA = aChips;
    let summary = '';

    if (cmp > 0) {
      nextP += currentPot;
      summary = `You win $${currentPot} with ${pEval.label} (AI had ${aEval.label})`;
      sound.win();
    } else if (cmp < 0) {
      nextA += currentPot;
      summary = `AI wins $${currentPot} with ${aEval.label} (You had ${pEval.label})`;
      sound.lose();
    } else {
      const half = Math.floor(currentPot / 2);
      nextP += half;
      nextA += currentPot - half;
      summary = `Split Pot ($${currentPot}) — both have ${pEval.label}`;
      sound.draw();
    }

    setPlayerChips(nextP);
    setAiChips(nextA);
    setStreet('showdown');
    setTurn('done');
    setShowdownInfo(summary);
    setMessage(summary);

    if (nextP <= 0) {
      window.setTimeout(() => finishOnce('loss', 'You busted out at showdown!', summary), 1100);
    } else if (nextA <= 0) {
      window.setTimeout(() => finishOnce('win', 'You busted the AI at showdown!', summary), 1100);
    }
  };

  const advanceStreet = (
    curStreet: Street,
    curDeck: PlayingCard[],
    curCommunity: PlayingCard[],
    curPot: number,
    pChips: number,
    aChips: number
  ) => {
    sound.card();
    if (curStreet === 'river') {
      resolveShowdown(playerHole, aiHole, curCommunity, curPot, pChips, aChips);
      return;
    }

    let addCount = 1;
    let nextStreet: Street = 'turn';
    if (curStreet === 'preflop') {
      addCount = 3;
      nextStreet = 'flop';
    } else if (curStreet === 'flop') {
      addCount = 1;
      nextStreet = 'turn';
    } else if (curStreet === 'turn') {
      addCount = 1;
      nextStreet = 'river';
    }

    const dealt = curDeck.slice(0, addCount);
    const nextDeck = curDeck.slice(addCount);
    const nextBoard = [...curCommunity, ...dealt];

    setDeck(nextDeck);
    setCommunity(nextBoard);
    setStreet(nextStreet);
    setPlayerBet(0);
    setAiBet(0);
    setActedThisStreet({ player: false, ai: false });

    // If either player is all-in, run out the remaining board automatically
    if (pChips === 0 || aChips === 0) {
      window.setTimeout(() => {
        advanceStreet(nextStreet, nextDeck, nextBoard, curPot, pChips, aChips);
      }, 650);
      return;
    }

    // Post-flop: non-dealer acts first
    const nextActor = dealerIsPlayer ? 'ai' : 'player';
    setTurn(nextActor);
    setMessage(`${nextStreet.toUpperCase()} dealt. ${nextActor === 'player' ? 'Your action!' : 'AI to act...'}`);
  };

  const handlePlayerAction = (action: 'fold' | 'call' | 'raise', raiseBy = BIG_BLIND) => {
    if (turn !== 'player' || street === 'showdown' || finishedRef.current) return;

    if (action === 'fold') {
      sound.lose();
      const nextA = aiChips + pot;
      setAiChips(nextA);
      setStreet('showdown');
      setTurn('done');
      const msg = `You folded. AI takes $${pot}.`;
      setShowdownInfo(msg);
      setMessage(msg);
      if (playerChips <= 0) {
        window.setTimeout(() => finishOnce('loss', 'You ran out of chips.'), 900);
      }
      return;
    }

    const toCall = Math.max(0, aiBet - playerBet);

    if (action === 'call') {
      const paid = Math.min(playerChips, toCall);
      const nextPChips = playerChips - paid;
      const nextPBet = playerBet + paid;
      const nextPot = pot + paid;
      const nextActed = { ...actedThisStreet, player: true };

      sound.click();
      setPlayerChips(nextPChips);
      setPlayerBet(nextPBet);
      setPot(nextPot);
      setActedThisStreet(nextActed);

      if (nextActed.ai && (nextPBet === aiBet || nextPChips === 0)) {
        advanceStreet(street, deck, community, nextPot, nextPChips, aiChips);
      } else {
        setTurn('ai');
        setMessage(paid === 0 ? 'You checked. AI to act...' : `You called $${paid}. AI to act...`);
      }
      return;
    }

    // Raise
    const totalNeeded = toCall + raiseBy;
    const paid = Math.min(playerChips, Math.max(toCall + BIG_BLIND, totalNeeded));
    const nextPChips = playerChips - paid;
    const nextPBet = playerBet + paid;
    const nextPot = pot + paid;

    sound.move();
    setPlayerChips(nextPChips);
    setPlayerBet(nextPBet);
    setPot(nextPot);
    setActedThisStreet({ player: true, ai: false });
    setTurn('ai');
    setMessage(`You raised to $${nextPBet}. AI to act...`);
  };

  // AI turn
  useEffect(() => {
    if (turn !== 'ai' || street === 'showdown' || finishedRef.current) return;

    const timer = window.setTimeout(() => {
      if (finishedRef.current) return;
      const toCall = Math.max(0, playerBet - aiBet);
      const strength = estimateAiStrength(aiHole, community);
      const potOdds = toCall > 0 ? toCall / Math.max(1, pot + toCall) : 0;
      const rand = Math.random();

      // Fold weak hand facing significant bet
      if (toCall > 0 && strength < potOdds + 0.14 && rand > 0.15) {
        sound.win();
        const nextP = playerChips + pot;
        setPlayerChips(nextP);
        setStreet('showdown');
        setTurn('done');
        const msg = `AI folded! You win $${pot}.`;
        setShowdownInfo(msg);
        setMessage(msg);
        if (aiChips <= 0) {
          window.setTimeout(() => finishOnce('win', 'AI busted out!'), 900);
        }
        return;
      }

      // Raise with strong hand or occasional semi-bluff
      const canRaise = aiChips > toCall + BIG_BLIND && playerChips > 0;
      if (canRaise && (strength > 0.72 || (toCall === 0 && strength > 0.56 && rand < 0.4) || rand < 0.1)) {
        const extra = Math.min(aiChips - toCall, Math.max(BIG_BLIND, Math.round((pot * 0.6) / 10) * 10));
        const paid = Math.min(aiChips, toCall + extra);
        const nextAChips = aiChips - paid;
        const nextABet = aiBet + paid;
        const nextPot = pot + paid;

        sound.move();
        setAiChips(nextAChips);
        setAiBet(nextABet);
        setPot(nextPot);
        setActedThisStreet({ player: false, ai: true });
        setTurn('player');
        setMessage(`AI raised to $${nextABet}. Your action!`);
        return;
      }

      // Check or Call
      const paid = Math.min(aiChips, toCall);
      const nextAChips = aiChips - paid;
      const nextABet = aiBet + paid;
      const nextPot = pot + paid;
      const nextActed = { ...actedThisStreet, ai: true };

      sound.click();
      setAiChips(nextAChips);
      setAiBet(nextABet);
      setPot(nextPot);
      setActedThisStreet(nextActed);

      if (nextActed.player && (nextABet === playerBet || nextAChips === 0)) {
        advanceStreet(street, deck, community, nextPot, playerChips, nextAChips);
      } else {
        setTurn('player');
        setMessage(paid === 0 ? 'AI checked. Your action!' : `AI called $${paid}. Your action!`);
      }
    }, 680);

    return () => window.clearTimeout(timer);
  }, [turn, street]);

  const toCall = Math.max(0, aiBet - playerBet);
  const playerCurrentHand = playerHole.length === 2 ? evaluateBestHand([...playerHole, ...community]) : null;

  return (
    <div className="game-surface">
      <div className="game-status-bar">
        <div className="status-pill">
          <span className={`status-dot ${turn === 'player' ? 'turn-player' : 'turn-ai'}`} />
          <span>{message}</span>
        </div>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          <span className="elo-pill mono">Hand #{handNum}</span>
          <span className="elo-pill mono" style={{ background: '#F4F4F6', color: '#0B0B0D', borderColor: '#F4F4F6' }}>
            Pot · ${pot}
          </span>
        </div>
      </div>

      {/* Editorial Felt Table */}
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
        {/* AI Area */}
        <div style={{ textAlign: 'center' }}>
          <div style={{ fontSize: '0.86rem', fontWeight: 600, marginBottom: 8, color: 'var(--ink-2)' }}>
            AI Bot · <span className="mono" style={{ color: 'var(--ink)' }}>${aiChips}</span>{' '}
            {!dealerIsPlayer && <span className="tier-chip" style={{ background: '#24242C', color: '#F4F4F6' }}>Dealer</span>}
            {aiBet > 0 && <span className="mono" style={{ marginLeft: 8, color: 'var(--warning)' }}>Bet ${aiBet}</span>}
          </div>
          <div style={{ display: 'flex', gap: 8, justifyContent: 'center' }}>
            {aiHole.map((c) => (
              <CardView key={c.id} card={c} hidden={street !== 'showdown'} />
            ))}
          </div>
        </div>

        {/* Community Board */}
        <div style={{ textAlign: 'center' }}>
          <div style={{ fontSize: '0.75rem', fontWeight: 600, color: 'var(--ink-3)', marginBottom: 8 }}>
            Community · {street.charAt(0).toUpperCase() + street.slice(1)}
          </div>
          <div style={{ display: 'flex', gap: 8, justifyContent: 'center', flexWrap: 'wrap', minHeight: 98 }}>
            {[0, 1, 2, 3, 4].map((idx) =>
              community[idx] ? (
                <CardView key={community[idx].id} card={community[idx]} />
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

        {/* Player Area */}
        <div style={{ textAlign: 'center' }}>
          <div style={{ display: 'flex', gap: 8, justifyContent: 'center', marginBottom: 8 }}>
            {playerHole.map((c) => (
              <CardView key={c.id} card={c} />
            ))}
          </div>
          <div style={{ fontSize: '0.88rem', fontWeight: 700, color: 'var(--ink)' }}>
            You · <span className="mono">${playerChips}</span>{' '}
            {dealerIsPlayer && <span className="tier-chip" style={{ background: '#24242C', color: '#F4F4F6' }}>Dealer</span>}
            {playerBet > 0 && <span className="mono" style={{ marginLeft: 8, color: 'var(--success)' }}>Bet ${playerBet}</span>}
          </div>
          {playerCurrentHand && (
            <div style={{ fontSize: '0.82rem', color: 'var(--ink-2)', marginTop: 4, fontWeight: 600 }}>
              Best Hand: <strong style={{ color: 'var(--ink)' }}>{playerCurrentHand.label}</strong>
            </div>
          )}
        </div>
      </div>

      {/* Betting Controls */}
      <div style={{ marginTop: 16, display: 'flex', justifyContent: 'center', gap: 10, flexWrap: 'wrap' }}>
        {street === 'showdown' && playerChips > 0 && aiChips > 0 ? (
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => startNewHand(playerChips, aiChips, !dealerIsPlayer, handNum + 1)}
          >
            Deal Next Hand →
          </button>
        ) : (
          <>
            <button
              type="button"
              className="btn btn-danger"
              disabled={turn !== 'player'}
              onClick={() => handlePlayerAction('fold')}
            >
              Fold
            </button>
            <button
              type="button"
              className="btn btn-secondary"
              disabled={turn !== 'player'}
              onClick={() => handlePlayerAction('call')}
            >
              {toCall === 0 ? 'Check' : `Call $${Math.min(playerChips, toCall)}`}
            </button>
            <button
              type="button"
              className="btn btn-primary"
              disabled={turn !== 'player' || playerChips <= toCall}
              onClick={() => handlePlayerAction('raise', BIG_BLIND)}
            >
              Raise +${BIG_BLIND}
            </button>
            <button
              type="button"
              className="btn btn-primary"
              disabled={turn !== 'player' || playerChips <= toCall + BIG_BLIND}
              onClick={() => handlePlayerAction('raise', Math.max(BIG_BLIND * 2, Math.round(pot / 2)))}
            >
              Raise 1/2 Pot
            </button>
            <button
              type="button"
              className="btn btn-success"
              disabled={turn !== 'player' || playerChips <= toCall}
              onClick={() => handlePlayerAction('raise', playerChips)}
            >
              All-In (${playerChips})
            </button>
          </>
        )}
      </div>

      {showdownInfo && (
        <div
          style={{
            marginTop: 14,
            textAlign: 'center',
            fontSize: '0.9rem',
            color: 'var(--ink)',
            fontWeight: 600,
          }}
        >
          {showdownInfo}
        </div>
      )}
    </div>
  );
};

export const pokerModule = defineGameModule({
  id: 'poker',
  title: 'Texas Hold\'em',
  subtitle: 'Heads-Up · $1,000 Stack',
  category: 'Card',
  icon: '♠️',
  accent: '#ec4899',
  estimatedTime: '2–5 min',
  description: 'Heads-up No-Limit Hold\'em with full 7-card hand evaluation and betting AI.',
  Component: PokerGame,
});
