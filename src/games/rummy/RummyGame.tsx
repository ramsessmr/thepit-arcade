import React, { useMemo, useRef, useState } from 'react';
import { shuffleCards } from '../../core/cards';
import { defineGameModule, type GameComponentProps } from '../../core/types';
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

const RummyGame: React.FC<GameComponentProps> = ({ onFinish }) => {
  const initialDeal = useMemo(() => {
    const pool = createRemi106Set();
    // Classic Romanian Remi: starting player gets 15 tiles, second player gets 14 tiles
    const playerTiles = pool.slice(0, 15);
    const aiTiles = pool.slice(15, 29);
    const stock = pool.slice(29); // 77 tiles remaining in teanc
    return {
      playerSlots: layoutInitialRack(playerTiles),
      aiHand: aiTiles,
      stock,
    };
  }, []);

  const [slots, setSlots] = useState<Array<RemiTile | null>>(initialDeal.playerSlots);
  const [aiHand, setAiHand] = useState<RemiTile[]>(initialDeal.aiHand);
  const [stock, setStock] = useState<RemiTile[]>(initialDeal.stock);
  const [discardPile, setDiscardPile] = useState<RemiTile[]>([]);
  const [selectedSlot, setSelectedSlot] = useState<number | null>(null);
  const [dragFromSlot, setDragFromSlot] = useState<number | null>(null);
  const [dragOverSlot, setDragOverSlot] = useState<number | null>(null);
  const [dragOverDiscard, setDragOverDiscard] = useState(false);
  // Turn 1 starts in 'discard' phase because starting player has 15 tiles!
  const [phase, setPhase] = useState<'draw' | 'discard' | 'ai'>('discard');
  const [statusMsg, setStatusMsg] = useState(
    'You start with 15 tiles! Arrange your 2-row rack and discard 1 unwanted tile to begin.'
  );
  const finishedRef = useRef(false);

  const playerTiles = useMemo(
    () => slots.filter((t): t is RemiTile => t !== null),
    [slots]
  );

  const rackAnalysis = useMemo(() => analyzeRackRows(slots), [slots]);

  const closingCandidate = useMemo(
    () => (phase === 'discard' && playerTiles.length === 15 ? findClosingHand(playerTiles) : null),
    [phase, playerTiles]
  );

  const finishOnce = (outcome: 'win' | 'loss' | 'draw', reason: string, details?: string) => {
    if (finishedRef.current) return;
    finishedRef.current = true;
    onFinish({ outcome, reason, details });
  };

  const evaluateStockEmpty = (pTiles: RemiTile[], aHand: RemiTile[]) => {
    const pPts = pTiles.reduce((s, t) => s + tilePenaltyPoints(t), 0);
    const aPts = aHand.reduce((s, t) => s + tilePenaltyPoints(t), 0);
    if (pPts < aPts) {
      finishOnce('win', 'Stock exhausted — you have fewer penalty points!', `You: ${pPts} pts · AI: ${aPts} pts`);
    } else if (pPts > aPts) {
      finishOnce('loss', 'Stock exhausted — AI has fewer penalty points.', `You: ${pPts} pts · AI: ${aPts} pts`);
    } else {
      finishOnce('draw', 'Stock exhausted — exact tie!', `Both: ${pPts} pts`);
    }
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

    // Move or swap on the 2-row stand (works during any phase so you can organize freely!)
    moveOrSwapSlots(selectedSlot, idx);
  };

  const handleDrawStock = () => {
    if (phase !== 'draw' || finishedRef.current) return;
    if (stock.length === 0) {
      evaluateStockEmpty(playerTiles, aiHand);
      return;
    }
    sound.card();
    const drawn = stock[stock.length - 1];
    const { nextSlots, placedIdx } = placeInSmartEmptySlot(slots, drawn);
    setStock((prev) => prev.slice(0, -1));
    setSlots(nextSlots);
    setPhase('discard');
    setSelectedSlot(placedIdx >= 0 ? placedIdx : null);
    setStatusMsg(
      `Drew ${drawn.isJoker ? '★ JOKER' : `${drawn.num} ${COLOR_NAME[drawn.color as TileColor]}`} (auto-selected). Click Discard or drag any tile to Last Discarded.`
    );
  };

  const handleDrawDiscard = () => {
    if (phase !== 'draw' || discardPile.length === 0 || finishedRef.current) return;
    sound.card();
    const top = discardPile[discardPile.length - 1];
    const { nextSlots, placedIdx } = placeInSmartEmptySlot(slots, top);
    setDiscardPile((prev) => prev.slice(0, -1));
    setSlots(nextSlots);
    setPhase('discard');
    setSelectedSlot(placedIdx >= 0 ? placedIdx : null);
    setStatusMsg(
      `Picked up ${top.isJoker ? '★ JOKER' : `${top.num} ${COLOR_NAME[top.color as TileColor]}`} (auto-selected). Discard 1 tile to end turn.`
    );
  };

  const runAiTurn = (
    curAiHand: RemiTile[],
    curStock: RemiTile[],
    curDiscard: RemiTile[],
    curPlayerTiles: RemiTile[]
  ) => {
    window.setTimeout(() => {
      if (finishedRef.current) return;

      let hand = [...curAiHand];
      let stk = [...curStock];
      let dsc = [...curDiscard];

      // Decide whether AI takes the player's last discarded tile
      let tookDiscard = false;
      if (dsc.length > 0) {
        const top = dsc[dsc.length - 1];
        const withTop = [...hand, top];
        const closesNow = findClosingHand(withTop) !== null;
        const useful = scoreAiTileUsefulness(top, hand) > 10;
        if (closesNow || top.isJoker || useful) {
          hand.push(top);
          dsc = dsc.slice(0, -1);
          tookDiscard = true;
        }
      }

      if (!tookDiscard) {
        if (stk.length === 0) {
          evaluateStockEmpty(curPlayerTiles, hand);
          return;
        }
        hand.push(stk[stk.length - 1]);
        stk = stk.slice(0, -1);
      }

      // Check if AI can close on board ("Închis pe tablă")
      const aiClose = findClosingHand(hand);
      if (aiClose) {
        sound.lose();
        setAiHand(hand.filter((t) => t.id !== aiClose.discardTile.id));
        setStock(stk);
        setDiscardPile([...dsc, aiClose.discardTile]);
        finishOnce(
          'loss',
          'AI closed its board!',
          'All 14 opponent tiles formed valid sets and runs.'
        );
        return;
      }

      // AI discards its weakest tile
      const thrown = pickAiDiscard(hand);
      hand = hand.filter((t) => t.id !== thrown.id);
      dsc = [...dsc, thrown];
      sound.move();

      setAiHand(hand);
      setStock(stk);
      setDiscardPile(dsc);

      if (stk.length === 0) {
        evaluateStockEmpty(curPlayerTiles, hand);
        return;
      }

      setPhase('draw');
      setStatusMsg(
        `AI ${tookDiscard ? 'took the discard' : 'drew from Stock'} and discarded ${
          thrown.isJoker ? '★ JOKER' : `${thrown.num} ${COLOR_NAME[thrown.color as TileColor]}`
        }. Your turn!`
      );
    }, 700);
  };

  const handleCloseOnBoard = () => {
    if (phase !== 'discard' || !closingCandidate || finishedRef.current) return;
    sound.win();

    // Neatly lay out the winning 14 tiles on the 2-row board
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
    setDiscardPile((prev) => [...prev, closingCandidate.discardTile]);
    setSelectedSlot(null);

    finishOnce(
      'win',
      'Board Closed! Clean Rummy victory!',
      `Closed with ${closingCandidate.groups.length} valid formations (14 tiles + closing discard).`
    );
  };

  const discardFromSlot = (slotIdx: number) => {
    if (phase !== 'discard' || finishedRef.current) return;
    const tile = slots[slotIdx];
    if (!tile) return;

    sound.move();
    const nextSlots = [...slots];
    nextSlots[slotIdx] = null;
    const nextDiscard = [...discardPile, tile];
    const remaining14 = nextSlots.filter((t): t is RemiTile => t !== null);

    setSlots(nextSlots);
    setDiscardPile(nextDiscard);
    setSelectedSlot(null);
    setDragFromSlot(null);
    setDragOverDiscard(false);

    const postAnalysis = analyzeRackRows(nextSlots);
    if (remaining14.length === 14 && (postAnalysis.allTilesValid || partitionTiles(remaining14) !== null)) {
      finishOnce(
        'win',
        'Board Closed! All 14 tiles form valid sets and runs!',
        `Closing tile: ${tile.isJoker ? '★ JOKER' : `${tile.num} ${COLOR_NAME[tile.color as TileColor]}`}`
      );
      return;
    }

    setPhase('ai');
    setStatusMsg('AI is arranging its rack...');
    runAiTurn(aiHand, stock, nextDiscard, remaining14);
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

  const topDiscard = discardPile[discardPile.length - 1];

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
          <span className={`status-dot ${phase === 'ai' ? 'turn-ai' : 'turn-player'}`} />
          <span>{statusMsg}</span>
        </div>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          <span className="elo-pill mono">AI · {aiHand.length} tiles</span>
          <span className="elo-pill mono">Stock · {stock.length}/106</span>
          <span
            className="elo-pill mono"
            style={{ color: rackAnalysis.groupedTileCount >= 14 ? 'var(--success)' : undefined }}
          >
            Grouped · {rackAnalysis.groupedTileCount}/14
          </span>
        </div>
      </div>

      {/* Opponent Rack (Hidden 14 tiles) */}
      <div style={{ display: 'flex', justifyContent: 'center', gap: 4, marginBottom: 16, flexWrap: 'wrap' }}>
        {aiHand.map((t) => (
          <TileCard key={t.id} hidden small />
        ))}
      </div>

      {/* Clean Classic Center Table (No Table Melding — Only Teanc, Rupe & Șirul de Decart) */}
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
          {/* Stock */}
          <div style={{ textAlign: 'center' }}>
            <div style={{ fontSize: '0.75rem', color: 'var(--ink-3)', marginBottom: 8, fontWeight: 600 }}>
              Stock ({stock.length})
            </div>
            <button
              type="button"
              onClick={handleDrawStock}
              disabled={phase !== 'draw'}
              style={{
                padding: 0,
                borderRadius: 9,
                boxShadow: phase === 'draw' ? '0 0 0 2px #F4F4F6' : undefined,
              }}
            >
              <TileCard hidden />
            </button>
          </div>

          {/* Discard + Take Discard + Drag-to-Discard Dropzone */}
          <div
            onDragOver={(e) => {
              if (phase === 'discard' && dragFromSlot !== null) {
                e.preventDefault();
                setDragOverDiscard(true);
              }
            }}
            onDragLeave={() => setDragOverDiscard(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragOverDiscard(false);
              if (phase === 'discard' && dragFromSlot !== null) {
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
                : phase === 'discard'
                ? 'Last Discarded · Drag a tile here to discard'
                : `Last Discarded ${topDiscard ? '· Click tile or Take Discard' : ''}`}
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <button
                type="button"
                onClick={handleDrawDiscard}
                disabled={phase !== 'draw' || !topDiscard}
                style={{
                  padding: 0,
                  borderRadius: 9,
                  boxShadow: phase === 'draw' && topDiscard ? '0 0 0 2px #34D399' : undefined,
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
                disabled={phase !== 'draw' || !topDiscard}
                onClick={handleDrawDiscard}
                title="Take the last tile discarded by your opponent"
              >
                Take Discard
              </button>

              {discardPile.length > 1 && (
                <div style={{ display: 'flex', gap: 4, opacity: 0.6 }}>
                  {discardPile.slice(-4, -1).map((t) => (
                    <TileCard key={t.id} tile={t} small />
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Classic Rules Hint */}
        <div style={{ maxWidth: 320, fontSize: '0.82rem', color: 'var(--ink-2)', lineHeight: 1.5 }}>
          <strong style={{ color: 'var(--ink)' }}>Tile Rummy (106 tiles · 2 Jokers)</strong>
          <br />
          Arrange tiles across both rows (drag &amp; drop or click). Valid runs &amp; sets highlight green. When 14 tiles are valid, hit <strong>Close Board</strong>!
        </div>
      </div>

      {/* Action Toolbar */}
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
            title={
              closingCandidate
                ? 'All 14 tiles form valid sets/runs — click to close the board and win!'
                : 'Unlocks when 14 of your 15 tiles form valid runs & sets (15th tile is discarded).'
            }
          >
            {closingCandidate
              ? '★ Close Board!'
              : `Close Board (${Math.min(14, rackAnalysis.groupedTileCount)}/14)`}
          </button>
          <button
            type="button"
            className="btn btn-primary"
            disabled={phase !== 'discard' || selectedSlot === null}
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

      {/* Authentic 2-Row Wooden Remi Stand */}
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
  subtitle: '106 Tiles · 2 Jokers · 2-Row Rack',
  category: 'Board',
  icon: '🀄',
  accent: '#10B981',
  estimatedTime: '3–6 min',
  description: 'Classic 106-tile Rummy with 2 Jokers, 15 starting tiles, 2-row rack, and board close.',
  Component: RummyGame,
});
