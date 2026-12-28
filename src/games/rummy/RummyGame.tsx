import React, { useEffect, useMemo, useRef, useState } from 'react';
import { shuffleCards } from '../../core/cards';
import { defineGameModule, type GameComponentProps } from '../../core/types';
import { usePvpState } from '../../core/pvp';
import { sound } from '../../core/sound';

type TileColor = 'red' | 'yellow' | 'blue' | 'black';

interface RemiTile {
  id: string;
  num: number; // 1..13, or 0 for Joker (Joly)
  color: TileColor | 'joker';
  isJoker: boolean;
}

const COLORS: TileColor[] = ['red', 'yellow', 'blue', 'black'];

const COLOR_HEX: Record<TileColor, string> = {
  red: '#DC2626',
  yellow: '#B45309',
  blue: '#2563EB',
  black: '#18181B',
};

const COLOR_DOT: Record<TileColor, string> = {
  red: '#EF4444',
  yellow: '#EAB308',
  blue: '#3B82F6',
  black: '#18181B',
};

const COLOR_NAME: Record<TileColor, string> = {
  red: 'Red',
  yellow: 'Yellow',
  blue: 'Blue',
  black: 'Black',
};

const SLOTS_PER_ROW = 13;
const TOTAL_SLOTS = SLOTS_PER_ROW * 2; // 26 slots across 2 rows

/** 106-tile classic Romanian Remi set: 2 × (1..13 × 4 colors) + 2 Joly (Jokers) */
function createRemi106Set(): RemiTile[] {
  const pool: RemiTile[] = [];
  for (let copy = 0; copy < 2; copy++) {
    for (const color of COLORS) {
      for (let num = 1; num <= 13; num++) {
        pool.push({
          id: `${num}-${color}-${copy}`,
          num,
          color,
          isJoker: false,
        });
      }
    }
  }
  pool.push({ id: 'joly-0', num: 0, color: 'joker', isJoker: true });
  pool.push({ id: 'joly-1', num: 0, color: 'joker', isJoker: true });
  return shuffleCards(pool);
}

function tilePenaltyPoints(t: RemiTile): number {
  if (t.isJoker) return 25;
  if (t.num === 1) return 10;
  return Math.min(10, t.num);
}

/**
 * Validates a Tertă / Formație (3–4 tiles, same number, distinct colors, Joly substitutes missing colors)
 */
function isValidSet(tiles: RemiTile[]): boolean {
  if (tiles.length < 3 || tiles.length > 4) return false;
  const normals = tiles.filter((t) => !t.isJoker);
  if (normals.length === 0) return false;
  const targetNum = normals[0].num;
  const seenColors = new Set<string>();
  for (const t of normals) {
    if (t.num !== targetNum || seenColors.has(t.color)) return false;
    seenColors.add(t.color);
  }
  return true;
}

/**
 * Validates a Suită (3–13 consecutive tiles, same color; 1 allowed at start OR end, never middle; Joly fills gaps)
 */
function isValidRun(tiles: RemiTile[]): boolean {
  if (tiles.length < 3 || tiles.length > 13) return false;
  const normals = tiles.filter((t) => !t.isJoker);
  if (normals.length === 0) return false;

  const targetColor = normals[0].color;
  const seenNums = new Set<number>();
  for (const t of normals) {
    if (t.color !== targetColor || seenNums.has(t.num)) return false;
    seenNums.add(t.num);
  }

  const L = tiles.length;
  // Check Ace-low (1..13)
  const lowNums = normals.map((t) => t.num);
  const lowMin = Math.min(...lowNums);
  const lowMax = Math.max(...lowNums);
  if (lowMax - lowMin + 1 <= L) {
    return true;
  }

  // Check Ace-high (2..14, where 1 = 14 at the very end, never in the middle)
  if (seenNums.has(1)) {
    const highNums = normals.map((t) => (t.num === 1 ? 14 : t.num));
    const highMin = Math.min(...highNums);
    const highMax = Math.max(...highNums);
    if (highMin >= 2 && highMax - highMin + 1 <= L) {
      return true;
    }
  }

  return false;
}

function classifyGroup(tiles: RemiTile[]): 'set' | 'run' | null {
  if (isValidSet(tiles)) return 'set';
  if (isValidRun(tiles)) return 'run';
  return null;
}

/** Extract contiguous tile groups from each of the 2 rack rows */
function analyzeRackRows(slots: Array<RemiTile | null>): {
  validSlotIndices: Set<number>;
  validGroupCount: number;
  groupedTileCount: number;
  allTilesValid: boolean;
  totalTiles: number;
} {
  const validSlotIndices = new Set<number>();
  let validGroupCount = 0;
  let groupedTileCount = 0;
  let totalTiles = 0;

  for (let row = 0; row < 2; row++) {
    const rowStart = row * SLOTS_PER_ROW;
    const rowEnd = rowStart + SLOTS_PER_ROW;
    let i = rowStart;
    while (i < rowEnd) {
      if (!slots[i]) {
        i++;
        continue;
      }
      const groupIndices: number[] = [];
      const groupTiles: RemiTile[] = [];
      while (i < rowEnd && slots[i]) {
        groupIndices.push(i);
        groupTiles.push(slots[i]!);
        totalTiles++;
        i++;
      }
      if (classifyGroup(groupTiles)) {
        validGroupCount++;
        groupedTileCount += groupTiles.length;
        for (const idx of groupIndices) validSlotIndices.add(idx);
      }
    }
  }

  return {
    validSlotIndices,
    validGroupCount,
    groupedTileCount,
    allTilesValid: totalTiles > 0 && groupedTileCount === totalTiles,
    totalTiles,
  };
}

/**
 * Fast memoized Joker-aware solver to detect if a set of tiles (e.g. 14 tiles)
 * can be completely partitioned into valid Suite & Terțe ("Închis pe tablă").
 */
function partitionTiles(
  tiles: RemiTile[],
  memo = new Set<string>(),
  budget = { steps: 900 }
): RemiTile[][] | null {
  if (tiles.length === 0) return [];
  if (tiles.length < 3 || budget.steps <= 0) return null;
  budget.steps -= 1;

  const key = tiles
    .map((t) => (t.isJoker ? 'J' : `${t.num}${t.color[0]}`))
    .sort()
    .join(',');
  if (memo.has(key)) return null;

  const jokers = tiles.filter((t) => t.isJoker);
  const normals = tiles.filter((t) => !t.isJoker);

  if (normals.length === 0) {
    memo.add(key);
    return null;
  }

  // Anchor on the first normal tile to avoid permutation blowup
  const anchor = normals[0];

  // Candidate 1: Sets containing `anchor` (with 0, 1, or 2 jokers)
  const sameNum = normals.filter((t) => t.id !== anchor.id && t.num === anchor.num && t.color !== anchor.color);
  const byColor = new Map<string, RemiTile>();
  for (const t of sameNum) if (!byColor.has(t.color)) byColor.set(t.color, t);
  const uniqueSame = Array.from(byColor.values());

  const setCandidates: RemiTile[][] = [];
  // 4-tile pure set
  if (uniqueSame.length === 3) setCandidates.push([anchor, ...uniqueSame]);
  // 3-tile pure sets
  for (let i = 0; i < uniqueSame.length; i++) {
    for (let j = i + 1; j < uniqueSame.length; j++) {
      setCandidates.push([anchor, uniqueSame[i], uniqueSame[j]]);
    }
  }
  // 3-tile sets with 1 Joker
  if (jokers.length >= 1) {
    for (let i = 0; i < uniqueSame.length; i++) {
      setCandidates.push([anchor, uniqueSame[i], jokers[0]]);
    }
  }
  // 3-tile set with 2 Jokers
  if (jokers.length >= 2) {
    setCandidates.push([anchor, jokers[0], jokers[1]]);
  }

  for (const group of setCandidates) {
    const used = new Set(group.map((g) => g.id));
    const rem = tiles.filter((t) => !used.has(t.id));
    const sub = partitionTiles(rem, memo, budget);
    if (sub) return [group, ...sub];
  }

  // Candidate 2: Runs containing `anchor` (same color, 0..2 jokers filling gaps)
  const sameColor = normals.filter((t) => t.color === anchor.color);
  const byNum = new Map<number, RemiTile>();
  for (const t of sameColor) {
    if (t.id === anchor.id || !byNum.has(t.num)) byNum.set(t.num, t);
  }
  byNum.set(anchor.num, anchor);

  const tryRunScale = (aceHigh: boolean): RemiTile[][] | null => {
    const anchorVal = aceHigh && anchor.num === 1 ? 14 : anchor.num;
    const minBound = aceHigh ? 2 : 1;
    const maxBound = aceHigh ? 14 : 13;

    for (let len = 3; len <= Math.min(7, tiles.length); len++) {
      for (let start = Math.max(minBound, anchorVal - len + 1); start <= Math.min(anchorVal, maxBound - len + 1); start++) {
        const end = start + len - 1;
        const group: RemiTile[] = [];
        let jokersUsed = 0;
        let possible = true;

        for (let v = start; v <= end; v++) {
          const lookupNum = v === 14 ? 1 : v;
          const found = byNum.get(lookupNum);
          if (found) {
            group.push(found);
          } else if (jokersUsed < jokers.length) {
            group.push(jokers[jokersUsed]);
            jokersUsed++;
          } else {
            possible = false;
            break;
          }
        }

        if (possible && group.some((g) => g.id === anchor.id)) {
          const used = new Set(group.map((g) => g.id));
          const rem = tiles.filter((t) => !used.has(t.id));
          const sub = partitionTiles(rem, memo, budget);
          if (sub) return [group, ...sub];
        }
      }
    }
    return null;
  };

  const lowRes = tryRunScale(false);
  if (lowRes) return lowRes;
  if (anchor.num === 1 || anchor.num >= 10) {
    const highRes = tryRunScale(true);
    if (highRes) return highRes;
  }

  memo.add(key);
  return null;
}

/** Checks if a 15-tile hand can close on board (14 valid tiles + 1 discard tile) */
function findClosingHand(tiles15: RemiTile[]): { groups: RemiTile[][]; discardTile: RemiTile } | null {
  if (tiles15.length !== 15) return null;
  const memo = new Set<string>();
  // Try discarding non-jokers first (never discard a Joker when closing if avoidable)
  const indices = tiles15
    .map((t, i) => ({ i, p: t.isJoker ? 1 : 0 }))
    .sort((a, b) => a.p - b.p)
    .map((x) => x.i);

  for (const idx of indices) {
    const remaining14 = tiles15.filter((_, i) => i !== idx);
    const groups = partitionTiles(remaining14, memo, { steps: 650 });
    if (groups) {
      return { groups, discardTile: tiles15[idx] };
    }
  }
  return null;
}

/** Auto-organize tiles into valid groups + loose tiles neatly across the 2 rows */
function buildAutoGroupedSlots(tiles: RemiTile[]): Array<RemiTile | null> {
  const remaining = [...tiles];
  const groups: RemiTile[][] = [];

  // Extract greedy pure runs first
  for (const color of COLORS) {
    const sorted = remaining
      .filter((t) => !t.isJoker && t.color === color)
      .sort((a, b) => a.num - b.num);
    const dedup: RemiTile[] = [];
    for (const t of sorted) {
      if (dedup.length === 0 || dedup[dedup.length - 1].num !== t.num) dedup.push(t);
    }
    let i = 0;
    while (i < dedup.length) {
      const seq = [dedup[i]];
      let j = i + 1;
      while (j < dedup.length && dedup[j].num === seq[seq.length - 1].num + 1) {
        seq.push(dedup[j]);
        j++;
      }
      if (seq.length >= 3) {
        groups.push(seq);
        const ids = new Set(seq.map((s) => s.id));
        for (let k = remaining.length - 1; k >= 0; k--) {
          if (ids.has(remaining[k].id)) remaining.splice(k, 1);
        }
      }
      i = j;
    }
  }

  // Extract greedy pure sets
  for (let num = 1; num <= 13; num++) {
    const candidates = remaining.filter((t) => !t.isJoker && t.num === num);
    const unique: RemiTile[] = [];
    const seen = new Set<string>();
    for (const c of candidates) {
      if (!seen.has(c.color)) {
        seen.add(c.color);
        unique.push(c);
      }
    }
    if (unique.length >= 3) {
      const grp = unique.slice(0, 4);
      groups.push(grp);
      const ids = new Set(grp.map((g) => g.id));
      for (let k = remaining.length - 1; k >= 0; k--) {
        if (ids.has(remaining[k].id)) remaining.splice(k, 1);
      }
    }
  }

  // Place groups with 1-slot gaps onto the 2 rows
  const slots: Array<RemiTile | null> = Array(TOTAL_SLOTS).fill(null);
  let row = 0;
  let col = 0;

  const placeList = (list: RemiTile[], addGap: boolean) => {
    if (col > 0 && col + list.length > SLOTS_PER_ROW && row === 0) {
      row = 1;
      col = 0;
    }
    for (const tile of list) {
      if (row * SLOTS_PER_ROW + col >= TOTAL_SLOTS) {
        // Fallback: first empty slot anywhere
        const emptyIdx = slots.findIndex((s) => s === null);
        if (emptyIdx >= 0) slots[emptyIdx] = tile;
      } else {
        slots[row * SLOTS_PER_ROW + col] = tile;
        col++;
        if (col >= SLOTS_PER_ROW && row === 0) {
          row = 1;
          col = 0;
        }
      }
    }
    if (addGap && col > 0 && col < SLOTS_PER_ROW) {
      col++;
    }
  };

  for (const g of groups) placeList(g, true);
  remaining.sort((a, b) => (a.isJoker ? -1 : b.isJoker ? 1 : a.num - b.num));
  if (remaining.length > 0) {
    if (row === 0 && col > 0 && col + remaining.length > SLOTS_PER_ROW) {
      row = 1;
      col = 0;
    }
    placeList(remaining, false);
  }
  return slots;
}

function scoreAiTileUsefulness(tile: RemiTile, hand: RemiTile[]): number {
  if (tile.isJoker) return 100;
  let score = 0;
  for (const o of hand) {
    if (o.id === tile.id) continue;
    if (o.isJoker) continue;
    if (o.num === tile.num && o.color !== tile.color) score += 12;
    if (o.color === tile.color) {
      const diff = Math.abs(o.num - tile.num);
      if (diff === 1) score += 13;
      else if (diff === 2) score += 5;
      else if ((tile.num === 1 && o.num === 13) || (tile.num === 13 && o.num === 1)) score += 11;
    }
  }
  return score - tilePenaltyPoints(tile) * 0.45;
}

function pickAiDiscard(hand: RemiTile[]): RemiTile {
  let worst = hand[0];
  let worstScore = Infinity;
  for (const t of hand) {
    const s = scoreAiTileUsefulness(t, hand);
    if (s < worstScore) {
      worstScore = s;
      worst = t;
    }
  }
  return worst;
}

function layoutInitialRack(tiles: RemiTile[]): Array<RemiTile | null> {
  const slots: Array<RemiTile | null> = Array(TOTAL_SLOTS).fill(null);
  const sorted = [...tiles].sort((a, b) =>
    a.isJoker ? -1 : b.isJoker ? 1 : a.num - b.num || a.color.localeCompare(b.color)
  );
  // Put 8 tiles on Row 1, remaining 7 on Row 2 for balanced 2-row start
  sorted.slice(0, 8).forEach((t, i) => {
    slots[i] = t;
  });
  sorted.slice(8).forEach((t, i) => {
    slots[SLOTS_PER_ROW + i] = t;
  });
  return slots;
}

function placeInSmartEmptySlot(
  slots: Array<RemiTile | null>,
  tile: RemiTile
): { nextSlots: Array<RemiTile | null>; placedIdx: number } {
  const next = [...slots];
  const { validSlotIndices } = analyzeRackRows(slots);

  for (let i = TOTAL_SLOTS - 1; i >= 0; i--) {
    if (next[i] !== null) continue;
    const col = i % SLOTS_PER_ROW;
    const leftTouchesValid = col > 0 && validSlotIndices.has(i - 1);
    const rightTouchesValid = col < SLOTS_PER_ROW - 1 && validSlotIndices.has(i + 1);
    if (!leftTouchesValid && !rightTouchesValid) {
      next[i] = tile;
      return { nextSlots: next, placedIdx: i };
    }
  }

  const idx = next.findIndex((s) => s === null);
  if (idx >= 0) next[idx] = tile;
  return { nextSlots: next, placedIdx: idx };
}

const TileCard: React.FC<{
  tile?: RemiTile;
  hidden?: boolean;
  small?: boolean;
  selectable?: boolean;
  selected?: boolean;
  draggable?: boolean;
  onClick?: () => void;
  onDragStart?: (e: React.DragEvent) => void;
}> = ({ tile, hidden, small, selectable, selected, draggable, onClick, onDragStart }) => {
  if (hidden || !tile) {
    return <div className={`remi-tile back ${small ? 'sm' : ''}`}>◆</div>;
  }

  const cls = [
    'remi-tile',
    tile.isJoker ? 'joker' : '',
    small ? 'sm' : '',
    selectable ? 'selectable' : '',
    selected ? 'selected' : '',
  ]
    .filter(Boolean)
    .join(' ');

  const content = tile.isJoker ? (
    <>
      <span style={{ color: '#B45309', fontSize: small ? '1rem' : '1.35rem', lineHeight: 1 }}>★</span>
      <span style={{ fontSize: small ? '0.46rem' : '0.54rem', fontWeight: 800, color: '#92400E', letterSpacing: '0.04em' }}>
        JOKER
      </span>
    </>
  ) : (
    <>
      <span style={{ color: COLOR_HEX[tile.color as TileColor], lineHeight: 1 }}>{tile.num}</span>
      <span
        style={{
          width: small ? 6 : 8,
          height: small ? 6 : 8,
          borderRadius: '50%',
          background: COLOR_DOT[tile.color as TileColor],
        }}
      />
    </>
  );

  if (!selectable && !onClick) {
    return (
      <div
        className={cls}
        aria-label={tile.isJoker ? 'Joker' : `${tile.num} ${COLOR_NAME[tile.color as TileColor]}`}
      >
        {content}
      </div>
    );
  }

  return (
    <button
      type="button"
      className={cls}
      draggable={draggable}
      onDragStart={onDragStart}
      onClick={onClick}
      aria-pressed={selected}
      aria-label={tile.isJoker ? 'Joker' : `${tile.num} ${COLOR_NAME[tile.color as TileColor]}`}
    >
      {content}
    </button>
  );
};

interface RemiPvpState extends Record<string, unknown> {
  hands: [RemiTile[], RemiTile[]];
  stock: RemiTile[];
  discardPile: RemiTile[];
  turnSeat: 0 | 1;
  turnPhase: 'draw' | 'discard';
  statusMsg: string;
}

const RummyGame: React.FC<GameComponentProps> = ({ onFinish, pvp }) => {
  const { state, ready, remoteFinish, commitState } = usePvpState<RemiPvpState>(pvp, () => {
    const pool = createRemi106Set();
    return {
      hands: [pool.slice(0, 15), pool.slice(15, 29)],
      stock: pool.slice(29),
      discardPile: [],
      turnSeat: 0,
      turnPhase: 'discard',
      statusMsg: 'Seat 1 starts with 15 tiles — discard 1 tile to begin!',
    };
  });

  const [slots, setSlots] = useState<Array<RemiTile | null>>(() => Array(TOTAL_SLOTS).fill(null));
  const [selectedSlot, setSelectedSlot] = useState<number | null>(null);
  const [dragFromSlot, setDragFromSlot] = useState<number | null>(null);
  const [dragOverSlot, setDragOverSlot] = useState<number | null>(null);
  const [dragOverDiscard, setDragOverDiscard] = useState(false);
  const initializedRackRef = useRef(false);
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

  // Initialize local 2-row rack once synced from Supabase
  useEffect(() => {
    if (!state || initializedRackRef.current) return;
    initializedRackRef.current = true;
    setSlots(layoutInitialRack(state.hands[mySeat]));
  }, [state, mySeat]);

  const playerTiles = useMemo(
    () => slots.filter((t): t is RemiTile => t !== null),
    [slots]
  );

  const rackAnalysis = useMemo(() => analyzeRackRows(slots), [slots]);

  const isMyTurn = ready && state?.turnSeat === mySeat && !finishedRef.current;
  const myPhase: 'draw' | 'discard' | 'wait' = !isMyTurn || !state ? 'wait' : state.turnPhase;

  const closingCandidate = useMemo(
    () => (myPhase === 'discard' && playerTiles.length === 15 ? findClosingHand(playerTiles) : null),
    [myPhase, playerTiles]
  );

  // Optional Pit Bot turn (Seat 1)
  useEffect(() => {
    if (!pvp.isBot || !ready || !state || state.turnSeat !== 1 || finishedRef.current) return;
    const t = window.setTimeout(() => {
      if (finishedRef.current) return;
      let hand = [...state.hands[1]];
      let stk = [...state.stock];
      let dsc = [...state.discardPile];

      let tookDiscard = false;
      if (dsc.length > 0) {
        const top = dsc[dsc.length - 1];
        if (findClosingHand([...hand, top]) !== null || top.isJoker || scoreAiTileUsefulness(top, hand) > 10) {
          hand.push(top);
          dsc = dsc.slice(0, -1);
          tookDiscard = true;
        }
      }
      if (!tookDiscard) {
        if (stk.length === 0) {
          const p0Pts = state.hands[0].reduce((s, x) => s + tilePenaltyPoints(x), 0);
          const p1Pts = hand.reduce((s, x) => s + tilePenaltyPoints(x), 0);
          const winnerSeat: 0 | 1 | 'draw' = p0Pts < p1Pts ? 0 : p1Pts < p0Pts ? 1 : 'draw';
          void commitState(state, { winnerSeat, reason: `Stock exhausted (${p0Pts} vs ${p1Pts} pts).` });
          return;
        }
        hand.push(stk[stk.length - 1]);
        stk = stk.slice(0, -1);
      }

      const botClose = findClosingHand(hand);
      if (botClose) {
        const finalHand = hand.filter((x) => x.id !== botClose.discardTile.id);
        void commitState(
          {
            ...state,
            hands: [state.hands[0], finalHand],
            stock: stk,
            discardPile: [...dsc, botClose.discardTile],
            statusMsg: 'Pit Bot closed its board!',
          },
          { winnerSeat: 1, reason: 'Pit Bot closed its board with valid sets and runs!' }
        );
        return;
      }

      const thrown = pickAiDiscard(hand);
      hand = hand.filter((x) => x.id !== thrown.id);
      dsc = [...dsc, thrown];
      sound.move();
      void commitState({
        ...state,
        hands: [state.hands[0], hand],
        stock: stk,
        discardPile: dsc,
        turnSeat: 0,
        turnPhase: 'draw',
        statusMsg: `Pit Bot ${tookDiscard ? 'took the discard' : 'drew from Stock'} and discarded ${
          thrown.isJoker ? '★ JOKER' : `${thrown.num} ${COLOR_NAME[thrown.color as TileColor]}`
        }. Your turn!`,
      });
    }, 650);
    return () => window.clearTimeout(t);
  }, [pvp.isBot, ready, state]);

  if (!ready || !state) {
    return (
      <div className="game-surface" style={{ textAlign: 'center', padding: 48, color: 'var(--ink-2)' }}>
        Syncing live 1v1 Tile Rummy table with {pvp.opponentName}...
      </div>
    );
  }

  const oppHandCount = state.hands[oppSeat].length;

  const evaluateStockEmpty = (pTiles: RemiTile[], oTiles: RemiTile[]) => {
    const pPts = pTiles.reduce((s, t) => s + tilePenaltyPoints(t), 0);
    const oPts = oTiles.reduce((s, t) => s + tilePenaltyPoints(t), 0);
    const winnerSeat: 0 | 1 | 'draw' = pPts < oPts ? mySeat : pPts > oPts ? oppSeat : 'draw';
    const reason =
      winnerSeat === 'draw'
        ? `Stock exhausted — exact tie (${pPts} pts)!`
        : `Stock exhausted — ${winnerSeat === mySeat ? pvp.myName : pvp.opponentName} won with fewer penalty points (${Math.min(pPts, oPts)} vs ${Math.max(pPts, oPts)}).`;
    void commitState({ ...state, statusMsg: reason }, { winnerSeat, reason });
    finishOnce(winnerSeat === 'draw' ? 'draw' : winnerSeat === mySeat ? 'win' : 'loss', reason);
  };

  const moveOrSwapSlots = (fromIdx: number, toIdx: number) => {
    if (fromIdx === toIdx) return;
    sound.move();
    setSlots((prev) => {
      const next = [...prev];
      const temp = next[toIdx];
      next[toIdx] = next[fromIdx];
      next[fromIdx] = temp;
      return next;
    });
    setSelectedSlot(null);
  };

  const handleSlotClick = (idx: number) => {
    const tile = slots[idx];
    if (selectedSlot === null) {
      if (tile) {
        sound.click();
        setSelectedSlot(idx);
      }
      return;
    }
    if (selectedSlot === idx) {
      setSelectedSlot(null);
      return;
    }
    moveOrSwapSlots(selectedSlot, idx);
  };

  const handleDrawStock = () => {
    if (myPhase !== 'draw' || finishedRef.current) return;
    if (state.stock.length === 0) {
      evaluateStockEmpty(playerTiles, state.hands[oppSeat]);
      return;
    }
    sound.card();
    const drawn = state.stock[state.stock.length - 1];
    const { nextSlots, placedIdx } = placeInSmartEmptySlot(slots, drawn);
    const nextHand = [...state.hands[mySeat], drawn];
    const nextHands: [RemiTile[], RemiTile[]] =
      mySeat === 0 ? [nextHand, state.hands[1]] : [state.hands[0], nextHand];

    setSlots(nextSlots);
    setSelectedSlot(placedIdx >= 0 ? placedIdx : null);

    void commitState({
      ...state,
      hands: nextHands,
      stock: state.stock.slice(0, -1),
      turnPhase: 'discard',
      statusMsg: `${pvp.myName} drew from Stock.`,
    });
  };

  const handleDrawDiscard = () => {
    if (myPhase !== 'draw' || state.discardPile.length === 0 || finishedRef.current) return;
    sound.card();
    const top = state.discardPile[state.discardPile.length - 1];
    const { nextSlots, placedIdx } = placeInSmartEmptySlot(slots, top);
    const nextHand = [...state.hands[mySeat], top];
    const nextHands: [RemiTile[], RemiTile[]] =
      mySeat === 0 ? [nextHand, state.hands[1]] : [state.hands[0], nextHand];

    setSlots(nextSlots);
    setSelectedSlot(placedIdx >= 0 ? placedIdx : null);

    void commitState({
      ...state,
      hands: nextHands,
      discardPile: state.discardPile.slice(0, -1),
      turnPhase: 'discard',
      statusMsg: `${pvp.myName} took the last discarded tile.`,
    });
  };

  const handleCloseOnBoard = () => {
    if (myPhase !== 'discard' || !closingCandidate || finishedRef.current) return;
    sound.win();

    const nextSlots: Array<RemiTile | null> = Array(TOTAL_SLOTS).fill(null);
    let r = 0;
    let c = 0;
    for (const grp of closingCandidate.groups) {
      if (c > 0 && c + grp.length > SLOTS_PER_ROW && r === 0) {
        r = 1;
        c = 0;
      }
      for (const tile of grp) {
        nextSlots[r * SLOTS_PER_ROW + c] = tile;
        c++;
        if (c >= SLOTS_PER_ROW && r === 0) {
          r = 1;
          c = 0;
        }
      }
      if (c > 0 && c < SLOTS_PER_ROW) c++;
    }
    setSlots(nextSlots);
    setSelectedSlot(null);

    const reason = `${pvp.myName} closed the board with ${closingCandidate.groups.length} valid formations!`;
    void commitState(
      {
        ...state,
        discardPile: [...state.discardPile, closingCandidate.discardTile],
        statusMsg: reason,
      },
      { winnerSeat: mySeat, reason }
    );
    finishOnce('win', 'Board Closed! Clean Rummy victory!', reason);
  };

  const discardFromSlot = (slotIdx: number) => {
    if (myPhase !== 'discard' || finishedRef.current) return;
    const tile = slots[slotIdx];
    if (!tile) return;

    sound.move();
    const nextSlots = [...slots];
    nextSlots[slotIdx] = null;
    const nextDiscard = [...state.discardPile, tile];
    const remaining14 = nextSlots.filter((t): t is RemiTile => t !== null);
    const nextHands: [RemiTile[], RemiTile[]] =
      mySeat === 0 ? [remaining14, state.hands[1]] : [state.hands[0], remaining14];

    setSlots(nextSlots);
    setSelectedSlot(null);
    setDragFromSlot(null);
    setDragOverDiscard(false);

    const postAnalysis = analyzeRackRows(nextSlots);
    if (remaining14.length === 14 && (postAnalysis.allTilesValid || partitionTiles(remaining14) !== null)) {
      const reason = `${pvp.myName} closed the board! All 14 tiles form valid sets and runs.`;
      void commitState(
        { ...state, hands: nextHands, discardPile: nextDiscard, statusMsg: reason },
        { winnerSeat: mySeat, reason }
      );
      finishOnce('win', 'Board Closed! All 14 tiles form valid sets and runs!');
      return;
    }

    if (state.stock.length === 0) {
      evaluateStockEmpty(remaining14, state.hands[oppSeat]);
      return;
    }

    void commitState({
      ...state,
      hands: nextHands,
      discardPile: nextDiscard,
      turnSeat: oppSeat,
      turnPhase: 'draw',
      statusMsg: `${pvp.myName} discarded ${tile.isJoker ? '★ JOKER' : `${tile.num} ${COLOR_NAME[tile.color as TileColor]}`}. ${pvp.opponentName}'s turn!`,
    });
  };

  const handleDiscardSelected = () => {
    if (selectedSlot === null) return;
    discardFromSlot(selectedSlot);
  };

  const sortByNum = () => {
    sound.click();
    const sorted = [...playerTiles].sort((a, b) =>
      a.isJoker ? -1 : b.isJoker ? 1 : a.num - b.num || a.color.localeCompare(b.color)
    );
    const next: Array<RemiTile | null> = Array(TOTAL_SLOTS).fill(null);
    const split = Math.ceil(sorted.length / 2);
    sorted.slice(0, split).forEach((t, i) => (next[i] = t));
    sorted.slice(split).forEach((t, i) => (next[SLOTS_PER_ROW + i] = t));
    setSlots(next);
    setSelectedSlot(null);
  };

  const sortByColor = () => {
    sound.click();
    const sorted = [...playerTiles].sort((a, b) =>
      a.isJoker ? -1 : b.isJoker ? 1 : a.color.localeCompare(b.color) || a.num - b.num
    );
    const next: Array<RemiTile | null> = Array(TOTAL_SLOTS).fill(null);
    const split = Math.ceil(sorted.length / 2);
    sorted.slice(0, split).forEach((t, i) => (next[i] = t));
    sorted.slice(split).forEach((t, i) => (next[SLOTS_PER_ROW + i] = t));
    setSlots(next);
    setSelectedSlot(null);
  };

  const autoGroup = () => {
    sound.move();
    setSlots(buildAutoGroupedSlots(playerTiles));
    setSelectedSlot(null);
  };

  const topDiscard = state.discardPile[state.discardPile.length - 1];

  const renderRow = (rowIndex: 0 | 1) => {
    const start = rowIndex * SLOTS_PER_ROW;
    return (
      <div className="remi-rack-row" aria-label={`Rack Row ${rowIndex + 1}`}>
        {Array.from({ length: SLOTS_PER_ROW }).map((_, col) => {
          const idx = start + col;
          const tile = slots[idx];
          const isValid = rackAnalysis.validSlotIndices.has(idx);
          const isDragOver = dragOverSlot === idx;
          return (
            <div
              key={idx}
              className={[
                'remi-slot',
                !tile ? 'empty' : '',
                isValid ? 'valid-group' : '',
                isDragOver ? 'drag-over' : '',
              ]
                .filter(Boolean)
                .join(' ')}
              onClick={() => !tile && handleSlotClick(idx)}
              onDragOver={(e) => {
                e.preventDefault();
                setDragOverSlot(idx);
              }}
              onDragLeave={() => setDragOverSlot((cur) => (cur === idx ? null : cur))}
              onDrop={(e) => {
                e.preventDefault();
                setDragOverSlot(null);
                if (dragFromSlot !== null) {
                  moveOrSwapSlots(dragFromSlot, idx);
                  setDragFromSlot(null);
                }
              }}
            >
              {tile && (
                <TileCard
                  tile={tile}
                  selectable
                  selected={selectedSlot === idx}
                  draggable
                  onClick={() => handleSlotClick(idx)}
                  onDragStart={() => {
                    setDragFromSlot(idx);
                    setSelectedSlot(idx);
                  }}
                />
              )}
            </div>
          );
        })}
      </div>
    );
  };

  return (
    <div className="game-surface">
      <div className="game-status-bar">
        <div className="status-pill">
          <span className={`status-dot ${myPhase === 'wait' ? 'turn-ai' : 'turn-player'}`} />
          <span>{state.statusMsg}</span>
        </div>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          <span className="elo-pill mono">{pvp.opponentName} · {oppHandCount} tiles</span>
          <span className="elo-pill mono">Stock · {state.stock.length}/106</span>
          <span
            className="elo-pill mono"
            style={{ color: rackAnalysis.groupedTileCount >= 14 ? 'var(--success)' : undefined }}
          >
            Grouped · {rackAnalysis.groupedTileCount}/14
          </span>
        </div>
      </div>

      <div style={{ display: 'flex', justifyContent: 'center', gap: 4, marginBottom: 16, flexWrap: 'wrap' }}>
        {Array.from({ length: oppHandCount }).map((_, i) => (
          <TileCard key={i} hidden small />
        ))}
      </div>

      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 24,
          flexWrap: 'wrap',
          padding: '20px 24px',
          borderRadius: 14,
          background: '#151B18',
          border: '1px solid #25312A',
          marginBottom: 20,
        }}
      >
        <div style={{ display: 'flex', gap: 20, alignItems: 'center', flexWrap: 'wrap' }}>
          <div style={{ textAlign: 'center' }}>
            <div style={{ fontSize: '0.75rem', color: 'var(--ink-3)', marginBottom: 8, fontWeight: 600 }}>
              Stock ({state.stock.length})
            </div>
            <button
              type="button"
              onClick={handleDrawStock}
              disabled={myPhase !== 'draw'}
              style={{
                padding: 0,
                borderRadius: 9,
                boxShadow: myPhase === 'draw' ? '0 0 0 2px #F4F4F6' : undefined,
              }}
            >
              <TileCard hidden />
            </button>
          </div>

          <div
            onDragOver={(e) => {
              if (myPhase === 'discard' && dragFromSlot !== null) {
                e.preventDefault();
                setDragOverDiscard(true);
              }
            }}
            onDragLeave={() => setDragOverDiscard(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragOverDiscard(false);
              if (myPhase === 'discard' && dragFromSlot !== null) {
                discardFromSlot(dragFromSlot);
              }
            }}
            style={{
              padding: '8px 12px',
              borderRadius: 12,
              background: dragOverDiscard ? 'rgba(198, 241, 53, 0.12)' : 'transparent',
              border: dragOverDiscard ? '1.5px dashed var(--accent)' : '1.5px dashed transparent',
              transition: 'background 0.14s ease, border-color 0.14s ease',
            }}
          >
            <div style={{ fontSize: '0.75rem', color: dragOverDiscard ? 'var(--accent)' : 'var(--ink-3)', marginBottom: 8, fontWeight: 600 }}>
              {dragOverDiscard
                ? 'Release to Discard tile'
                : myPhase === 'discard'
                ? 'Last Discarded · Drag a tile here to discard'
                : `Last Discarded ${topDiscard ? '· Click tile or Take Discard' : ''}`}
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <button
                type="button"
                onClick={handleDrawDiscard}
                disabled={myPhase !== 'draw' || !topDiscard}
                style={{
                  padding: 0,
                  borderRadius: 9,
                  boxShadow: myPhase === 'draw' && topDiscard ? '0 0 0 2px #34D399' : undefined,
                }}
              >
                {topDiscard ? (
                  <TileCard tile={topDiscard} />
                ) : (
                  <div
                    className="remi-tile"
                    style={{
                      background: 'rgba(255,255,255,0.03)',
                      border: '1.5px dashed #35453C',
                      boxShadow: 'none',
                      color: 'var(--ink-3)',
                      fontSize: '0.72rem',
                      fontWeight: 500,
                    }}
                  >
                    Empty
                  </div>
                )}
              </button>

              <button
                type="button"
                className="btn btn-primary btn-sm"
                disabled={myPhase !== 'draw' || !topDiscard}
                onClick={handleDrawDiscard}
              >
                Take Discard
              </button>

              {state.discardPile.length > 1 && (
                <div style={{ display: 'flex', gap: 4, opacity: 0.6 }}>
                  {state.discardPile.slice(-4, -1).map((t) => (
                    <TileCard key={t.id} tile={t} small />
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>

        <div style={{ maxWidth: 320, fontSize: '0.82rem', color: 'var(--ink-2)', lineHeight: 1.5 }}>
          <strong style={{ color: 'var(--ink)' }}>Live 1v1 Tile Rummy (106 tiles · 2 Jokers)</strong>
          <br />
          Arrange your rack anytime. On your turn, draw from Stock or Take Discard, then discard 1 tile or hit <strong>Close Board</strong>!
        </div>
      </div>

      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: 10,
          marginBottom: 14,
        }}
      >
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button
            type="button"
            className={`btn ${closingCandidate ? 'btn-success' : 'btn-secondary'}`}
            disabled={!closingCandidate}
            onClick={handleCloseOnBoard}
          >
            {closingCandidate
              ? '★ Close Board!'
              : `Close Board (${Math.min(14, rackAnalysis.groupedTileCount)}/14)`}
          </button>
          <button
            type="button"
            className="btn btn-primary"
            disabled={myPhase !== 'discard' || selectedSlot === null}
            onClick={handleDiscardSelected}
          >
            Discard Selected
          </button>
        </div>

        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button type="button" className="btn btn-secondary btn-sm" onClick={autoGroup}>
            Auto-Group
          </button>
          <button type="button" className="btn btn-secondary btn-sm" onClick={sortByNum}>
            Sort 1–13
          </button>
          <button type="button" className="btn btn-secondary btn-sm" onClick={sortByColor}>
            Sort Colors
          </button>
        </div>
      </div>

      <div className="remi-stand">
        {renderRow(0)}
        {renderRow(1)}
      </div>
    </div>
  );
};

export const rummyModule = defineGameModule({
  id: 'rummy',
  title: 'Tile Rummy',
  subtitle: '106 Tiles · Live 1v1 · 2-Row Rack',
  category: 'Board',
  icon: '🀄',
  accent: '#10B981',
  estimatedTime: '3–6 min',
  description: 'Real-time 1v1 106-tile Rummy with 2 Jokers, 15 starting tiles, 2-row rack, and board close.',
  Component: RummyGame,
});
