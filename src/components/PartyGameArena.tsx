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
import { bgTicker } from '../core/bgTimer';
import { WinterSnowfall } from './WinterSnowfall';
import { MatchChatBox } from './MatchChatBox';
import { ActiveColorRing, UnoFaceCard, type UnoCard, type UnoColor, type UnoValue } from '../games/uno/UnoGame';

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
  const [livePlayers, setLivePlayers] = useState<PartyPlayer[]>(lobby.players);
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
      if (Array.isArray(row.players) && row.players.length > 0) {
        setLivePlayers(row.players);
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

    const fetchPartyNow = async () => {
      const latest = await fetchPartyLobby(lobby.id);
      if (latest && active) applyRow(latest);
    };

    let bgCount = 0;
    const unsubBg = bgTicker.subscribe(() => {
      bgCount++;
      if (bgCount % 2 === 0) void fetchPartyNow();
    });

    const onVis = () => {
      if (!document.hidden) void fetchPartyNow();
    };
    document.addEventListener('visibilitychange', onVis);
    window.addEventListener('focus', onVis);

    return () => {
      active = false;
      unsubBg();
      document.removeEventListener('visibilitychange', onVis);
      window.removeEventListener('focus', onVis);
      if (supabase && channelRef.current) void supabase.removeChannel(channelRef.current);
      channelRef.current = null;
    };
  }, [lobby.id, isHost]);

  const commit = useCallback(
    async (
      nextState: T,
      finish?: { winnerId: string | null; reason: string },
      nextPlayers?: PartyPlayer[]
    ) => {
      const nextVer = versionRef.current + 1;
      versionRef.current = nextVer;
      setState(nextState);
      if (nextPlayers) setLivePlayers(nextPlayers);

      const patch: Partial<PartyLobbyRow> = {
        state: nextState,
        version: nextVer,
        status: finish ? 'finished' : 'playing',
        winner_id: finish ? finish.winnerId : null,
        finish_reason: finish ? finish.reason : null,
        ...(nextPlayers ? { players: nextPlayers } : {}),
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

  return { state, livePlayers, finishInfo, reopenedLobby, commit };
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
  unoGraceUntil?: number[];
  hasDrawnThisTurn: boolean;
  statusMsg: string;
}

const PARTY_UNO_GRACE_MS = 3000;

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
  const [unoTurnSec, setUnoTurnSec] = useState(15);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const unoTimeoutRef = useRef('');

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 300);
    return () => window.clearInterval(id);
  }, []);
  const n = players.length;
  const isMyTurn = state.turnIdx === myIdx && !finished;
  const topCard = state.discardPile[state.discardPile.length - 1];
  const myHand = state.hands[myIdx] || [];
  const activeMeta = UNO_NEON[state.activeColor];

  // 15-second turn countdown for UNO Party (at 0s: auto-draw 1 card & pass turn)
  useEffect(() => {
    setUnoTurnSec(15);
    if (finished || !isMyTurn) return;
    const key = `${state.turnIdx}-${state.discardPile.length}-${state.hands[myIdx]?.length || 0}-${state.hasDrawnThisTurn}`;
    const id = window.setInterval(() => {
      setUnoTurnSec((prev) => {
        if (prev <= 1) {
          if (unoTimeoutRef.current !== key) {
            unoTimeoutRef.current = key;
            sound.click();
            const res = drawUnoCards(state.deck, state.discardPile, 1);
            const drawn = res.drawn[0];
            const nextHands = state.hands.map((h) => [...h]);
            if (drawn) nextHands[myIdx].push(drawn);
            const nextUnoSafe = [...state.unoSafe];
            nextUnoSafe[myIdx] = false;
            setPendingWild(null);
            const nextTurn = (((myIdx + state.direction) % n) + n) % n;
            onCommit({
              ...state,
              hands: nextHands,
              deck: res.nextDeck,
              discardPile: res.nextDiscard,
              unoSafe: nextUnoSafe,
              turnIdx: nextTurn,
              hasDrawnThisTurn: false,
              statusMsg: `⏰ ${players[myIdx]?.displayName || 'Player'} timed out (15s) — drew 1 card.`,
            });
          }
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [state.turnIdx, state.discardPile.length, state.hasDrawnThisTurn, isMyTurn, finished, myIdx, n]);

  const nextSeat = (from: number, dir: 1 | -1, steps = 1) =>
    (((from + dir * steps) % n) + n) % n;

  const canCallUno = myHand.length === 1 && !state.unoSafe[myIdx] && !finished;
  const catchableIdx = state.hands.findIndex(
    (h, idx) =>
      idx !== myIdx &&
      h.length === 1 &&
      !state.unoSafe[idx] &&
      nowMs >= (state.unoGraceUntil?.[idx] ?? 0)
  );
  const oppGraceIdx = state.hands.findIndex(
    (h, idx) =>
      idx !== myIdx &&
      h.length === 1 &&
      !state.unoSafe[idx] &&
      nowMs < (state.unoGraceUntil?.[idx] ?? 0)
  );
  const myGraceSecLeft =
    canCallUno && (state.unoGraceUntil?.[myIdx] ?? 0) > nowMs
      ? Math.ceil(((state.unoGraceUntil?.[myIdx] ?? 0) - nowMs) / 1000)
      : 0;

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

    const nextGrace = players.map((_, i) => state.unoGraceUntil?.[i] ?? 0);
    if (nextHands[myIdx].length === 1 && !nextUnoSafe[myIdx]) {
      nextGrace[myIdx] = Date.now() + PARTY_UNO_GRACE_MS;
    } else if (nextHands[myIdx].length !== 1) {
      nextGrace[myIdx] = 0;
    }

    onCommit({
      hands: nextHands,
      deck: workingDeck,
      discardPile: workingDiscard,
      activeColor: nextColor,
      turnIdx: nextTurn,
      direction: nextDir,
      unoSafe: nextUnoSafe,
      unoGraceUntil: nextGrace,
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

        {/* Active Discard Card + 4-Color Ring & Direction */}
        <div className="uno-discard-cluster">
          <UnoFaceCard card={topCard} size="discard" />

          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6 }}>
            <ActiveColorRing activeColor={state.activeColor} />
            <span className="mono" style={{ fontSize: '0.72rem', color: '#A1A1AA' }}>
              {state.direction === 1 ? '↻ CW' : '↺ CCW'}
            </span>
          </div>
        </div>
      </div>

      {/* TURN BANNER */}
      <div className="uno-banner-wrap">
        <div className={`uno-turn-banner ${isMyTurn ? 'is-mine' : ''}`} style={{ display: 'inline-flex', alignItems: 'center', gap: 10 }}>
          <span>
            {isMyTurn
              ? `YOUR TURN · Play ${activeMeta.label} or ${unoLabel(topCard.value)}`
              : `${players[state.turnIdx]?.displayName || 'Opponent'}'s turn...`}
          </span>
          {isMyTurn && !finished && (
            <span
              className="mono"
              style={{
                color: unoTurnSec <= 5 ? '#FF4557' : '#C8FF2E',
                fontWeight: 900,
              }}
            >
              ⏱ {unoTurnSec}s
            </span>
          )}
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
                  onClick={() => {
                    if (!playable) return;
                    sound.card();
                    if (card.color === 'wild') setPendingWild(card);
                    else playCard(card);
                  }}
                />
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
            ⚡{' '}
            {catchableIdx >= 0
              ? 'CATCH UNO (+2)'
              : oppGraceIdx >= 0
              ? `CATCH IN ${Math.ceil(((state.unoGraceUntil?.[oppGraceIdx] ?? 0) - nowMs) / 1000)}s`
              : myGraceSecLeft > 0
              ? `CALL UNO! (${myGraceSecLeft}s)`
              : 'UNO!'}
          </button>
        </div>
      </div>
    </div>
  );
};

/* =========================================================
   BLACKJACK PARTY (2–4 PLAYERS VS COMMON DEALER · H17)
   ========================================================= */
const BJ_PARTY_TURN_SEC = 15;

interface BjPartySeat {
  hand: PlayingCard[];
  splitHand?: PlayingCard[] | null;
  activeSubHand?: 0 | 1;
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
  turnStartedAt: number;
  phase: 'player_turns' | 'round_over';
  banner: string;
}

function bjCardVal(c: PlayingCard): number {
  if (c.rank === 14) return 11;
  if (c.rank >= 10) return 10;
  return c.rank;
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
    turnStartedAt: Date.now(),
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
  const [secondsLeft, setSecondsLeft] = useState(BJ_PARTY_TURN_SEC);

  const pickBestSeatEval = (seat: BjPartySeat) => {
    const eA = evalBjHand(seat.hand);
    if (!seat.splitHand || seat.splitHand.length === 0) return eA;
    const eB = evalBjHand(seat.splitHand);
    if (eA.total > 21 && eB.total > 21) return eA;
    if (eA.total > 21) return eB;
    if (eB.total > 21) return eA;
    return eB.total > eA.total ? eB : eA;
  };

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

    // Score each player who beat the Dealer (best valid hand if split)
    const qualifying: { idx: number; scoreKey: number }[] = [];
    seats.forEach((s, idx) => {
      const ev = pickBestSeatEval(s);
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
        turnStartedAt: Date.now(),
        banner: `${players[nextPlaying].displayName}'s turn!`,
      });
    } else {
      resolveRoundWithDealer(nextDeck, nextSeats);
    }
  };

  const finishMySubHand = (nextDeck: PlayingCard[], nextSeats: BjPartySeat[], subStatus: 'stood' | 'bust') => {
    const seat = nextSeats[myIdx];
    if (seat.splitHand && (seat.activeSubHand ?? 0) === 0) {
      seat.activeSubHand = 1;
      onCommit({
        ...state,
        deck: nextDeck,
        seats: nextSeats,
        turnStartedAt: Date.now(),
        banner: `${players[myIdx].displayName} playing Split Hand 2!`,
      });
      return;
    }
    const best = pickBestSeatEval(seat);
    seat.status = best.total > 21 ? 'bust' : subStatus === 'bust' && !seat.splitHand ? 'bust' : 'stood';
    advanceOrFinish(nextDeck, nextSeats);
  };

  const handleAction = (action: 'hit' | 'stand' | 'double' | 'split') => {
    if (!isMyTurn || !mySeat) return;
    sound.card();
    const nextDeck = [...state.deck];
    const nextSeats = state.seats.map((s) => ({
      ...s,
      hand: [...s.hand],
      splitHand: s.splitHand ? [...s.splitHand] : null,
    }));
    const seat = nextSeats[myIdx];

    if (action === 'split') {
      if (seat.splitHand || seat.hand.length !== 2 || bjCardVal(seat.hand[0]) !== bjCardVal(seat.hand[1])) return;
      const d1 = nextDeck.pop();
      const d2 = nextDeck.pop();
      if (!d1 || !d2) return;
      seat.splitHand = [seat.hand[1], d2];
      seat.hand = [seat.hand[0], d1];
      seat.activeSubHand = 0;
      onCommit({
        ...state,
        deck: nextDeck,
        seats: nextSeats,
        turnStartedAt: Date.now(),
        banner: `${players[myIdx].displayName} split their pair!`,
      });
      return;
    }

    if (action === 'stand') {
      finishMySubHand(nextDeck, nextSeats, 'stood');
      return;
    }

    const playingSplit = Boolean(seat.splitHand) && (seat.activeSubHand ?? 0) === 1;
    const card = nextDeck.pop();
    if (card) {
      if (playingSplit && seat.splitHand) seat.splitHand.push(card);
      else seat.hand.push(card);
    }
    const activeCards = playingSplit && seat.splitHand ? seat.splitHand : seat.hand;
    const ev = evalBjHand(activeCards);

    if (action === 'double') {
      seat.doubledThisRound = true;
      seat.doubleUsedInMatch = true;
      finishMySubHand(nextDeck, nextSeats, ev.total > 21 ? 'bust' : 'stood');
      return;
    }

    // HIT
    if (ev.total > 21) {
      finishMySubHand(nextDeck, nextSeats, 'bust');
    } else if (ev.total === 21) {
      finishMySubHand(nextDeck, nextSeats, 'stood');
    } else {
      onCommit({
        ...state,
        deck: nextDeck,
        seats: nextSeats,
        turnStartedAt: Date.now(),
        banner: `${players[myIdx].displayName} hit (${ev.label}).`,
      });
    }
  };

  // 10-second turn countdown (strictly ends turn on 0s + Seat 0 fallback at +2s)
  const timeoutGuardRef = useRef<string>('');
  useEffect(() => {
    if (state.phase !== 'player_turns' || finished) {
      setSecondsLeft(BJ_PARTY_TURN_SEC);
      return;
    }
    const tick = () => {
      const elapsed = Math.floor((Date.now() - (state.turnStartedAt || Date.now())) / 1000);
      const rem = Math.max(0, BJ_PARTY_TURN_SEC - elapsed);
      setSecondsLeft(rem);
      const key = `${state.round}-${state.turnIdx}-${state.turnStartedAt}`;
      if (rem === 0 && timeoutGuardRef.current !== key) {
        if (isMyTurn) {
          timeoutGuardRef.current = key;
          const nextSeats = state.seats.map((s) => ({
            ...s,
            hand: [...s.hand],
            splitHand: s.splitHand ? [...s.splitHand] : null,
          }));
          nextSeats[myIdx].status = 'stood';
          advanceOrFinish([...state.deck], nextSeats);
        } else if (myIdx === 0 && elapsed >= BJ_PARTY_TURN_SEC + 2) {
          timeoutGuardRef.current = key;
          const activeIdx = state.turnIdx;
          const nextSeats = state.seats.map((s) => ({
            ...s,
            hand: [...s.hand],
            splitHand: s.splitHand ? [...s.splitHand] : null,
          }));
          if (nextSeats[activeIdx]) {
            nextSeats[activeIdx].status = 'stood';
          }
          const nextPlaying = nextSeats.findIndex((s, i) => i > activeIdx && s.status === 'playing');
          if (nextPlaying >= 0) {
            onCommit({
              ...state,
              seats: nextSeats,
              turnIdx: nextPlaying,
              turnStartedAt: Date.now(),
              banner: `${players[activeIdx]?.displayName || 'Player'} timed out — ${players[nextPlaying].displayName}'s turn!`,
            });
          } else {
            resolveRoundWithDealer([...state.deck], nextSeats);
          }
        }
      }
    };
    tick();
    const id = window.setInterval(tick, 400);
    return () => window.clearInterval(id);
  }, [state.turnStartedAt, state.turnIdx, state.phase, isMyTurn, myIdx, finished]);

  // Auto-deal next hand after 2.6s when round_over (no manual button needed!)
  useEffect(() => {
    if (state.phase !== 'round_over' || finished) return;
    if (myIdx !== 0 && !isHost) return;
    const t = window.setTimeout(() => {
      sound.card();
      const next = createBjRound(
        players.length,
        state.round + 1,
        state.scores,
        state.seats.map((s) => s.doubleUsedInMatch)
      );
      onCommit(next);
    }, 2600);
    return () => window.clearTimeout(t);
  }, [state.phase, state.round, finished, myIdx, isHost]);

  const handleNextRoundUnused = false;
  void handleNextRoundUnused;

  const dealerEval = evalBjHand(state.dealerHand);
  const dealerVisibleEval = state.dealerRevealed
    ? dealerEval
    : evalBjHand(state.dealerHand.slice(0, 1));
  const centerStatusText =
    state.phase === 'round_over'
      ? state.banner
      : isMyTurn
      ? 'Your turn'
      : `${players[state.turnIdx]?.displayName || 'Player'} is thinking...`;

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
      {/* TOP (CENTER): Round Banner + Common Dealer Zone (Exact 1v1 Table UI) */}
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
          <span style={{ color: 'var(--ink-3)' }}>·</span>
          <span style={{ color: 'var(--success)' }}>{players.length} Seats</span>
          {state.phase === 'player_turns' && !finished && (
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
                background: state.dealerRevealed && dealerEval.total > 21 ? 'rgba(248,113,113,0.18)' : 'var(--surface-subtle)',
                color: state.dealerRevealed && dealerEval.total > 21 ? 'var(--danger)' : 'var(--ink)',
                border: '1px solid var(--border)',
              }}
            >
              {state.dealerRevealed
                ? dealerEval.total > 21
                  ? `BUST (${dealerEval.total})`
                  : dealerEval.label
                : `${dealerVisibleEval.total} + ?`}
            </span>
          </div>
          <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', paddingLeft: state.dealerHand.length > 1 ? 18 : 0 }}>
            {state.dealerHand.map((card, i) => (
              <div key={`${card.id}-${i}`} style={{ marginLeft: i === 0 ? 0 : -22, zIndex: i + 1 }}>
                <CardView card={card} hidden={!state.dealerRevealed && i === 1} />
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* CENTER: Deck + Short Live Status + Next Hand Button */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 16,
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

        {state.phase === 'round_over' && !finished && (
          <span className="elo-pill mono" style={{ color: 'var(--accent)', fontSize: '0.76rem' }}>
            Dealing Hand #{state.round + 1}...
          </span>
        )}
      </div>

      {/* BOTTOM: 2 to 4 Seats Around the Table (Exact 1v1 Seat Card Design) */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns:
            players.length <= 2
              ? 'repeat(2, minmax(0, 1fr))'
              : 'repeat(auto-fit, minmax(230px, 1fr))',
          gap: 18,
          alignItems: 'stretch',
        }}
      >
        {players.map((p, idx) => {
          const seat = state.seats[idx];
          if (!seat) return null;
          const ev = evalBjHand(seat.hand);
          const isActive = state.phase === 'player_turns' && state.turnIdx === idx && !finished;
          const isMe = idx === myIdx;
          const seatScore = state.scores[idx] || 0;
          return (
            <div
              key={p.id}
              style={{
                padding: '16px 18px',
                borderRadius: 16,
                background: isActive ? 'rgba(198, 241, 53, 0.06)' : 'rgba(15, 19, 17, 0.78)',
                border: isActive ? '1.5px solid var(--accent)' : '1px solid #28362D',
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'space-between',
                gap: 12,
              }}
            >
              {/* Seat Header: Avatar + Name + Pips + Total */}
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
                  <div
                    className="avatar-badge sm"
                    style={{
                      background: '#23232B',
                      border: isMe ? '1.5px solid var(--accent)' : '1px solid var(--border-strong)',
                      color: '#F4F4F6',
                    }}
                  >
                    {p.displayName.slice(0, 2).toUpperCase()}
                  </div>
                  <div>
                    <div style={{ fontWeight: 800, fontSize: '0.92rem', display: 'flex', alignItems: 'center', gap: 5 }}>
                      <span>{p.displayName}</span>
                      {isMe && <span style={{ color: 'var(--ink-3)', fontSize: '0.74rem' }}>(You)</span>}
                      {seat.doubledThisRound && (
                        <span className="tier-chip" style={{ background: 'rgba(234, 179, 8, 0.22)', color: '#FDE047', fontWeight: 800 }}>
                          2x
                        </span>
                      )}
                    </div>
                    <div style={{ display: 'flex', gap: 5, marginTop: 4 }}>
                      {[0, 1, 2].map((pip) => (
                        <span
                          key={pip}
                          style={{
                            width: 9,
                            height: 9,
                            borderRadius: '50%',
                            background: pip < seatScore ? (isMe ? '#C6F135' : '#60A5FA') : 'rgba(255,255,255,0.14)',
                            border: '1px solid rgba(255,255,255,0.2)',
                            display: 'inline-block',
                          }}
                        />
                      ))}
                    </div>
                  </div>
                </div>

                <div style={{ textAlign: 'right' }}>
                  <div
                    className="mono"
                    style={{
                      fontSize: '1.1rem',
                      fontWeight: 900,
                      color: seat.status === 'bust' ? 'var(--danger)' : isMe ? 'var(--accent)' : '#F4F4F6',
                    }}
                  >
                    {seat.status === 'bust' ? 'BUST' : ev.label}
                  </div>
                  <div style={{ fontSize: '0.7rem', color: isActive ? 'var(--accent)' : 'var(--ink-3)', fontWeight: 700 }}>
                    {seat.status === 'bust'
                      ? `(${ev.total})`
                      : seat.status === 'stood'
                      ? 'Stood'
                      : isActive
                      ? 'Thinking...'
                      : 'Waiting'}
                  </div>
                </div>
              </div>

              {/* Overlapped Cards (~32% overlap, supports Split Hands!) */}
              {seat.splitHand ? (
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                  <div style={{ padding: 6, borderRadius: 10, border: isActive && (seat.activeSubHand ?? 0) === 0 ? '1.5px solid var(--accent)' : '1px solid var(--border)', textAlign: 'center' }}>
                    <div className="mono" style={{ fontSize: '0.68rem', color: 'var(--ink-3)', marginBottom: 4 }}>
                      H1 · {evalBjHand(seat.hand).label}
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'center', paddingLeft: seat.hand.length > 1 ? 18 : 0 }}>
                      {seat.hand.map((card, ci) => (
                        <div key={`${card.id}-${ci}`} style={{ marginLeft: ci === 0 ? 0 : -24, zIndex: ci + 1 }}>
                          <CardView card={card} />
                        </div>
                      ))}
                    </div>
                  </div>
                  <div style={{ padding: 6, borderRadius: 10, border: isActive && seat.activeSubHand === 1 ? '1.5px solid var(--accent)' : '1px solid var(--border)', textAlign: 'center' }}>
                    <div className="mono" style={{ fontSize: '0.68rem', color: 'var(--ink-3)', marginBottom: 4 }}>
                      H2 · {evalBjHand(seat.splitHand).label}
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'center', paddingLeft: seat.splitHand.length > 1 ? 18 : 0 }}>
                      {seat.splitHand.map((card, ci) => (
                        <div key={`${card.id}-${ci}`} style={{ marginLeft: ci === 0 ? 0 : -24, zIndex: ci + 1 }}>
                          <CardView card={card} />
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              ) : (
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'center',
                    alignItems: 'center',
                    minHeight: 98,
                    paddingLeft: seat.hand.length > 1 ? 22 : 0,
                  }}
                >
                  {seat.hand.map((card, ci) => (
                    <div key={`${card.id}-${ci}`} style={{ marginLeft: ci === 0 ? 0 : -24, zIndex: ci + 1 }}>
                      <CardView card={card} />
                    </div>
                  ))}
                </div>
              )}

              {/* Action Buttons under YOUR seat */}
              {isMe ? (
                <div style={{ display: 'flex', gap: 8, justifyContent: 'center', flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    disabled={!isActive}
                    onClick={() => handleAction('hit')}
                  >
                    HIT
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    disabled={!isActive}
                    onClick={() => handleAction('stand')}
                  >
                    STAND
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    disabled={!isActive || seat.doubleUsedInMatch || seat.hand.length !== 2}
                    onClick={() => handleAction('double')}
                    title="Double once per match for +2 round points"
                  >
                    DOUBLE 2x
                  </button>
                  {isActive &&
                    !seat.splitHand &&
                    seat.hand.length === 2 &&
                    bjCardVal(seat.hand[0]) === bjCardVal(seat.hand[1]) && (
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        style={{ borderColor: '#FACC15', color: '#FACC15' }}
                        onClick={() => handleAction('split')}
                        title="Split pair into 2 hands"
                      >
                        SPLIT
                      </button>
                    )}
                </div>
              ) : (
                <div style={{ height: 32, display: 'grid', placeItems: 'center', fontSize: '0.76rem', color: 'var(--ink-3)' }}>
                  {isActive ? `${p.displayName} is acting...` : seat.status === 'stood' ? 'Locked in' : seat.status === 'bust' ? 'Busted' : 'In queue'}
                </div>
              )}
            </div>
          );
        })}
      </div>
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
  const isUno = initialLobby.game_id === 'uno';
  const gameTitle = isUno ? 'UNO Party (2–4P)' : 'Blackjack Party (2–4P)';

  const createInitialState = useCallback((): Record<string, unknown> => {
    const initPlayers = initialLobby.players;
    if (isUno) {
      const deck = makeUnoDeck();
      const hands = initPlayers.map(() => deck.splice(0, 7));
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
        unoSafe: initPlayers.map(() => false),
        hasDrawnThisTurn: false,
        statusMsg: `${initPlayers.length}-Player UNO Party started!`,
      };
      return init;
    }
    return createBjRound(
      initPlayers.length,
      1,
      initPlayers.map(() => 0),
      initPlayers.map(() => false)
    );
  }, [isUno, initialLobby.players]);

  const { state, livePlayers: players, finishInfo, reopenedLobby, commit } = usePartySync<Record<string, unknown>>(
    initialLobby,
    isHost,
    createInitialState
  );

  const myIdx = Math.max(0, players.findIndex((p) => p.id === profile.accountId));

  // Live Party Presence & 15-Second Disconnect Detector (Alt+F4 / Tab Close)
  const PARTY_DISC_SEC = 10;
  const [disconnectedMap, setDisconnectedMap] = useState<Record<string, number>>({});
  const [nowTick, setNowTick] = useState(() => Date.now());
  const seenIdsRef = useRef<Set<string>>(new Set([profile.accountId]));
  const removedIdsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    if (!supabase || finishInfo) return;
    const ch = supabase.channel(`presence:party:${initialLobby.id}`, {
      config: { presence: { key: profile.accountId }, broadcast: { self: false } },
    });

    const syncPresence = () => {
      const onlineKeys = new Set(Object.keys(ch.presenceState()));
      onlineKeys.forEach((k) => seenIdsRef.current.add(k));
      setDisconnectedMap((prev) => {
        const next = { ...prev };
        for (const p of players) {
          if (p.id === profile.accountId) continue;
          if (onlineKeys.has(p.id)) {
            delete next[p.id];
          } else if (seenIdsRef.current.has(p.id) && !next[p.id]) {
            next[p.id] = Date.now();
          }
        }
        return next;
      });
    };

    ch.on('presence', { event: 'sync' }, syncPresence)
      .on('presence', { event: 'join' }, ({ key }) => {
        seenIdsRef.current.add(key);
        setDisconnectedMap((prev) => {
          if (!prev[key]) return prev;
          const next = { ...prev };
          delete next[key];
          return next;
        });
      })
      .on('presence', { event: 'leave' }, ({ key }) => {
        if (key === profile.accountId) return;
        seenIdsRef.current.add(key);
        setDisconnectedMap((prev) => (prev[key] ? prev : { ...prev, [key]: Date.now() }));
      })
      .on('broadcast', { event: 'tab_closing' }, ({ payload }) => {
        const uid = payload?.userId as string | undefined;
        if (uid && uid !== profile.accountId) {
          seenIdsRef.current.add(uid);
          setDisconnectedMap((prev) => (prev[uid] ? prev : { ...prev, [uid]: Date.now() }));
        }
      })
      .subscribe(async (status) => {
        if (status === 'SUBSCRIBED') {
          await ch.track({ userId: profile.accountId, onlineAt: Date.now() });
        }
      });

    const handleUnload = () => {
      void ch.send({ type: 'broadcast', event: 'tab_closing', payload: { userId: profile.accountId } });
      void ch.untrack();
    };
    window.addEventListener('pagehide', handleUnload);
    window.addEventListener('beforeunload', handleUnload);

    return () => {
      window.removeEventListener('pagehide', handleUnload);
      window.removeEventListener('beforeunload', handleUnload);
      if (supabase) void supabase.removeChannel(ch);
    };
  }, [initialLobby.id, profile.accountId, players.length, Boolean(finishInfo)]);

  // Tick every 500ms while someone is disconnected; at 15s either end match (2P) or remove player (3-4P)
  useEffect(() => {
    const discIds = Object.keys(disconnectedMap);
    if (discIds.length === 0 || finishInfo || !state) return;

    const id = window.setInterval(() => {
      const now = Date.now();
      setNowTick(now);

      // Lowest-index online player acts as authoritative coordinator
      const onlinePlayers = players.filter((p) => !disconnectedMap[p.id]);
      const coordinator = onlinePlayers[0];
      if (!coordinator || coordinator.id !== profile.accountId) return;

      for (const uid of discIds) {
        const started = disconnectedMap[uid];
        if (!started || removedIdsRef.current.has(uid)) continue;
        const elapsed = Math.floor((now - started) / 1000);
        if (elapsed < PARTY_DISC_SEC) continue;

        const dropIdx = players.findIndex((p) => p.id === uid);
        if (dropIdx < 0) continue;
        removedIdsRef.current.add(uid);
        const droppedPlayer = players[dropIdx];
        const remainingPlayers = players.filter((p) => p.id !== uid);

        // If <= 1 player left -> remaining player wins automatically!
        if (remainingPlayers.length <= 1) {
          const winner = remainingPlayers[0] || players[myIdx];
          void commit(
            state,
            {
              winnerId: winner?.id ?? null,
              reason: `${droppedPlayer.displayName} disconnected (10s) — ${winner?.displayName || 'Remaining player'} wins!`,
            },
            remainingPlayers.length > 0 ? remainingPlayers : players
          );
          return;
        }

        // 3 or 4 players -> remove disconnected player cleanly so remaining 2-3 players keep playing!
        if (isUno) {
          const u = state as UnoPartyState;
          const nextHands = u.hands.filter((_, i) => i !== dropIdx);
          const nextUnoSafe = u.unoSafe.filter((_, i) => i !== dropIdx);
          let nextTurn = u.turnIdx;
          if (dropIdx < nextTurn) nextTurn -= 1;
          if (nextTurn >= remainingPlayers.length) nextTurn = 0;
          void commit(
            {
              ...u,
              hands: nextHands,
              unoSafe: nextUnoSafe,
              turnIdx: nextTurn,
              hasDrawnThisTurn: false,
              statusMsg: `${droppedPlayer.displayName} disconnected and was removed — match continues!`,
            },
            undefined,
            remainingPlayers
          );
        } else {
          const b = state as BjPartyState;
          const nextSeats = b.seats.filter((_, i) => i !== dropIdx);
          const nextScores = b.scores.filter((_, i) => i !== dropIdx);
          let nextTurn = b.turnIdx;
          if (dropIdx < nextTurn) nextTurn -= 1;
          if (nextTurn >= remainingPlayers.length) nextTurn = 0;
          const nextPlaying = nextSeats.findIndex((s) => s.status === 'playing');
          void commit(
            {
              ...b,
              seats: nextSeats,
              scores: nextScores,
              turnIdx: nextPlaying >= 0 ? nextPlaying : 0,
              turnStartedAt: Date.now(),
              banner: `${droppedPlayer.displayName} disconnected and was removed — match continues!`,
            },
            undefined,
            remainingPlayers
          );
        }
      }
    }, 500);

    return () => window.clearInterval(id);
  }, [disconnectedMap, finishInfo, state, players, profile.accountId, isUno, myIdx, commit]);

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
        {/* Live Party Disconnect Warning Banner (15s countdown -> Remove or Auto-Win) */}
        {!finishInfo && Object.keys(disconnectedMap).length > 0 && (
          <div style={{ maxWidth: 820, margin: '0 auto 14px', display: 'flex', flexDirection: 'column', gap: 8 }}>
            {Object.entries(disconnectedMap).map(([uid, startedAt]) => {
              const dp = players.find((p) => p.id === uid);
              if (!dp) return null;
              const rem = Math.max(0, PARTY_DISC_SEC - Math.floor((nowTick - startedAt) / 1000));
              return (
                <div
                  key={uid}
                  style={{
                    padding: '10px 16px',
                    borderRadius: 12,
                    background: 'rgba(245, 158, 11, 0.14)',
                    border: '1.5px solid rgba(245, 158, 11, 0.6)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 12,
                    fontSize: '0.84rem',
                    fontWeight: 700,
                    color: '#FDE68A',
                  }}
                >
                  <span>⚠ {dp.displayName} disconnected — waiting for reconnect...</span>
                  <span className="mono" style={{ color: '#FACC15' }}>
                    {players.length <= 2 ? `Auto-Win in ${rem}s` : `Removing in ${rem}s`}
                  </span>
                </div>
              );
            })}
          </div>
        )}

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

        <MatchChatBox
          roomId={`party-${initialLobby.id}`}
          myId={profile.accountId}
          myName={profile.customization.displayName}
        />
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
