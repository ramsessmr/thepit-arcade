import type { GameModule } from './types';
import { GAMES } from '../games/registry';

export interface DailyProgressState {
  completedDates: string[]; // YYYY-MM-DD days where 2/2 daily games were completed
  byDate: Record<string, string[]>; // dateKey -> completed gameIds for that day
}

const DAILY_PREFIX = 'thepit_daily_v1_';

export function getTodayDateKey(d = new Date()): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function hashDateStr(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

/** Deterministically selects 2 distinct Daily Games for any given YYYY-MM-DD date */
export function getDailyGamesForDate(dateKey: string): [GameModule, GameModule] {
  const h = hashDateStr(`thepit-daily-${dateKey}`);
  const idx1 = h % GAMES.length;
  const idx2 = (idx1 + 1 + (Math.floor(h / GAMES.length) % (GAMES.length - 1))) % GAMES.length;
  return [GAMES[idx1], GAMES[idx2]];
}

export function loadDailyProgress(accountId: string): DailyProgressState {
  try {
    const raw = window.localStorage.getItem(`${DAILY_PREFIX}${accountId}`);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<DailyProgressState>;
      return {
        completedDates: Array.isArray(parsed.completedDates) ? parsed.completedDates : [],
        byDate: parsed.byDate && typeof parsed.byDate === 'object' ? parsed.byDate : {},
      };
    }
  } catch {
    // Ignore storage errors
  }
  return { completedDates: [], byDate: {} };
}

export function saveDailyProgress(accountId: string, state: DailyProgressState): void {
  try {
    window.localStorage.setItem(`${DAILY_PREFIX}${accountId}`, JSON.stringify(state));
  } catch {
    // Ignore storage errors
  }
}

export function markDailyGameDone(
  accountId: string,
  gameId: string,
  dateKey = getTodayDateKey()
): { state: DailyProgressState; justCompletedDay: boolean } {
  const current = loadDailyProgress(accountId);
  const doneToday = Array.from(new Set([...(current.byDate[dateKey] || []), gameId]));
  const [g1, g2] = getDailyGamesForDate(dateKey);
  const bothDone = doneToday.includes(g1.id) && doneToday.includes(g2.id);
  const alreadyCompleted = current.completedDates.includes(dateKey);
  const completedDates =
    bothDone && !alreadyCompleted
      ? [...current.completedDates, dateKey]
      : current.completedDates;

  const next: DailyProgressState = {
    completedDates,
    byDate: {
      ...current.byDate,
      [dateKey]: doneToday,
    },
  };
  saveDailyProgress(accountId, next);
  return { state: next, justCompletedDay: bothDone && !alreadyCompleted };
}
