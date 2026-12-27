import React, { useEffect, useRef, useState } from 'react';
import { CardView, createDeck, type PlayingCard } from '../../core/cards';
import { defineGameModule, type GameComponentProps } from '../../core/types';
import { sound } from '../../core/sound';

function handValue(cards: PlayingCard[]): { total: number; soft: boolean } {
  let total = 0;
  let aces = 0;
  for (const c of cards) {
    if (c.rank === 14) {
      total += 11;
      aces += 1;
    } else if (c.rank >= 10) {
      total += 10;
    } else {
      total += c.rank;
    }
  }
  while (total > 21 && aces > 0) {
    total -= 10;
    aces -= 1;
  }
  return { total, soft: aces > 0 };
}

const TOTAL_ROUNDS = 5;
const START_BANKROLL = 500;
const BASE_BET = 100;

const BlackjackGame: React.FC<GameComponentProps> = ({ onFinish }) => {
  const [deck, setDeck] = useState<PlayingCard[]>(() => createDeck(true));
  const [bankroll, setBankroll] = useState(START_BANKROLL);
  const [round, setRound] = useState(1);
  const [bet, setBet] = useState(BASE_BET);
  const [playerHand, setPlayerHand] = useState<PlayingCard[]>([]);
  const [dealerHand, setDealerHand] = useState<PlayingCard[]>([]);
  const [phase, setPhase] = useState<'playing' | 'dealer' | 'round_over'>('playing');
  const [roundBanner, setRoundBanner] = useState('Beat the dealer across 5 hands (finish above $500 to win).');
  const finishedRef = useRef(false);

  const finishMatch = (finalBankroll: number) => {
    if (finishedRef.current) return;
    finishedRef.current = true;
    window.setTimeout(() => {
      if (finalBankroll > START_BANKROLL) {
        onFinish({
          outcome: 'win',
          reason: `Finished ahead with $${finalBankroll}!`,
          details: `Profit: +$${finalBankroll - START_BANKROLL}`,
        });
      } else if (finalBankroll < START_BANKROLL) {
        onFinish({
          outcome: 'loss',
          reason: finalBankroll <= 0 ? 'Busted your entire bankroll!' : `Finished down at $${finalBankroll}.`,
          details: `Net: -$${START_BANKROLL - finalBankroll}`,
        });
      } else {
        onFinish({
          outcome: 'draw',
          reason: 'Broke even at $500!',
        });
      }
    }, 900);
  };

  const dealRound = (currentDeck: PlayingCard[], currentBankroll: number, nextRound: number) => {
    if (currentBankroll <= 0 || nextRound > TOTAL_ROUNDS) {
      finishMatch(currentBankroll);
      return;
    }

    let shoe = currentDeck.length < 15 ? createDeck(true) : [...currentDeck];
    const wager = Math.min(BASE_BET, currentBankroll);
    const pCards = [shoe.pop()!, shoe.pop()!];
    const dCards = [shoe.pop()!, shoe.pop()!];

    sound.card();
    setDeck(shoe);
    setBet(wager);
    setBankroll(currentBankroll - wager);
    setPlayerHand(pCards);
    setDealerHand(dCards);
    setRound(nextRound);

    const pVal = handValue(pCards).total;
    const dVal = handValue(dCards).total;

    if (pVal === 21) {
      if (dVal === 21) {
        setPhase('round_over');
        setBankroll(currentBankroll);
        setRoundBanner('Push! Both hit natural Blackjack.');
        sound.draw();
      } else {
        const payout = Math.floor(wager * 2.5);
        const nextBank = currentBankroll - wager + payout;
        setPhase('round_over');
        setBankroll(nextBank);
        setRoundBanner(`BLACKJACK! You win +$${payout - wager} (3:2 payout).`);
        sound.win();
        if (nextRound >= TOTAL_ROUNDS) finishMatch(nextBank);
      }
    } else {
      setPhase('playing');
      setRoundBanner(`Hand ${nextRound} of ${TOTAL_ROUNDS} · Hit, Stand, or Double Down.`);
    }
  };

  useEffect(() => {
    dealRound(deck, START_BANKROLL, 1);
  }, []);

  const settleDealer = (pCards: PlayingCard[], dCards: PlayingCard[], curDeck: PlayingCard[], curBet: number, curBank: number) => {
    const shoe = [...curDeck];
    const dealer = [...dCards];
    while (handValue(dealer).total < 17 && shoe.length > 0) {
      dealer.push(shoe.pop()!);
    }
    setDeck(shoe);
    setDealerHand(dealer);
    setPhase('round_over');

    const pTotal = handValue(pCards).total;
    const dTotal = handValue(dealer).total;
    let nextBank = curBank;

    if (dTotal > 21 || pTotal > dTotal) {
      nextBank = curBank + curBet * 2;
      setBankroll(nextBank);
      setRoundBanner(dTotal > 21 ? `Dealer busts (${dTotal})! You win +$${curBet}.` : `You win ${pTotal} vs ${dTotal} (+$${curBet})!`);
      sound.win();
    } else if (pTotal < dTotal) {
      setRoundBanner(`Dealer wins ${dTotal} vs ${pTotal} (-$${curBet}).`);
      sound.lose();
    } else {
      nextBank = curBank + curBet;
      setBankroll(nextBank);
      setRoundBanner(`Push at ${pTotal}. Bet returned.`);
      sound.draw();
    }

    if (nextBank <= 0 || round >= TOTAL_ROUNDS) {
      finishMatch(nextBank);
    }
  };

  const handleHit = () => {
    if (phase !== 'playing' || finishedRef.current) return;
    const shoe = [...deck];
    const card = shoe.pop()!;
    const nextHand = [...playerHand, card];
    sound.card();
    setDeck(shoe);
    setPlayerHand(nextHand);

    const val = handValue(nextHand).total;
    if (val > 21) {
      setPhase('round_over');
      setRoundBanner(`Bust at ${val}! Dealer takes $${bet}.`);
      sound.lose();
      if (bankroll <= 0 || round >= TOTAL_ROUNDS) {
        finishMatch(bankroll);
      }
    } else if (val === 21) {
      settleDealer(nextHand, dealerHand, shoe, bet, bankroll);
    }
  };

  const handleStand = () => {
    if (phase !== 'playing' || finishedRef.current) return;
    sound.click();
    settleDealer(playerHand, dealerHand, deck, bet, bankroll);
  };

  const handleDouble = () => {
    if (phase !== 'playing' || playerHand.length !== 2 || bankroll < bet || finishedRef.current) return;
    const shoe = [...deck];
    const card = shoe.pop()!;
    const nextHand = [...playerHand, card];
    const nextBet = bet * 2;
    const nextBank = bankroll - bet;

    sound.card();
    setDeck(shoe);
    setPlayerHand(nextHand);
    setBet(nextBet);
    setBankroll(nextBank);

    const val = handValue(nextHand).total;
    if (val > 21) {
      setPhase('round_over');
      setRoundBanner(`Doubled & busted at ${val}! Lost $${nextBet}.`);
      sound.lose();
      if (nextBank <= 0 || round >= TOTAL_ROUNDS) {
        finishMatch(nextBank);
      }
    } else {
      settleDealer(nextHand, dealerHand, shoe, nextBet, nextBank);
    }
  };

  const pInfo = handValue(playerHand);
  const dealerVisibleScore =
    phase === 'playing' && dealerHand.length > 0
      ? handValue([dealerHand[0]]).total
      : handValue(dealerHand).total;

  return (
    <div className="game-surface">
      <div className="game-status-bar">
        <div className="status-pill">
          <span className={`status-dot ${phase === 'playing' ? 'turn-player' : 'turn-ai'}`} />
          <span>{roundBanner}</span>
        </div>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          <span className="elo-pill mono">Hand {round}/{TOTAL_ROUNDS}</span>
          <span className="elo-pill mono" style={{ color: bankroll >= START_BANKROLL ? 'var(--success)' : 'var(--danger)' }}>
            Bankroll · ${bankroll}
          </span>
          <span className="elo-pill mono">Bet · ${bet}</span>
        </div>
      </div>

      <div
        style={{
          borderRadius: 16,
          padding: 28,
          background: '#EFF4F0',
          border: '1px solid #D3DFD5',
          display: 'flex',
          flexDirection: 'column',
          gap: 28,
          alignItems: 'center',
        }}
      >
        {/* Dealer */}
        <div style={{ textAlign: 'center' }}>
          <div style={{ fontSize: '0.86rem', fontWeight: 600, marginBottom: 10, color: 'var(--ink-2)' }}>
            Dealer · <span className="mono" style={{ color: 'var(--ink)' }}>{dealerVisibleScore}{phase === 'playing' ? ' + ?' : ''}</span>
          </div>
          <div style={{ display: 'flex', gap: 10, justifyContent: 'center', flexWrap: 'wrap' }}>
            {dealerHand.map((c, idx) => (
              <CardView key={c.id} card={c} hidden={phase === 'playing' && idx === 1} />
            ))}
          </div>
        </div>

        {/* Player */}
        <div style={{ textAlign: 'center' }}>
          <div style={{ display: 'flex', gap: 10, justifyContent: 'center', flexWrap: 'wrap', marginBottom: 10 }}>
            {playerHand.map((c) => (
              <CardView key={c.id} card={c} />
            ))}
          </div>
          <div style={{ fontSize: '0.92rem', fontWeight: 700, color: 'var(--ink)' }}>
            Your Hand · <span className="mono">{pInfo.total}{pInfo.soft ? ' (Soft)' : ''}</span>
          </div>
        </div>
      </div>

      <div style={{ marginTop: 18, display: 'flex', justifyContent: 'center', gap: 10, flexWrap: 'wrap' }}>
        {phase === 'playing' ? (
          <>
            <button type="button" className="btn btn-primary" onClick={handleHit}>
              Hit
            </button>
            <button type="button" className="btn btn-secondary" onClick={handleStand}>
              Stand
            </button>
            <button
              type="button"
              className="btn btn-success"
              disabled={playerHand.length !== 2 || bankroll < bet}
              onClick={handleDouble}
            >
              Double Down (${bet})
            </button>
          </>
        ) : (
          bankroll > 0 &&
          round < TOTAL_ROUNDS && (
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => dealRound(deck, bankroll, round + 1)}
            >
              Next Hand ({round + 1}/{TOTAL_ROUNDS}) →
            </button>
          )
        )}
      </div>
    </div>
  );
};

export const blackjackModule = defineGameModule({
  id: 'blackjack',
  title: 'Blackjack 21',
  subtitle: '5-Hand Blitz · 3:2 Payout',
  category: 'Mini',
  icon: '🃏',
  accent: '#22c55e',
  estimatedTime: '1–2 min',
  description: 'Hit, Stand, or Double Down across 5 fast hands. Finish above $500 to claim victory.',
  Component: BlackjackGame,
});
