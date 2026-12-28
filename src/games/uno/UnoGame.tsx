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
  hasDrawnThisTurn: boolean;
  statusMsg: string;
}

const UNO_COLORS: UnoColor[] = ['red', 'yellow', 'green', 'blue'];

const UNO_COLOR_HEX: Record<UnoColor, { bg: string; border: string; text: string; label: string }> = {
  red: { bg: '#DC2626', border: '#F87171', text: '#FFFFFF', label: 'Red' },
  yellow: { bg: '#CA8A04', border: '#FDE047', text: '#FFFFFF', label: 'Yellow' },
  green: { bg: '#16A34A', border: '#4ADE80', text: '#FFFFFF', label: 'Green' },
  blue: { bg: '#2563EB', border: '#60A5FA', text: '#FFFFFF', label: 'Blue' },
};

function createUnoDeck(): UnoCard[] {
  const deck: UnoCard[] = [];
  let seq = 0;
  for (const color of UNO_COLORS) {
    deck.push({ id: `u-${seq++}`, color, value: '0' });
    const doubled: UnoValue[] = ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'skip', 'reverse', 'draw2'];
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

function cardDisplayLabel(v: UnoValue): string {
  if (v === 'skip') return '⊘';
  if (v === 'reverse') return '⇄';
  if (v === 'draw2') return '+2';
  if (v === 'wild') return '★';
  if (v === 'wild4') return '+4';
  return v;
}

function cardSubLabel(v: UnoValue): string {
  if (v === 'skip') return 'SKIP';
  if (v === 'reverse') return 'REV';
  if (v === 'draw2') return 'DRAW 2';
  if (v === 'wild') return 'WILD';
  if (v === 'wild4') return 'WILD +4';
  return '';
}

function canPlayUnoCard(card: UnoCard, topCard: UnoCard, activeColor: UnoColor): boolean {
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
    (c) => c.color !== 'wild' && !['skip', 'reverse', 'draw2'].includes(c.value)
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
    statusMsg: 'Match color, number, or play a Wild! First to 0 cards wins.',
  };
}

const UnoCardView: React.FC<{
  card?: UnoCard;
  hidden?: boolean;
  small?: boolean;
  playable?: boolean;
  onClick?: () => void;
}> = ({ card, hidden, small, playable, onClick }) => {
  if (hidden || !card) {
    return (
      <div
        className="uno-card uno-card-back"
        style={{
          width: small ? 40 : 66,
          height: small ? 58 : 96,
          borderRadius: small ? 7 : 11,
          background: 'linear-gradient(145deg, #1A1A22, #0D0D12)',
          border: '2px solid #3F3F4E',
          display: 'grid',
          placeItems: 'center',
          color: '#EF4444',
          fontWeight: 900,
          fontSize: small ? '0.62rem' : '0.88rem',
          letterSpacing: '0.04em',
          userSelect: 'none',
        }}
      >
        UNO
      </div>
    );
  }

  const palette =
    card.color === 'wild'
      ? {
          bg: 'linear-gradient(135deg, #DC2626 0%, #CA8A04 33%, #16A34A 66%, #2563EB 100%)',
          border: '#F4F4F6',
          text: '#FFFFFF',
        }
      : UNO_COLOR_HEX[card.color];

  const mainTxt = cardDisplayLabel(card.value);
  const subTxt = cardSubLabel(card.value);

  const style: React.CSSProperties = {
    width: small ? 48 : 74,
    height: small ? 70 : 108,
    borderRadius: small ? 8 : 12,
    background: palette.bg,
    border: playable ? `2.5px solid #FFFFFF` : `2px solid ${palette.border}`,
    color: palette.text,
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: small ? '4px 5px' : '7px 8px',
    boxShadow: playable
      ? '0 8px 20px rgba(0, 0, 0, 0.45), 0 0 0 2px rgba(198, 241, 53, 0.55)'
      : '0 4px 12px rgba(0, 0, 0, 0.3)',
    cursor: playable ? 'pointer' : 'default',
    opacity: onClick && !playable ? 0.55 : 1,
    transform: playable ? 'translateY(-4px)' : 'none',
    transition: 'transform 0.16s ease, box-shadow 0.16s ease, opacity 0.16s ease',
    userSelect: 'none',
    flexShrink: 0,
  };

  const inner = (
    <>
      <span style={{ alignSelf: 'flex-start', fontSize: small ? '0.66rem' : '0.78rem', fontWeight: 800, lineHeight: 1 }}>
        {mainTxt}
      </span>
      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          lineHeight: 1,
        }}
      >
        <span style={{ fontSize: small ? '1.25rem' : '1.85rem', fontWeight: 900, textShadow: '0 2px 6px rgba(0,0,0,0.35)' }}>
          {mainTxt}
        </span>
        {subTxt && !small && (
          <span style={{ fontSize: '0.52rem', fontWeight: 800, letterSpacing: '0.06em', marginTop: 3 }}>
            {subTxt}
          </span>
        )}
      </div>
      <span style={{ alignSelf: 'flex-end', fontSize: small ? '0.66rem' : '0.78rem', fontWeight: 800, lineHeight: 1 }}>
        {mainTxt}
      </span>
    </>
  );

  if (!onClick) {
    return <div className="uno-card" style={style}>{inner}</div>;
  }

  return (
    <button
      type="button"
      className="uno-card"
      disabled={!playable}
      onClick={onClick}
      style={style}
      aria-label={`${card.color} ${card.value}`}
    >
      {inner}
    </button>
  );
};

const UnoGame: React.FC<GameComponentProps> = ({ onFinish, pvp }) => {
  const { state, ready, remoteFinish, commitState } = usePvpState<UnoPvpState>(
    pvp,
    createInitialUnoState
  );

  const [pendingWildCard, setPendingWildCard] = useState<UnoCard | null>(null);
  const finishedRef = useRef(false);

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
    else if (remoteFinish.winnerId === pvp.myId) finishOnce('win', remoteFinish.reason);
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

    const nextUnoSafe: [boolean, boolean] = [...curState.unoSafe] as [boolean, boolean];
    if (actorHand.length !== 1) nextUnoSafe[actorSeat] = false;

    // Check immediate win (0 cards left!)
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

    // Official 2-player action rules: Skip, Reverse, +2, and Wild +4 all skip opponent -> actor plays again!
    let nextTurnSeat: 0 | 1 = otherSeat;
    let msg = `${actorName} played ${card.color === 'wild' ? `Wild (${UNO_COLOR_HEX[nextColor].label})` : `${UNO_COLOR_HEX[card.color].label} ${cardDisplayLabel(card.value)}`}.`;

    if (card.value === 'skip' || card.value === 'reverse') {
      nextTurnSeat = actorSeat;
      msg = `${actorName} played ${card.value === 'reverse' ? 'Reverse (Skip in 1v1)' : 'Skip'} — ${actorName} goes again!`;
    } else if (card.value === 'draw2') {
      const res = drawFromDeck(workingDeck, workingDiscard, 2);
      otherHand = [...otherHand, ...res.drawn];
      workingDeck = res.nextDeck;
      workingDiscard = res.nextDiscard;
      nextUnoSafe[otherSeat] = false;
      nextTurnSeat = actorSeat;
      msg = `${actorName} hit ${otherName} with +2! ${actorName} goes again!`;
    } else if (card.value === 'wild4') {
      const res = drawFromDeck(workingDeck, workingDiscard, 4);
      otherHand = [...otherHand, ...res.drawn];
      workingDeck = res.nextDeck;
      workingDiscard = res.nextDiscard;
      nextUnoSafe[otherSeat] = false;
      nextTurnSeat = actorSeat;
      msg = `${actorName} played Wild +4 (${UNO_COLOR_HEX[nextColor].label})! ${otherName} draws 4 & ${actorName} goes again!`;
    }

    const nextHands: [UnoCard[], UnoCard[]] =
      actorSeat === 0 ? [actorHand, otherHand] : [otherHand, actorHand];

    void commitState({
      hands: nextHands,
      deck: workingDeck,
      discardPile: workingDiscard,
      activeColor: nextColor,
      turnSeat: nextTurnSeat,
      unoSafe: nextUnoSafe,
      hasDrawnThisTurn: false,
      statusMsg: msg,
    });
  };

  // Optional Pit Bot turn (Seat 1)
  useEffect(() => {
    if (!pvp.isBot || !ready || !state || state.turnSeat !== 1 || finishedRef.current) return;
    const t = window.setTimeout(() => {
      if (finishedRef.current) return;
      const top = state.discardPile[state.discardPile.length - 1];
      const botHand = state.hands[1];
      const playable = botHand.filter((c) => canPlayUnoCard(c, top, state.activeColor));

      if (playable.length > 0) {
        // Prefer action/color cards before wilds
        playable.sort((a, b) => (a.color === 'wild' ? 1 : 0) - (b.color === 'wild' ? 1 : 0));
        const pick = playable[0];
        let bestColor: UnoColor = 'red';
        if (pick.color === 'wild') {
          const counts: Record<UnoColor, number> = { red: 0, yellow: 0, green: 0, blue: 0 };
          for (const c of botHand) if (c.color !== 'wild') counts[c.color]++;
          bestColor = UNO_COLORS.sort((a, b) => counts[b] - counts[a])[0];
        }
        sound.card();
        const botState: UnoPvpState =
          botHand.length === 2
            ? { ...state, unoSafe: [state.unoSafe[0], true] }
            : state;
        applyPlayCard(botState, 1, pick, bestColor);
      } else {
        // Draw 1 card; play if playable, else pass to Seat 0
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
            statusMsg: 'Pit Bot drew a card and passed. Your turn!',
          });
        }
      }
    }, 650);
    return () => window.clearTimeout(t);
  }, [pvp.isBot, ready, state]);

  if (!ready || !state) {
    return (
      <div className="game-surface" style={{ textAlign: 'center', padding: 48, color: 'var(--ink-2)' }}>
        Syncing live 1v1 UNO table with {pvp.opponentName}...
      </div>
    );
  }

  const isMyTurn = state.turnSeat === mySeat && !finishedRef.current;
  const topCard = state.discardPile[state.discardPile.length - 1];
  const myHand = state.hands[mySeat];
  const oppHandCount = state.hands[oppSeat].length;
  const canCallUno = myHand.length <= 2 && !state.unoSafe[mySeat];
  const canCatchOpponent = oppHandCount === 1 && !state.unoSafe[oppSeat];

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
      mySeat === 0 ? [nextMyHand, state.hands[1]] : [state.hands[0], nextMyHand];
    const nextUnoSafe: [boolean, boolean] = [...state.unoSafe] as [boolean, boolean];
    nextUnoSafe[mySeat] = false;

    if (drawn && canPlayUnoCard(drawn, topCard, state.activeColor)) {
      void commitState({
        ...state,
        hands: nextHands,
        deck: res.nextDeck,
        discardPile: res.nextDiscard,
        unoSafe: nextUnoSafe,
        hasDrawnThisTurn: true,
        statusMsg: 'Drew a playable card! Play it now or click Pass Turn.',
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
        statusMsg: `${pvp.myName} drew a card. ${pvp.opponentName}'s turn!`,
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
      statusMsg: `${pvp.myName} passed. ${pvp.opponentName}'s turn!`,
    });
  };

  const handleCallUno = () => {
    sound.rollSelect();
    const nextSafe: [boolean, boolean] = [...state.unoSafe] as [boolean, boolean];
    nextSafe[mySeat] = true;
    void commitState({
      ...state,
      unoSafe: nextSafe,
      statusMsg: `🔔 ${pvp.myName} called UNO!`,
    });
  };

  const handleCatchOpponentUno = () => {
    if (!canCatchOpponent) return;
    sound.win();
    const res = drawFromDeck(state.deck, state.discardPile, 2);
    const nextOppHand = [...state.hands[oppSeat], ...res.drawn];
    const nextHands: [UnoCard[], UnoCard[]] =
      oppSeat === 0 ? [nextOppHand, state.hands[1]] : [state.hands[0], nextOppHand];
    void commitState({
      ...state,
      hands: nextHands,
      deck: res.nextDeck,
      discardPile: res.nextDiscard,
      statusMsg: `🚨 Caught! ${pvp.opponentName} forgot to call UNO and drew +2 penalty cards!`,
    });
  };

  const colorMeta = UNO_COLOR_HEX[state.activeColor];

  return (
    <div className="game-surface">
      <div className="game-status-bar">
        <div className="status-pill">
          <span className={`status-dot ${isMyTurn ? 'turn-player' : 'turn-ai'}`} />
          <span>{state.statusMsg}</span>
        </div>
        <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
          <span
            className="elo-pill"
            style={{
              background: `${colorMeta.bg}26`,
              borderColor: colorMeta.border,
              color: colorMeta.border,
              fontWeight: 800,
            }}
          >
            Color · {colorMeta.label}
          </span>
          <span className="elo-pill mono">{pvp.opponentName} · {oppHandCount} cards</span>
          <span className="elo-pill mono">Deck · {state.deck.length}</span>
        </div>
      </div>

      {/* Opponent Hidden Hand */}
      <div style={{ display: 'flex', justifyContent: 'center', gap: 4, marginBottom: 18, flexWrap: 'wrap' }}>
        {Array.from({ length: Math.min(12, oppHandCount) }).map((_, i) => (
          <UnoCardView key={i} hidden small />
        ))}
        {oppHandCount > 12 && (
          <span className="elo-pill mono" style={{ alignSelf: 'center' }}>
            +{oppHandCount - 12}
          </span>
        )}
      </div>

      {/* Center Table: Draw Pile + Active Discard Pile + UNO Call Buttons */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 28,
          flexWrap: 'wrap',
          padding: '22px 24px',
          borderRadius: 16,
          background: '#14171D',
          border: `1.5px solid ${colorMeta.border}55`,
          marginBottom: 20,
        }}
      >
        <div style={{ textAlign: 'center' }}>
          <div style={{ fontSize: '0.72rem', color: 'var(--ink-3)', fontWeight: 700, marginBottom: 6 }}>
            DRAW ({state.deck.length})
          </div>
          <button
            type="button"
            disabled={!isMyTurn || state.hasDrawnThisTurn}
            onClick={handleDrawClick}
            style={{
              padding: 0,
              borderRadius: 11,
              boxShadow: isMyTurn && !state.hasDrawnThisTurn ? '0 0 0 2px var(--accent)' : undefined,
            }}
          >
            <UnoCardView hidden />
          </button>
        </div>

        <div style={{ textAlign: 'center' }}>
          <div style={{ fontSize: '0.72rem', color: colorMeta.border, fontWeight: 800, marginBottom: 6 }}>
            ACTIVE ({colorMeta.label.toUpperCase()})
          </div>
          <UnoCardView card={topCard} />
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 8, minWidth: 140 }}>
          {canCallUno && (
            <button type="button" className="btn btn-primary" onClick={handleCallUno}>
              🔔 Call UNO!
            </button>
          )}
          {canCatchOpponent && (
            <button type="button" className="btn btn-danger" onClick={handleCatchOpponentUno}>
              🚨 Catch UNO (+2)
            </button>
          )}
          {isMyTurn && state.hasDrawnThisTurn && (
            <button type="button" className="btn btn-secondary" onClick={handlePassTurn}>
              Pass Turn →
            </button>
          )}
          {!canCallUno && !canCatchOpponent && !(isMyTurn && state.hasDrawnThisTurn) && (
            <div style={{ fontSize: '0.78rem', color: 'var(--ink-3)', lineHeight: 1.45, maxWidth: 160 }}>
              1v1 UNO: <strong>Skip</strong>, <strong>Reverse</strong>, <strong>+2</strong> &amp; <strong>+4</strong> let you play again!
            </div>
          )}
        </div>
      </div>

      {/* Wild Color Picker Bar */}
      {pendingWildCard && (
        <div
          style={{
            marginBottom: 16,
            padding: 14,
            borderRadius: 12,
            background: 'var(--surface-subtle)',
            border: '1.5px solid var(--accent)',
            textAlign: 'center',
          }}
        >
          <div style={{ fontSize: '0.84rem', fontWeight: 700, marginBottom: 10 }}>
            Choose Wild Color:
          </div>
          <div style={{ display: 'flex', justifyContent: 'center', gap: 10, flexWrap: 'wrap' }}>
            {UNO_COLORS.map((c) => (
              <button
                key={c}
                type="button"
                className="btn btn-sm"
                onClick={() => handlePickWildColor(c)}
                style={{
                  background: UNO_COLOR_HEX[c].bg,
                  borderColor: UNO_COLOR_HEX[c].border,
                  color: '#FFFFFF',
                  minWidth: 84,
                }}
              >
                {UNO_COLOR_HEX[c].label}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Your Hand */}
      <div>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
          <span style={{ fontSize: '0.84rem', fontWeight: 700 }}>
            Your Hand ({myHand.length} cards)
            {state.unoSafe[mySeat] && (
              <span className="tier-chip" style={{ marginLeft: 8, background: 'var(--accent-muted)', color: 'var(--accent)' }}>
                UNO SAFE ✓
              </span>
            )}
          </span>
          <span style={{ fontSize: '0.76rem', color: 'var(--ink-3)' }}>
            {isMyTurn ? 'Click a highlighted card to play' : `Waiting for ${pvp.opponentName}...`}
          </span>
        </div>

        <div
          style={{
            display: 'flex',
            gap: 8,
            flexWrap: 'wrap',
            justifyContent: 'center',
            padding: '12px 8px',
            borderRadius: 14,
            background: 'var(--surface-subtle)',
            border: '1px solid var(--border)',
          }}
        >
          {myHand.map((card) => {
            const playable = isMyTurn && canPlayUnoCard(card, topCard, state.activeColor);
            return (
              <UnoCardView
                key={card.id}
                card={card}
                playable={playable}
                onClick={() => handleCardClick(card)}
              />
            );
          })}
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
  description: 'Official 2-player UNO: match color or number, chain Skip/Reverse/+2/+4, call UNO, and empty your hand first.',
  Component: UnoGame,
});
