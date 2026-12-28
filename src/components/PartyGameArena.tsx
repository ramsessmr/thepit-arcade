import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Home, RotateCcw, Trophy, Users, Volume2, VolumeX } from 'lucide-react';
import { CardView, createDeck, shuffleCards, type PlayingCard } from '../core/cards';
import type { PlayerProfile } from '../core/ranking';
import {
  fetchPartyLobby,
  type PartyLobbyRow,
  type PartyPlayer,
  updatePartyLobby,
} from '../core/party';
import { supabase } from '../core/supabase';
import { sound } from '../core/sound';
import { WinterSnowfall } from './WinterSnowfall';
import type { UnoCard, UnoColor, UnoValue } from '../games/uno/UnoGame';

interface PartyGameArenaProps {
  initialLobby: PartyLobbyRow;
  profile: PlayerProfile;
  onToggleSound: () => void;
  onBackToLobby: (lobbyId: string) => void;
  onExitToHub: (xpReward: number, won: boolean, gameTitle: string) => void;
}

/* =========================================================
   Shared Realtime Party State Hook (2–4 Players)
   ========================================================= */
function usePartySync<T extends Record<string, unknown>>(
  lobby: PartyLobbyRow,
  isHost: boolean,
  createInitial: () => T
) {
  const [state, setState] = useState<T | null>(
    lobby.state && Object.keys(lobby.state).length > 0 ? (lobby.state as T) : null
  );
  const [finishInfo, setFinishInfo] = useState<{
    winnerId: string | null;
    reason: string;
  } | null>(
    lobby.status === 'finished'
      ? { winnerId: lobby.winner_id, reason: lobby.finish_reason || 'Party match finished!' }
      : null
  );
  const [reopenedLobby, setReopenedLobby] = useState(false);

  const versionRef = useRef<number>(lobby.version || 0);
  const channelRef = useRef<ReturnType<NonNullable<typeof supabase>['channel']> | null>(null);
  const initRef = useRef(createInitial);
  initRef.current = createInitial;

  useEffect(() => {
    if (!supabase) return;
    let active = true;

    const applyRow = (row: Partial<PartyLobbyRow>) => {
      if (!active) return;
      if (row.status === 'lobby') {
        setReopenedLobby(true);
        return;
      }
      const incomingVer = typeof row.version === 'number' ? row.version : 0;
      if (row.state && typeof row.state === 'object' && Object.keys(row.state).length > 0) {
        if (incomingVer >= versionRef.current) {
          versionRef.current = incomingVer;
          setState(row.state as T);
        }
      }
      if (row.status === 'finished') {
        setFinishInfo({
          winnerId: row.winner_id ?? null,
          reason: row.finish_reason || 'Party match finished!',
        });
      }
    };

    const bootstrap = async () => {
      const latest = await fetchPartyLobby(lobby.id);
      if (!active || !latest) return;
      if (latest.state && Object.keys(latest.state).length > 0) {
        applyRow(latest);
        return;
      }
      if (isHost) {
        const init = initRef.current();
        versionRef.current = 1;
        setState(init);
        await updatePartyLobby(lobby.id, { state: init, version: 1, status: 'playing' });
      }
    };

    void bootstrap();

    const channel = supabase
      .channel(`party:${lobby.id}`, { config: { broadcast: { self: false } } })
      .on('broadcast', { event: 'party_state' }, ({ payload }) => {
        if (payload) applyRow(payload as Partial<PartyLobbyRow>);
      })
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'party_lobbies', filter: `id=eq.${lobby.id}` },
        (payload) => {
          if (payload.new) applyRow(payload.new as Partial<PartyLobbyRow>);
        }
      )
      .subscribe();

    channelRef.current = channel;

    const poll = window.setInterval(async () => {
      const latest = await fetchPartyLobby(lobby.id);
      if (latest && active) applyRow(latest);
    }, 1800);

    return () => {
      active = false;
      window.clearInterval(poll);
      if (supabase && channelRef.current) void supabase.removeChannel(channelRef.current);
      channelRef.current = null;
    };
  }, [lobby.id, isHost]);

  const commit = useCallback(
    async (
      nextState: T,
      finish?: { winnerId: string | null; reason: string }
    ) => {
      const nextVer = versionRef.current + 1;
      versionRef.current = nextVer;
      setState(nextState);

      const patch: Partial<PartyLobbyRow> = {
        state: nextState,
        version: nextVer,
        status: finish ? 'finished' : 'playing',
        winner_id: finish ? finish.winnerId : null,
        finish_reason: finish ? finish.reason : null,
      };
      if (finish) {
        setFinishInfo(finish);
      }

      if (channelRef.current) {
        void channelRef.current.send({
          type: 'broadcast',
          event: 'party_state',
          payload: patch,
        });
      }
      await updatePartyLobby(lobby.id, patch);
    },
    [lobby.id]
  );

  return { state, finishInfo, reopenedLobby, commit };
}

/* =========================================================
   UNO PARTY (2–4 PLAYERS)
   ========================================================= */
const UNO_COLORS: UnoColor[] = ['red', 'yellow', 'green', 'blue'];
const UNO_NEON: Record<UnoColor, { stroke: string; glow: string; label: string }> = {
  red: { stroke: '#FF3B5C', glow: 'rgba(255, 59, 92, 0.5)', label: 'Red' },
  blue: { stroke: '#38A3FF', glow: 'rgba(56, 163, 255, 0.5)', label: 'Blue' },
  green: { stroke: '#22E568', glow: 'rgba(34, 229, 104, 0.5)', label: 'Green' },
  yellow: { stroke: '#FFE600', glow: 'rgba(255, 230, 0, 0.52)', label: 'Yellow' },
};

interface UnoPartyState extends Record<string, unknown> {
  hands: UnoCard[][];
  deck: UnoCard[];
  discardPile: UnoCard[];
  activeColor: UnoColor;
  turnIdx: number;
  direction: 1 | -1;
  unoSafe: boolean[];
  hasDrawnThisTurn: boolean;
  statusMsg: string;
}

function makeUnoDeck(): UnoCard[] {
  const deck: UnoCard[] = [];
  let seq = 0;
  for (const color of UNO_COLORS) {
    deck.push({ id: `pu-${seq++}`, color, value: '0' });
    const vals: UnoValue[] = ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'skip', 'reverse', 'draw2'];
    for (let copy = 0; copy < 2; copy++) {
      for (const value of vals) deck.push({ id: `pu-${seq++}`, color, value });
    }
  }
  for (let i = 0; i < 4; i++) {
    deck.push({ id: `pu-${seq++}`, color: 'wild', value: 'wild' });
    deck.push({ id: `pu-${seq++}`, color: 'wild', value: 'wild4' });
  }
  return shuffleCards(deck);
}

function drawUnoCards(
  deck: UnoCard[],
  discardPile: UnoCard[],
  count: number
): { drawn: UnoCard[]; nextDeck: UnoCard[]; nextDiscard: UnoCard[] } {
  let wd = [...deck];
  let wp = [...discardPile];
  const drawn: UnoCard[] = [];
  for (let i = 0; i < count; i++) {
    if (wd.length === 0 && wp.length > 1) {
      const top = wp[wp.length - 1];
      wd = shuffleCards(wp.slice(0, -1));
      wp = [top];
    }
    if (wd.length > 0) drawn.push(wd.pop()!);
  }
  return { drawn, nextDeck: wd, nextDiscard: wp };
}

function canPlayUno(card: UnoCard, top: UnoCard, activeColor: UnoColor): boolean {
  return card.color === 'wild' || card.color === activeColor || card.value === top.value;
}

function unoLabel(v: UnoValue): string {
  if (v === 'skip') return '⊘';
  if (v === 'reverse') return '⇄';
  if (v === 'draw2') return '+2';
  if (v === 'wild') return '✦';
  if (v === 'wild4') return '+4';
  return v;
}

const UnoPartyView: React.FC<{
  players: PartyPlayer[];
  myIdx: number;
  state: UnoPartyState;
  finished: boolean;
  onCommit: (next: UnoPartyState, finish?: { winnerId: string | null; reason: string }) => void;
}> = ({ players, myIdx, state, finished, onCommit }) => {
  const [pendingWild, setPendingWild] = useState<UnoCard | null>(null);
  const n = players.length;
  const isMyTurn = state.turnIdx === myIdx && !finished;
  const topCard = state.discardPile[state.discardPile.length - 1];
  const myHand = state.hands[myIdx] || [];
  const activeMeta = UNO_NEON[state.activeColor];

  const nextSeat = (from: number, dir: 1 | -1, steps = 1) =>
    (((from + dir * steps) % n) + n) % n;

  const canCallUno = myHand.length === 1 && !state.unoSafe[myIdx] && !finished;
  const catchableIdx = state.hands.findIndex(
    (h, idx) => idx !== myIdx && h.length === 1 && !state.unoSafe[idx]
  );

  const playCard = (card: UnoCard, chosenColor?: UnoColor) => {
    const actor = players[myIdx];
    const nextHands = state.hands.map((h) => [...h]);
    nextHands[myIdx] = nextHands[myIdx].filter((c) => c.id !== card.id);
    let workingDeck = [...state.deck];
    const workingDiscard = [...state.discardPile, card];
    const nextColor: UnoColor = card.color === 'wild' ? chosenColor || 'red' : card.color;
    const nextUnoSafe = [...state.unoSafe];
    if (nextHands[myIdx].length !== 1) nextUnoSafe[myIdx] = false;

    if (nextHands[myIdx].length === 0) {
      const reason = `${actor.displayName} emptied their hand and won UNO Party!`;
      onCommit(
        {
          ...state,
          hands: nextHands,
          deck: workingDeck,
          discardPile: workingDiscard,
          activeColor: nextColor,
          hasDrawnThisTurn: false,
          statusMsg: reason,
        },
        { winnerId: actor.id, reason }
      );
      return;
    }

    let nextDir = state.direction;
    let nextTurn = nextSeat(myIdx, nextDir, 1);
    let msg = `${actor.displayName} played ${card.color === 'wild' ? `Wild (${UNO_NEON[nextColor].label})` : `${UNO_NEON[card.color].label} ${unoLabel(card.value)}`}.`;

    if (card.value === 'reverse') {
      if (n === 2) {
        nextTurn = myIdx;
        msg = `${actor.displayName} played Reverse — goes again!`;
      } else {
        nextDir = (state.direction * -1) as 1 | -1;
        nextTurn = nextSeat(myIdx, nextDir, 1);
        msg = `${actor.displayName} reversed direction (${nextDir === 1 ? '↻' : '↺'})!`;
      }
    } else if (card.value === 'skip') {
      const skipped = players[nextSeat(myIdx, nextDir, 1)];
      nextTurn = nextSeat(myIdx, nextDir, 2);
      msg = `${actor.displayName} skipped ${skipped.displayName}!`;
    } else if (card.value === 'draw2') {
      const victimIdx = nextSeat(myIdx, nextDir, 1);
      const res = drawUnoCards(workingDeck, workingDiscard, 2);
      nextHands[victimIdx] = [...nextHands[victimIdx], ...res.drawn];
      workingDeck = res.nextDeck;
      nextUnoSafe[victimIdx] = false;
      nextTurn = nextSeat(myIdx, nextDir, 2);
      msg = `${actor.displayName} hit ${players[victimIdx].displayName} with +2!`;
    } else if (card.value === 'wild4') {
      const victimIdx = nextSeat(myIdx, nextDir, 1);
      const res = drawUnoCards(workingDeck, workingDiscard, 4);
      nextHands[victimIdx] = [...nextHands[victimIdx], ...res.drawn];
      workingDeck = res.nextDeck;
      nextUnoSafe[victimIdx] = false;
      nextTurn = nextSeat(myIdx, nextDir, 2);
      msg = `${actor.displayName} hit ${players[victimIdx].displayName} with Wild +4 (${UNO_NEON[nextColor].label})!`;
    }

    onCommit({
      hands: nextHands,
      deck: workingDeck,
      discardPile: workingDiscard,
      activeColor: nextColor,
      turnIdx: nextTurn,
      direction: nextDir,
      unoSafe: nextUnoSafe,
      hasDrawnThisTurn: false,
      statusMsg: msg,
    });
  };

  const handleDraw = () => {
    if (!isMyTurn || state.hasDrawnThisTurn) return;
    sound.card();
    const res = drawUnoCards(state.deck, state.discardPile, 1);
    const drawn = res.drawn[0];
    const nextHands = state.hands.map((h) => [...h]);
    if (drawn) nextHands[myIdx].push(drawn);
    const nextUnoSafe = [...state.unoSafe];
    nextUnoSafe[myIdx] = false;

    if (drawn && canPlayUno(drawn, topCard, state.activeColor)) {
      onCommit({
        ...state,
        hands: nextHands,
        deck: res.nextDeck,
        discardPile: res.nextDiscard,
        unoSafe: nextUnoSafe,
        hasDrawnThisTurn: true,
        statusMsg: `${players[myIdx].displayName} drew a playable card!`,
      });
    } else {
      const nextTurn = nextSeat(myIdx, state.direction, 1);
      onCommit({
        ...state,
        hands: nextHands,
        deck: res.nextDeck,
        discardPile: res.nextDiscard,
        unoSafe: nextUnoSafe,
        turnIdx: nextTurn,
        hasDrawnThisTurn: false,
        statusMsg: `${players[myIdx].displayName} drew a card.`,
      });
    }
  };

  const handlePass = () => {
    if (!isMyTurn || !state.hasDrawnThisTurn) return;
    sound.click();
    onCommit({
      ...state,
      turnIdx: nextSeat(myIdx, state.direction, 1),
      hasDrawnThisTurn: false,
      statusMsg: `${players[myIdx].displayName} passed.`,
    });
  };

  const handleCallUno = () => {
    if (!canCallUno) return;
    sound.rollSelect();
    const nextSafe = [...state.unoSafe];
    nextSafe[myIdx] = true;
    onCommit({
      ...state,
      unoSafe: nextSafe,
      statusMsg: `🔔 ${players[myIdx].displayName} called UNO!`,
    });
  };

  const handleCatch = () => {
    if (catchableIdx < 0) return;
    sound.win();
    const res = drawUnoCards(state.deck, state.discardPile, 2);
    const nextHands = state.hands.map((h) => [...h]);
    nextHands[catchableIdx] = [...nextHands[catchableIdx], ...res.drawn];
    onCommit({
      ...state,
      hands: nextHands,
      deck: res.nextDeck,
      discardPile: res.nextDiscard,
      statusMsg: `🚨 ${players[myIdx].displayName} caught ${players[catchableIdx].displayName} (+2 penalty)!`,
    });
  };

  const opponents = players
    .map((p, idx) => ({ p, idx }))
    .filter(({ idx }) => idx !== myIdx);

  const handCount = myHand.length;
  const maxSpreadDeg = Math.min(20, Math.max(6, handCount * 2.4));
  const overlapPx = handCount <= 6 ? -8 : handCount <= 9 ? -16 : handCount <= 12 ? -24 : -30;

  return (
    <div className="game-surface uno-arena">
      {/* TOP OPPONENTS ROW (1 to 3 Opponents) */}
      <div style={{ display: 'flex', justifyContent: 'center', gap: 14, flexWrap: 'wrap' }}>
        {opponents.map(({ p, idx }) => {
          const isTurn = state.turnIdx === idx && !finished;
          const cnt = (state.hands[idx] || []).length;
          return (
            <div
              key={p.id}
              style={{
                padding: '10px 14px',
                borderRadius: 12,
                background: isTurn ? 'rgba(200, 255, 46, 0.1)' : 'rgba(255, 255, 255, 0.04)',
                border: isTurn ? '1.5px solid #C8FF2E' : '1px solid rgba(255, 255, 255, 0.1)',
                minWidth: 165,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 10,
              }}
            >
              <div>
                <div style={{ fontWeight: 800, fontSize: '0.88rem', color: '#F4F4F6' }}>
                  {p.displayName}
                </div>
                <div style={{ fontSize: '0.72rem', color: isTurn ? '#C8FF2E' : '#A1A1AA', fontWeight: 700 }}>
                  {isTurn ? '● Playing...' : state.unoSafe[idx] ? '🔔 UNO SAFE' : 'Waiting'}
                </div>
              </div>
              <div className="uno-cards-left-pill mono">{cnt} cards</div>
            </div>
          );
        })}
      </div>

      {/* CENTER PLAY STAGE */}
      <div className="uno-center-stage">
        <button
          type="button"
          className={`uno-draw-stack ${isMyTurn && !state.hasDrawnThisTurn ? 'is-ready' : ''}`}
          disabled={!isMyTurn || state.hasDrawnThisTurn}
          onClick={handleDraw}
          title="Draw a card"
        >
          <span className="uno-stack-layer l3" aria-hidden="true" />
          <span className="uno-stack-layer l2" aria-hidden="true" />
          <div className="uno-neon-back uno-stack-top" style={{ width: 94, height: 138 }}>
            <div className="uno-back-medallion" style={{ width: 44, height: 44 }}>
              <img src="/thepit-logo.jpg" alt="" />
            </div>
          </div>
          <span className="uno-deck-count mono">{state.deck.length}</span>
        </button>

        {/* Active Discard Card + Color & Direction */}
        <div className="uno-discard-cluster">
          <div
            className="uno-neon-card uno-neon-card-discard"
            style={{
              borderColor: topCard.color === 'wild' ? '#FFFFFF' : UNO_NEON[topCard.color].stroke,
              boxShadow: `0 0 20px ${topCard.color === 'wild' ? 'rgba(255,255,255,0.4)' : UNO_NEON[topCard.color].glow}`,
            }}
          >
            <span
              className="uno-corner uno-corner-tl"
              style={{ color: topCard.color === 'wild' ? '#FFFFFF' : UNO_NEON[topCard.color].stroke }}
            >
              {unoLabel(topCard.value)}
            </span>
            <span
              className="uno-center-num"
              style={{ color: topCard.color === 'wild' ? '#FFFFFF' : UNO_NEON[topCard.color].stroke }}
            >
              {unoLabel(topCard.value)}
            </span>
            <span
              className="uno-corner uno-corner-br"
              style={{ color: topCard.color === 'wild' ? '#FFFFFF' : UNO_NEON[topCard.color].stroke }}
            >
              {unoLabel(topCard.value)}
            </span>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6 }}>
            <span
              style={{
                width: 26,
                height: 26,
                borderRadius: '50%',
                background: activeMeta.stroke,
                boxShadow: `0 0 12px ${activeMeta.glow}`,
                display: 'inline-block',
              }}
            />
            <span className="uno-color-ring-label" style={{ color: activeMeta.stroke }}>
              {activeMeta.label.toUpperCase()}
            </span>
            <span className="mono" style={{ fontSize: '0.72rem', color: '#A1A1AA' }}>
              {state.direction === 1 ? '↻ CW' : '↺ CCW'}
            </span>
          </div>
        </div>
      </div>

      {/* TURN BANNER */}
      <div className="uno-banner-wrap">
        <div className={`uno-turn-banner ${isMyTurn ? 'is-mine' : ''}`}>
          {isMyTurn
            ? `YOUR TURN · Play ${activeMeta.label} or ${unoLabel(topCard.value)}`
            : `${players[state.turnIdx]?.displayName || 'Opponent'}'s turn...`}
        </div>
        {state.statusMsg && <div className="uno-event-note">{state.statusMsg}</div>}
      </div>

      {/* WILD COLOR PICKER */}
      {pendingWild && (
        <div className="uno-wild-picker">
          <span className="uno-wild-picker-title">Choose Wild Color</span>
          <div className="uno-wild-picker-btns">
            {UNO_COLORS.map((c) => (
              <button
                key={c}
                type="button"
                className="uno-wild-swatch"
                onClick={() => {
                  sound.rollSelect();
                  const card = pendingWild;
                  setPendingWild(null);
                  playCard(card, c);
                }}
                style={{
                  borderColor: UNO_NEON[c].stroke,
                  color: UNO_NEON[c].stroke,
                  boxShadow: `0 0 14px ${UNO_NEON[c].glow}`,
                }}
              >
                <span className="uno-wild-dot" style={{ background: UNO_NEON[c].stroke }} />
                {UNO_NEON[c].label}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* YOUR FANNED HAND */}
      <div className="uno-hand-section">
        <div className="uno-hand-fan">
          {myHand.map((card, idx) => {
            const playable = isMyTurn && canPlayUno(card, topCard, state.activeColor);
            const center = (handCount - 1) / 2;
            const norm = handCount <= 1 ? 0 : (idx - center) / Math.max(1, center);
            const rot = norm * (maxSpreadDeg / 2);
            const arcY = norm * norm * 14;
            const stroke = card.color === 'wild' ? '#FFFFFF' : UNO_NEON[card.color].stroke;
            const glow = card.color === 'wild' ? 'rgba(255,255,255,0.38)' : UNO_NEON[card.color].glow;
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
                <button
                  type="button"
                  disabled={!playable}
                  onClick={() => {
                    if (!playable) return;
                    sound.card();
                    if (card.color === 'wild') setPendingWild(card);
                    else playCard(card);
                  }}
                  className={`uno-neon-card uno-neon-card-hand ${playable ? 'is-playable' : 'is-dimmed'}`}
                  style={{
                    borderColor: stroke,
                    boxShadow: playable ? `0 0 16px ${glow}` : '0 6px 14px rgba(0,0,0,0.5)',
                  }}
                >
                  <span className="uno-corner uno-corner-tl" style={{ color: stroke }}>
                    {unoLabel(card.value)}
                  </span>
                  <span className="uno-center-num" style={{ color: stroke }}>
                    {unoLabel(card.value)}
                  </span>
                  <span className="uno-corner uno-corner-br" style={{ color: stroke }}>
                    {unoLabel(card.value)}
                  </span>
                </button>
              </div>
            );
          })}
        </div>

        <div className="uno-hand-caption">
          Your Hand ({myHand.length} {myHand.length === 1 ? 'card' : 'cards'})
          {state.unoSafe[myIdx] && <span className="uno-safe-badge">UNO SAFE ✓</span>}
        </div>

        <div className="uno-bottom-actions">
          {isMyTurn && state.hasDrawnThisTurn ? (
            <button type="button" className="uno-action-draw" onClick={handlePass}>
              PASS TURN →
            </button>
          ) : (
            <button
              type="button"
              className="uno-action-draw"
              disabled={!isMyTurn || state.hasDrawnThisTurn}
              onClick={handleDraw}
            >
              ▯ DRAW CARD
            </button>
          )}
          <button
            type="button"
            className={`uno-action-uno ${catchableIdx >= 0 ? 'is-catch' : canCallUno ? 'is-live' : ''}`}
            disabled={!canCallUno && catchableIdx < 0}
            onClick={catchableIdx >= 0 ? handleCatch : handleCallUno}
          >
            ⚡ {catchableIdx >= 0 ? 'CATCH UNO (+2)' : 'UNO!'}
          </button>
        </div>
      </div>
    </div>
  );
};

/* =========================================================
   BLACKJACK PARTY (2–4 PLAYERS VS COMMON DEALER · H17)
   ========================================================= */
interface BjPartySeat {
  hand: PlayingCard[];
  status: 'playing' | 'stood' | 'bust';
  doubledThisRound: boolean;
  doubleUsedInMatch: boolean;
}

interface BjPartyState extends Record<string, unknown> {
  round: number;
  scores: number[];
  deck: PlayingCard[];
  dealerHand: PlayingCard[];
  dealerRevealed: boolean;
  seats: BjPartySeat[];
  turnIdx: number;
  phase: 'player_turns' | 'round_over';
  banner: string;
}

function evalBjHand(cards: PlayingCard[]): { total: number; isSoft: boolean; isNatural: boolean; label: string } {
  let sum = 0;
  let aces = 0;
  for (const c of cards) {
    if (c.rank === 14) {
      sum += 11;
      aces += 1;
    } else if (c.rank >= 11) {
      sum += 10;
    } else {
      sum += c.rank;
    }
  }
  while (sum > 21 && aces > 0) {
    sum -= 10;
    aces -= 1;
  }
  const isSoft = aces > 0 && sum <= 21;
  const isNatural = cards.length === 2 && sum === 21;
  const label = isSoft && sum < 21 ? `${sum - 10} / ${sum}` : String(sum);
  return { total: sum, isSoft, isNatural, label };
}

function createBjRound(
  playerCount: number,
  round: number,
  scores: number[],
  doubleUsedFlags: boolean[]
): BjPartyState {
  const deck = shuffleCards([...createDeck(), ...createDeck()]);
  const seats: BjPartySeat[] = Array.from({ length: playerCount }, (_, idx) => {
    const h = [deck.pop()!, deck.pop()!];
    const ev = evalBjHand(h);
    return {
      hand: h,
      status: ev.total === 21 ? 'stood' : 'playing',
      doubledThisRound: false,
      doubleUsedInMatch: doubleUsedFlags[idx] || false,
    };
  });
  const dealerHand = [deck.pop()!, deck.pop()!];
  const firstPlaying = seats.findIndex((s) => s.status === 'playing');

  return {
    round,
    scores,
    deck,
    dealerHand,
    dealerRevealed: firstPlaying < 0,
    seats,
    turnIdx: firstPlaying >= 0 ? firstPlaying : 0,
    phase: firstPlaying >= 0 ? 'player_turns' : 'round_over',
    banner: `Round ${round} · Beat the Common Dealer (Hits Soft 17). First to 3 wins!`,
  };
}

const BjPartyView: React.FC<{
  players: PartyPlayer[];
  myIdx: number;
  isHost: boolean;
  state: BjPartyState;
  finished: boolean;
  onCommit: (next: BjPartyState, finish?: { winnerId: string | null; reason: string }) => void;
}> = ({ players, myIdx, isHost, state, finished, onCommit }) => {
  const isMyTurn = state.phase === 'player_turns' && state.turnIdx === myIdx && !finished;
  const mySeat = state.seats[myIdx];

  const resolveRoundWithDealer = (workingDeck: PlayingCard[], seats: BjPartySeat[]) => {
    const dHand = [...state.dealerHand];
    const deckCopy = [...workingDeck];
    while (true) {
      const ev = evalBjHand(dHand);
      if (ev.total < 17 || (ev.total === 17 && ev.isSoft)) {
        const card = deckCopy.pop();
        if (!card) break;
        dHand.push(card);
      } else {
        break;
      }
    }

    const dEval = evalBjHand(dHand);
    const dealerBust = dEval.total > 21;

    // Score each player who beat the Dealer
    const qualifying: { idx: number; scoreKey: number }[] = [];
    seats.forEach((s, idx) => {
      const ev = evalBjHand(s.hand);
      if (ev.total > 21) return;
      const beatsDealer =
        dealerBust ||
        ev.total > dEval.total ||
        (ev.total === 21 && ev.isNatural && !dEval.isNatural);
      if (beatsDealer) {
        const scoreKey = ev.total * 10 + (ev.isNatural ? 5 : 0);
        qualifying.push({ idx, scoreKey });
      }
    });

    const nextScores = [...state.scores];
    let banner = '';

    if (qualifying.length === 0) {
      banner = `Dealer (${dEval.total}) sweeps Round ${state.round}! Push — no points awarded.`;
    } else {
      const topKey = Math.max(...qualifying.map((q) => q.scoreKey));
      const winners = qualifying.filter((q) => q.scoreKey === topKey);
      if (winners.length > 1) {
        banner = `Round ${state.round} Tie at the top (${winners.map((w) => players[w.idx].displayName).join(' & ')}) — Push!`;
      } else {
        const winIdx = winners[0].idx;
        const pts = seats[winIdx].doubledThisRound ? 2 : 1;
        nextScores[winIdx] += pts;
        banner = `${players[winIdx].displayName} won Round ${state.round} (+${pts} pt${pts > 1 ? 's' : ''}) vs Dealer ${dealerBust ? 'BUST' : dEval.total}!`;
      }
    }

    const championIdx = nextScores.findIndex((sc) => sc >= 3);
    const nextState: BjPartyState = {
      ...state,
      deck: deckCopy,
      dealerHand: dHand,
      dealerRevealed: true,
      seats,
      scores: nextScores,
      phase: 'round_over',
      banner,
    };

    if (championIdx >= 0) {
      const champ = players[championIdx];
      onCommit(nextState, {
        winnerId: champ.id,
        reason: `${champ.displayName} reached ${nextScores[championIdx]} wins and won Blackjack Party!`,
      });
    } else {
      onCommit(nextState);
    }
  };

  const advanceOrFinish = (nextDeck: PlayingCard[], nextSeats: BjPartySeat[]) => {
    const nextPlaying = nextSeats.findIndex((s, idx) => idx > myIdx && s.status === 'playing');
    if (nextPlaying >= 0) {
      onCommit({
        ...state,
        deck: nextDeck,
        seats: nextSeats,
        turnIdx: nextPlaying,
        banner: `${players[nextPlaying].displayName}'s turn!`,
      });
    } else {
      resolveRoundWithDealer(nextDeck, nextSeats);
    }
  };

  const handleAction = (action: 'hit' | 'stand' | 'double') => {
    if (!isMyTurn || !mySeat) return;
    sound.card();
    const nextDeck = [...state.deck];
    const nextSeats = state.seats.map((s) => ({ ...s, hand: [...s.hand] }));
    const seat = nextSeats[myIdx];

    if (action === 'stand') {
      seat.status = 'stood';
      advanceOrFinish(nextDeck, nextSeats);
      return;
    }

    const card = nextDeck.pop();
    if (card) seat.hand.push(card);
    const ev = evalBjHand(seat.hand);

    if (action === 'double') {
      seat.doubledThisRound = true;
      seat.doubleUsedInMatch = true;
      seat.status = ev.total > 21 ? 'bust' : 'stood';
      advanceOrFinish(nextDeck, nextSeats);
      return;
    }

    // HIT
    if (ev.total > 21) {
      seat.status = 'bust';
      advanceOrFinish(nextDeck, nextSeats);
    } else if (ev.total === 21) {
      seat.status = 'stood';
      advanceOrFinish(nextDeck, nextSeats);
    } else {
      onCommit({
        ...state,
        deck: nextDeck,
        seats: nextSeats,
        banner: `${players[myIdx].displayName} hit (${ev.label}).`,
      });
    }
  };

  const handleNextRound = () => {
    if (!isHost || finished) return;
    sound.click();
    const next = createBjRound(
      players.length,
      state.round + 1,
      state.scores,
      state.seats.map((s) => s.doubleUsedInMatch)
    );
    onCommit(next);
  };

  const dealerEval = evalBjHand(state.dealerHand);

  return (
    <div className="game-surface" style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      <div className="game-status-bar">
        <div className="status-pill">
          <span className={`status-dot ${isMyTurn ? 'turn-player' : 'turn-ai'}`} />
          <span>{state.banner}</span>
        </div>
        <span className="elo-pill mono">Round {state.round} · First to 3</span>
      </div>

      {/* COMMON DEALER ZONE */}
      <div style={{ textAlign: 'center', padding: '14px 12px', borderRadius: 14, background: '#11141B', border: '1px solid var(--border)' }}>
        <div style={{ fontSize: '0.74rem', fontWeight: 800, color: 'var(--ink-3)', letterSpacing: '0.08em', textTransform: 'uppercase', marginBottom: 8 }}>
          Common Dealer (Hits Soft 17) ·{' '}
          <strong className="mono" style={{ color: '#FACC15' }}>
            {state.dealerRevealed ? (dealerEval.total > 21 ? 'BUST' : dealerEval.label) : '?'}
          </strong>
        </div>
        <div style={{ display: 'flex', justifyContent: 'center', gap: 8, flexWrap: 'wrap' }}>
          {state.dealerHand.map((card, i) => (
            <CardView key={`${card.id}-${i}`} card={card} hidden={!state.dealerRevealed && i === 1} />
          ))}
        </div>
      </div>

      {/* 2 TO 4 PLAYER SEATS */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: `repeat(${Math.min(2, players.length)}, minmax(0, 1fr))`,
          gap: 14,
        }}
      >
        {players.map((p, idx) => {
          const seat = state.seats[idx];
          if (!seat) return null;
          const ev = evalBjHand(seat.hand);
          const isActive = state.phase === 'player_turns' && state.turnIdx === idx && !finished;
          const isMe = idx === myIdx;
          return (
            <div
              key={p.id}
              style={{
                padding: 14,
                borderRadius: 14,
                background: isActive ? 'rgba(198, 241, 53, 0.08)' : 'var(--surface-subtle)',
                border: isActive ? '1.5px solid var(--accent)' : '1px solid var(--border)',
                display: 'flex',
                flexDirection: 'column',
                gap: 10,
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <div>
                  <strong style={{ fontSize: '0.92rem' }}>
                    {p.displayName} {isMe ? '(You)' : ''}
                  </strong>
                  {seat.doubledThisRound && (
                    <span className="tier-chip" style={{ marginLeft: 6, background: 'rgba(250,204,21,0.18)', color: '#FACC15' }}>
                      2x
                    </span>
                  )}
                </div>
                <span className="mono" style={{ fontSize: '0.8rem', fontWeight: 800, color: 'var(--accent)' }}>
                  {state.scores[idx] || 0} / 3
                </span>
              </div>

              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                {seat.hand.map((card, ci) => (
                  <CardView key={`${card.id}-${ci}`} card={card} />
                ))}
              </div>

              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.8rem' }}>
                <span className="mono" style={{ fontWeight: 800, color: seat.status === 'bust' ? 'var(--danger)' : '#F4F4F6' }}>
                  Total: {seat.status === 'bust' ? `BUST (${ev.total})` : ev.label}
                </span>
                <span style={{ color: isActive ? 'var(--accent)' : 'var(--ink-3)', fontWeight: 700 }}>
                  {seat.status === 'bust' ? 'BUST' : seat.status === 'stood' ? 'STOOD' : isActive ? 'Acting...' : 'Waiting'}
                </span>
              </div>

              {isMe && isActive && (
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  <button type="button" className="btn btn-primary btn-sm" onClick={() => handleAction('hit')}>
                    HIT
                  </button>
                  <button type="button" className="btn btn-secondary btn-sm" onClick={() => handleAction('stand')}>
                    STAND
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    disabled={seat.doubleUsedInMatch || seat.hand.length !== 2}
                    onClick={() => handleAction('double')}
                    title="Double once per match for +2 round points"
                  >
                    DOUBLE 2x
                  </button>
                </div>
              )}
            </div>
          );
        })}
      </div>

      {state.phase === 'round_over' && !finished && (
        <div style={{ textAlign: 'center' }}>
          {isHost ? (
            <button type="button" className="btn btn-primary" onClick={handleNextRound}>
              Deal Round {state.round + 1} →
            </button>
          ) : (
            <div style={{ fontSize: '0.84rem', color: 'var(--ink-3)' }}>
              Waiting for Host to deal Round {state.round + 1}...
            </div>
          )}
        </div>
      )}
    </div>
  );
};

/* =========================================================
   MAIN PARTY GAME ARENA SHELL
   ========================================================= */
export const PartyGameArena: React.FC<PartyGameArenaProps> = ({
  initialLobby,
  profile,
  onToggleSound,
  onBackToLobby,
  onExitToHub,
}) => {
  const isHost = initialLobby.host_id === profile.accountId;
  const players = initialLobby.players;
  const myIdx = Math.max(0, players.findIndex((p) => p.id === profile.accountId));
  const isUno = initialLobby.game_id === 'uno';
  const gameTitle = isUno ? 'UNO Party (2–4P)' : 'Blackjack Party (2–4P)';

  const createInitialState = useCallback((): Record<string, unknown> => {
    if (isUno) {
      const deck = makeUnoDeck();
      const hands = players.map(() => deck.splice(0, 7));
      let sIdx = deck.findIndex(
        (c) => c.color !== 'wild' && !['skip', 'reverse', 'draw2'].includes(c.value)
      );
      if (sIdx < 0) sIdx = 0;
      const [starter] = deck.splice(sIdx, 1);
      const init: UnoPartyState = {
        hands,
        deck,
        discardPile: [starter],
        activeColor: starter.color === 'wild' ? 'red' : starter.color,
        turnIdx: 0,
        direction: 1,
        unoSafe: players.map(() => false),
        hasDrawnThisTurn: false,
        statusMsg: `${players.length}-Player UNO Party started!`,
      };
      return init;
    }
    return createBjRound(
      players.length,
      1,
      players.map(() => 0),
      players.map(() => false)
    );
  }, [isUno, players]);

  const { state, finishInfo, reopenedLobby, commit } = usePartySync<Record<string, unknown>>(
    initialLobby,
    isHost,
    createInitialState
  );

  useEffect(() => {
    if (reopenedLobby) {
      onBackToLobby(initialLobby.id);
    }
  }, [reopenedLobby, initialLobby.id, onBackToLobby]);

  useEffect(() => {
    if (!finishInfo) return;
    if (finishInfo.winnerId === profile.accountId) sound.win();
    else sound.lose();
  }, [finishInfo, profile.accountId]);

  const handlePlayAgainInLobby = async () => {
    if (!isHost) return;
    sound.click();
    await updatePartyLobby(initialLobby.id, {
      status: 'lobby',
      state: {},
      version: 0,
      winner_id: null,
      finish_reason: null,
    });
    onBackToLobby(initialLobby.id);
  };

  const didIWin = finishInfo?.winnerId === profile.accountId;

  return (
    <div style={{ position: 'relative', minHeight: '100vh' }}>
      <WinterSnowfall />
      <header className="shell-topbar">
        <div className="shell-topbar-inner">
          <div className="shell-topbar-left">
            <div className="game-badge-pill">
              <img src="/thepit-logo.jpg" alt="ThePit" className="brand-logo-img sm" />
              <span style={{ color: 'var(--accent)', fontWeight: 800, fontSize: '0.78rem' }}>ThePit</span>
              <span style={{ color: 'var(--ink-3)' }}>·</span>
              <Users size={14} style={{ color: 'var(--accent)' }} />
              <span>{gameTitle}</span>
            </div>
            <span className="elo-pill" style={{ color: 'var(--success)', borderColor: 'rgba(52, 211, 153, 0.35)' }}>
              Friendly Play · 0 ELO · {players.length} Players
            </span>
          </div>
          <div className="shell-topbar-right">
            <button type="button" className="icon-btn" onClick={onToggleSound} aria-label="Toggle sound">
              {profile.soundEnabled ? <Volume2 size={16} /> : <VolumeX size={16} />}
            </button>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => onExitToHub(finishInfo ? (didIWin ? 45 : 20) : 0, Boolean(didIWin), gameTitle)}
            >
              <Home size={14} /> Exit Party
            </button>
          </div>
        </div>
      </header>

      <main className="game-stage">
        {!state ? (
          <div className="game-surface" style={{ textAlign: 'center', padding: 48, color: 'var(--ink-2)' }}>
            Syncing {players.length}-player {gameTitle} table...
          </div>
        ) : isUno ? (
          <UnoPartyView
            players={players}
            myIdx={myIdx}
            state={state as UnoPartyState}
            finished={Boolean(finishInfo)}
            onCommit={(next, fin) => void commit(next, fin)}
          />
        ) : (
          <BjPartyView
            players={players}
            myIdx={myIdx}
            isHost={isHost}
            state={state as BjPartyState}
            finished={Boolean(finishInfo)}
            onCommit={(next, fin) => void commit(next, fin)}
          />
        )}
      </main>

      {finishInfo && (
        <div className="modal-backdrop" role="dialog" aria-modal="true">
          <div className="modal-card" style={{ maxWidth: 440, textAlign: 'center' }}>
            <Trophy size={40} style={{ color: didIWin ? '#FACC15' : 'var(--accent)', marginBottom: 10 }} />
            <h2 style={{ margin: '0 0 8px', fontFamily: 'var(--font-display)' }}>
              {didIWin ? 'Party Victory!' : 'Party Match Finished'}
            </h2>
            <p style={{ margin: '0 0 12px', color: 'var(--ink-2)', fontSize: '0.9rem' }}>
              {finishInfo.reason}
            </p>
            <div className="elo-pill" style={{ margin: '0 auto 18px', display: 'inline-flex', color: 'var(--success)' }}>
              Friendly Party · 0 ELO · +{didIWin ? 45 : 20} XP
            </div>
            <div style={{ display: 'flex', gap: 10, justifyContent: 'center', flexWrap: 'wrap' }}>
              {isHost && (
                <button type="button" className="btn btn-primary" onClick={() => void handlePlayAgainInLobby()}>
                  <RotateCcw size={15} /> Play Again (Lobby)
                </button>
              )}
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => onExitToHub(didIWin ? 45 : 20, Boolean(didIWin), gameTitle)}
              >
                <Home size={15} /> Back to Hub
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
