import type { GameOutcome } from './types';

export type RankTierName = 'Bronze' | 'Silver' | 'Gold' | 'Platinum' | 'Diamond';

export interface RankTier {
  name: RankTierName;
  minElo: number;
  maxElo: number | null;
  color: string;
  bg: string;
  badge: string;
}

export const RANK_TIERS: RankTier[] = [
  { name: 'Bronze', minElo: 0, maxElo: 1049, color: '#D99B66', bg: 'rgba(217, 155, 102, 0.14)', badge: 'BRZ' },
  { name: 'Silver', minElo: 1050, maxElo: 1199, color: '#CBD5E1', bg: 'rgba(203, 213, 225, 0.14)', badge: 'SLV' },
  { name: 'Gold', minElo: 1200, maxElo: 1399, color: '#FACC15', bg: 'rgba(250, 204, 21, 0.14)', badge: 'GLD' },
  { name: 'Platinum', minElo: 1400, maxElo: 1599, color: '#38BDF8', bg: 'rgba(56, 189, 248, 0.14)', badge: 'PLT' },
  { name: 'Diamond', minElo: 1600, maxElo: null, color: '#C6F135', bg: 'rgba(198, 241, 53, 0.15)', badge: 'DMD' },
];

export type DuelMode = 'single' | 'bo3' | 'draft' | 'blind';

export interface ProfileCustomization {
  displayName: string;
  bio: string;
  avatar: string;
  customAvatarUrl?: string;
  frameId: string;
  titleId: string;
  nameColorId: string;
  bannerPatternId: string;
}

export interface FrameOption {
  id: string;
  name: string;
  border: string;
  ring?: string;
  bg: string;
  unlockHint?: string;
  isUnlocked: (p: PlayerProfile) => boolean;
}

export interface TitleOption {
  id: string;
  label: string;
  unlockHint?: string;
  isUnlocked: (p: PlayerProfile) => boolean;
}

export interface NameColorOption {
  id: string;
  name: string;
  hex: string;
}

export interface BannerPatternOption {
  id: string;
  name: string;
}

export type BoardSkinId = 'obsidian' | 'walnut' | 'high-contrast' | 'brass-felt';
export type CardDeckId = 'default' | 'geometric' | 'minimal' | 'vintage';
export type TileSetId = 'classic' | 'high-contrast' | 'serif';
export type SoundPackId = 'tactile-wood' | 'minimal-synth' | 'arcade-crisp';
export type MatchCardThemeId = 'minimal-dark' | 'receipt' | 'club-ticket';

export interface CosmeticPreferences {
  boardSkin: BoardSkinId;
  cardDeck: CardDeckId;
  tileSet: TileSetId;
  soundPack: SoundPackId;
  matchCardTheme: MatchCardThemeId;
}

export const SUPPORTER_REDEEM_CODE = 'THEPIT-SUPPORTER-699-X7Q4';

export const AVATAR_OPTIONS = ['TP', '♞', '♠', '◆', '◎', '✦', '▲', '⚡', '★', '⌘', '◉', '♛', '⬡'];

export const FRAME_OPTIONS: FrameOption[] = [
  { id: 'minimal', name: 'Hairline', border: '1.5px solid #3A3A44', bg: '#18181E', isUnlocked: () => true },
  { id: 'ink', name: 'Chalk Edge', border: '2px solid #F4F4F6', bg: '#16161B', isUnlocked: () => true },
  { id: 'lime', name: 'ThePit Lime', border: '2px solid #C6F135', ring: '0 0 0 3px rgba(198, 241, 53, 0.2)', bg: '#181E0E', isUnlocked: () => true },
  { id: 'vermilion', name: 'Vermilion', border: '2px solid #E55336', ring: '0 0 0 3px rgba(229, 83, 54, 0.2)', bg: '#241513', isUnlocked: () => true },
  { id: 'cobalt', name: 'Cobalt Precision', border: '2px solid #60A5FA', ring: '0 0 0 3px rgba(96, 165, 250, 0.2)', bg: '#121B2B', unlockHint: 'Reach Level 2', isUnlocked: (p) => p.level >= 2 },
  { id: 'slate-forge', name: 'Slate Forge', border: '2px solid #A1A1AA', ring: '0 0 0 3px rgba(161, 161, 170, 0.2)', bg: '#18181D', unlockHint: 'Reach Level 5', isUnlocked: (p) => p.level >= 5 },
  { id: 'gold', name: 'Gold Atelier', border: '2.5px solid #FACC15', ring: '0 0 0 3px rgba(250, 204, 21, 0.2)', bg: '#231E0E', unlockHint: 'Reach 1200 ELO (Gold)', isUnlocked: (p) => p.elo >= 1200 },
  { id: 'obsidian', name: 'Obsidian Crown', border: '2.5px solid #C084FC', ring: '0 0 0 3px rgba(192, 132, 252, 0.22)', bg: '#1E1429', unlockHint: 'Win 3 matches in a row', isUnlocked: (p) => p.bestWinStreak >= 3 },
  {
    id: 'supporter-brass',
    name: 'Supporter Brass',
    border: '2px solid #C5A059',
    bg: '#191713',
    unlockHint: 'Supporter Pack (€6.99)',
    isUnlocked: (p) => p.supporterUnlocked,
  },
  {
    id: 'pit-regular',
    name: 'Pit Regular',
    border: '2px solid #94A3B8',
    ring: '0 0 0 2px rgba(148, 163, 184, 0.2)',
    bg: '#16181D',
    unlockHint: 'Supporter Pack (€6.99)',
    isUnlocked: (p) => p.supporterUnlocked,
  },
  {
    id: 'dev-frame',
    name: 'DEV Terminal',
    border: '2.5px solid #C6F135',
    ring: '0 0 0 4px rgba(198, 241, 53, 0.28)',
    bg: '#0E150A',
    unlockHint: 'Redeem secret DEV code',
    isUnlocked: (p) => p.redeemedCodes.includes('PIT-DEV-9X4K-7Q2M-2026'),
  },
];

export const TITLE_OPTIONS: TitleOption[] = [
  { id: 'challenger', label: 'Pit Challenger', isUnlocked: () => true },
  { id: 'tactician', label: 'Blitz Tactician', isUnlocked: () => true },
  { id: 'card-shark', label: 'Card Shark', isUnlocked: () => true },
  { id: 'architect', label: 'Board Architect', isUnlocked: () => true },
  { id: 'sweeper', label: 'Mine Sweeper', isUnlocked: () => true },
  { id: 'streak-hunter', label: 'Streak Hunter', unlockHint: 'Reach a 2-win streak', isUnlocked: (p) => p.bestWinStreak >= 2 },
  { id: 'high-roller', label: 'High Roller', unlockHint: 'Reach Level 3', isUnlocked: (p) => p.level >= 3 },
  { id: 'veteran', label: 'Pit Veteran', unlockHint: 'Reach Level 5', isUnlocked: (p) => p.level >= 5 },
  { id: 'grandmaster', label: 'Pit Grandmaster', unlockHint: 'Reach 1400 ELO (Platinum)', isUnlocked: (p) => p.elo >= 1400 },
  {
    id: 'founder',
    label: 'Pit Founder',
    unlockHint: 'Redeem Founder code',
    isUnlocked: (p) => p.redeemedCodes.includes('THEPIT-FOUNDER-88'),
  },
  {
    id: 'dev',
    label: 'DEV',
    unlockHint: 'Redeem secret DEV code',
    isUnlocked: (p) => p.redeemedCodes.includes('PIT-DEV-9X4K-7Q2M-2026'),
  },
];

export interface RedeemCodeReward {
  code: string;
  label: string;
  description: string;
  grantTitleId?: string;
  grantFrameId?: string;
  grantXp?: number;
  grantSupporterPack?: boolean;
}

export const REDEEM_CATALOG: RedeemCodeReward[] = [
  {
    code: 'PIT-DEV-9X4K-7Q2M-2026',
    label: 'DEV Title + DEV Terminal Frame',
    description: 'Exclusive developer title and precision lime frame.',
    grantTitleId: 'dev',
    grantFrameId: 'dev-frame',
  },
  {
    code: SUPPORTER_REDEEM_CODE,
    label: 'ThePit Supporter Pack (€6.99)',
    description: 'Unlocks all Board Skins, Card Decks, Tile Sets, Soundpacks, Match Card Themes, Supporter Frames & Founder Badge.',
    grantFrameId: 'supporter-brass',
    grantSupporterPack: true,
  },
  {
    code: 'THEPIT-FOUNDER-88',
    label: 'Pit Founder Title + 150 XP',
    description: 'Early adopter title and bonus XP.',
    grantTitleId: 'founder',
    grantXp: 150,
  },
  {
    code: 'LIME-BOOST-250',
    label: '+250 Bonus XP',
    description: 'Instant experience boost for your account.',
    grantXp: 250,
  },
];

export const NAME_COLOR_OPTIONS: NameColorOption[] = [
  { id: 'ink', name: 'Chalk White', hex: '#F4F4F6' },
  { id: 'lime', name: 'Pit Lime', hex: '#C6F135' },
  { id: 'vermilion', name: 'Vermilion', hex: '#FB7155' },
  { id: 'forest', name: 'Emerald', hex: '#34D399' },
  { id: 'cobalt', name: 'Sky Blue', hex: '#60A5FA' },
  { id: 'ochre', name: 'Warm Gold', hex: '#FACC15' },
  { id: 'plum', name: 'Orchid', hex: '#C084FC' },
  { id: 'crimson', name: 'Rose', hex: '#FB7185' },
];

export const BANNER_PATTERN_OPTIONS: BannerPatternOption[] = [
  { id: 'none', name: 'Clean' },
  { id: 'dots', name: 'Dot Grid' },
  { id: 'lines', name: 'Swiss Rules' },
  { id: 'hatch', name: 'Drafting Hatch' },
];

export interface PerGameStats {
  played: number;
  wins: number;
  losses: number;
  draws: number;
  currentStreak: number;
  bestStreak: number;
}

export interface MatchHistoryEntry {
  id: string;
  gameId: string;
  gameTitle: string;
  opponentName: string;
  opponentElo?: number;
  duelMode?: DuelMode;
  outcome: GameOutcome;
  eloDelta: number;
  xpGain: number;
  durationSec: number;
  reason: string;
  timestamp: number;
}

export interface QuestProgress {
  id: 'win_2_duels' | 'play_3_games' | 'beat_higher_elo';
  title: string;
  description: string;
  current: number;
  target: number;
  xpReward: number;
  completed: boolean;
}

export interface BadgeDef {
  id: 'streak_5' | 'giant_killer' | 'all_rounder' | 'supporter_founder';
  label: string;
  description: string;
  icon: string;
}

export const BADGE_DEFS: BadgeDef[] = [
  { id: 'streak_5', label: 'Streak 5', description: 'Win 5 matches in a row', icon: '⚡' },
  { id: 'giant_killer', label: 'Giant Killer', description: 'Beat a higher-ELO opponent', icon: '⚔' },
  { id: 'all_rounder', label: 'All-Rounder', description: 'Play 4+ different games', icon: '◈' },
  { id: 'supporter_founder', label: 'Founder', description: 'Early Supporter Pack backer', icon: '◆' },
];

export interface FriendEntry {
  id: string;
  displayName: string;
  tag: string; // e.g. #7K$2M
  avatar: string;
  frameId: string;
  nameColorId: string;
  elo: number;
  status: 'online' | 'in-match' | 'away';
  favoriteGame: string;
  isLocalAccount?: boolean;
}

export interface BugReportEntry {
  id: string;
  category: string;
  message: string;
  timestamp: number;
  context: string;
}

export interface PlayerProfile {
  accountId: string;
  tag: string; // Clean alphanumeric tag e.g. #F88X
  authProvider: 'local' | 'google' | 'email';
  email?: string;
  role?: 'player' | 'dev';
  isBanned?: boolean;
  banReason?: string;
  bannedUntil?: string | null;
  elo: number;
  xp: number;
  level: number;
  totalPlayed: number;
  totalWins: number;
  totalLosses: number;
  totalDraws: number;
  currentStreak: number;
  bestWinStreak: number;
  soundEnabled: boolean;
  soundVolume: number; // 0..1
  turnTimerSec: number; // 0 = off, else 20 / 30 / 45
  customization: ProfileCustomization;
  gameStats: Record<string, PerGameStats>;
  history: MatchHistoryEntry[];
  quests: QuestProgress[];
  badges: Array<BadgeDef['id']>;
  friends: FriendEntry[];
  redeemedCodes: string[];
  supporterUnlocked: boolean;
  cosmetics: CosmeticPreferences;
}

export interface ThePitStore {
  activeAccountId: string;
  accounts: Record<string, PlayerProfile>;
  bugReports: BugReportEntry[];
}

export interface MatchRewardSummary {
  previousElo: number;
  newElo: number;
  eloDelta: number;
  previousTier: RankTier;
  newTier: RankTier;
  tierChanged: 'up' | 'down' | 'same';
  previousLevel: number;
  newLevel: number;
  xpGain: number;
  xpIntoLevel: number;
  xpForNextLevel: number;
  leveledUp: boolean;
  newStreak: number;
  completedQuests: QuestProgress[];
  unlockedBadges: BadgeDef[];
  matchEntry: MatchHistoryEntry;
  opponentEloUsed: number;
  expectedWinPct: number;
  matchupLabel: string;
}

const STORE_KEY = 'thepit_store_v2';
const LEGACY_PROFILE_KEY = 'play_rank_arcade_profile_v1';

const TAG_CHARS_ALPHA = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
const TAG_CHARS_NUM = '23456789';

/** Generates a clean 4-char alphanumeric discriminator tag (e.g. #F88X, #K49M) */
export function generatePlayerTag(): string {
  const pick = (s: string) => s[Math.floor(Math.random() * s.length)];
  return `#${pick(TAG_CHARS_ALPHA)}${pick(TAG_CHARS_NUM)}${pick(TAG_CHARS_NUM)}${pick(TAG_CHARS_ALPHA)}`;
}

function sanitizeTag(raw?: string): string {
  if (!raw) return generatePlayerTag();
  const clean = raw.replace(/[^A-Za-z0-9]/g, '').toUpperCase().slice(0, 4);
  return clean.length >= 3 ? `#${clean}` : generatePlayerTag();
}

export function createDefaultQuests(): QuestProgress[] {
  return [
    {
      id: 'win_2_duels',
      title: 'Pit Duelist',
      description: 'Win 2 head-to-head duels',
      current: 0,
      target: 2,
      xpReward: 60,
      completed: false,
    },
    {
      id: 'play_3_games',
      title: 'Warmup Circuit',
      description: 'Play 3 matches in ThePit',
      current: 0,
      target: 3,
      xpReward: 45,
      completed: false,
    },
    {
      id: 'beat_higher_elo',
      title: 'Upset Victory',
      description: 'Beat a higher-ELO friend',
      current: 0,
      target: 1,
      xpReward: 80,
      completed: false,
    },
  ];
}

const SEEDED_BOT_FRIEND_IDS = new Set([
  'friend-mira',
  'friend-vlad',
  'friend-sora',
  'friend-theo',
  'acc-alt',
]);

export function createSeededFriends(): FriendEntry[] {
  return [];
}

export function getDefaultCustomization(displayName = 'Player'): ProfileCustomization {
  return {
    displayName,
    bio: 'Competing in ThePit 1v1 arena.',
    avatar: 'TP',
    frameId: 'lime',
    titleId: 'challenger',
    nameColorId: 'ink',
    bannerPatternId: 'none',
  };
}

export function getFrameById(id: string): FrameOption {
  return FRAME_OPTIONS.find((f) => f.id === id) || FRAME_OPTIONS[0];
}

export function getTitleById(id: string): TitleOption {
  return TITLE_OPTIONS.find((t) => t.id === id) || TITLE_OPTIONS[0];
}

export function getNameColorById(id: string): NameColorOption {
  return NAME_COLOR_OPTIONS.find((c) => c.id === id) || NAME_COLOR_OPTIONS[0];
}

export function getXpForLevel(level: number): number {
  return 100 + (level - 1) * 40;
}

export function getRankTier(elo: number): RankTier {
  for (let i = RANK_TIERS.length - 1; i >= 0; i--) {
    if (elo >= RANK_TIERS[i].minElo) return RANK_TIERS[i];
  }
  return RANK_TIERS[0];
}

export function getNextRankTier(elo: number): RankTier | null {
  const current = getRankTier(elo);
  const idx = RANK_TIERS.findIndex((t) => t.name === current.name);
  if (idx >= 0 && idx < RANK_TIERS.length - 1) return RANK_TIERS[idx + 1];
  return null;
}

export function createEmptyGameStats(): PerGameStats {
  return { played: 0, wins: 0, losses: 0, draws: 0, currentStreak: 0, bestStreak: 0 };
}

export function getDefaultCosmetics(): CosmeticPreferences {
  return {
    boardSkin: 'obsidian',
    cardDeck: 'default',
    tileSet: 'classic',
    soundPack: 'tactile-wood',
    matchCardTheme: 'minimal-dark',
  };
}

export function createAccountProfile(
  displayName: string,
  authProvider: 'local' | 'google' | 'email' = 'local',
  email?: string,
  accountId?: string
): PlayerProfile {
  return {
    accountId: accountId || `acc-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    tag: generatePlayerTag(),
    authProvider,
    email,
    role: email?.toLowerCase() === 'razvan.negru@student.unitbv.ro' ? 'dev' : 'player',
    isBanned: false,
    elo: 1000,
    xp: 0,
    level: 1,
    totalPlayed: 0,
    totalWins: 0,
    totalLosses: 0,
    totalDraws: 0,
    currentStreak: 0,
    bestWinStreak: 0,
    soundEnabled: true,
    soundVolume: 0.75,
    turnTimerSec: 0,
    customization: getDefaultCustomization(displayName),
    gameStats: {},
    history: [],
    quests: createDefaultQuests(),
    badges: [],
    friends: createSeededFriends(),
    redeemedCodes: [],
    supporterUnlocked: false,
    cosmetics: getDefaultCosmetics(),
  };
}

function createInitialStore(): ThePitStore {
  const primary = createAccountProfile('Player', 'local', undefined, 'acc-primary');

  return {
    activeAccountId: primary.accountId,
    accounts: {
      [primary.accountId]: primary,
    },
    bugReports: [],
  };
}

export function loadStore(): ThePitStore {
  try {
    const raw = window.localStorage.getItem(STORE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<ThePitStore>;
      if (parsed.accounts && parsed.activeAccountId && parsed.accounts[parsed.activeAccountId]) {
        // Hydrate missing fields safely
        const normalized: Record<string, PlayerProfile> = {};
        for (const [id, acc] of Object.entries(parsed.accounts)) {
          if (id === 'acc-alt' && acc.customization?.displayName === 'RivalTwo') continue;
          const base = createAccountProfile(acc.customization?.displayName || 'Player', acc.authProvider || 'local', acc.email, id);
          normalized[id] = {
            ...base,
            ...acc,
            tag: sanitizeTag(acc.tag),
            soundVolume: typeof acc.soundVolume === 'number' ? acc.soundVolume : 0.75,
            turnTimerSec: typeof acc.turnTimerSec === 'number' ? acc.turnTimerSec : 0,
            customization: { ...base.customization, ...(acc.customization || {}) },
            quests: Array.isArray(acc.quests) && acc.quests.length > 0 ? acc.quests : createDefaultQuests(),
            badges: Array.isArray(acc.badges) ? acc.badges : [],
            friends: Array.isArray(acc.friends)
              ? acc.friends
                  .filter((f) => !SEEDED_BOT_FRIEND_IDS.has(f.id))
                  .map((f) => ({
                    ...f,
                    tag: sanitizeTag(f.tag),
                    favoriteGame:
                      f.favoriteGame === 'Remi pe Tablă'
                        ? 'Tile Rummy'
                        : f.favoriteGame === 'Checkers (Dame)'
                        ? 'Checkers'
                        : f.favoriteGame,
                  }))
              : [],
            history: Array.isArray(acc.history) ? acc.history.slice(0, 30) : [],
            redeemedCodes: Array.isArray(acc.redeemedCodes) ? acc.redeemedCodes : [],
            supporterUnlocked: Boolean(acc.supporterUnlocked),
            cosmetics: { ...getDefaultCosmetics(), ...(acc.cosmetics || {}) },
          };
        }
        const safeActiveId = normalized[parsed.activeAccountId]
          ? parsed.activeAccountId
          : Object.keys(normalized)[0];
        return {
          activeAccountId: safeActiveId,
          accounts: normalized,
          bugReports: Array.isArray(parsed.bugReports) ? parsed.bugReports : [],
        };
      }
    }

    // Safe migration from legacy Play + Rank key if present
    const legacyRaw = window.localStorage.getItem(LEGACY_PROFILE_KEY);
    const fresh = createInitialStore();
    if (legacyRaw) {
      try {
        const legacy = JSON.parse(legacyRaw) as Partial<PlayerProfile>;
        const primary = fresh.accounts[fresh.activeAccountId];
        fresh.accounts[fresh.activeAccountId] = {
          ...primary,
          elo: typeof legacy.elo === 'number' ? Math.max(0, legacy.elo) : primary.elo,
          xp: typeof legacy.xp === 'number' ? Math.max(0, legacy.xp) : primary.xp,
          level: typeof legacy.level === 'number' ? Math.max(1, legacy.level) : primary.level,
          totalPlayed: legacy.totalPlayed || 0,
          totalWins: legacy.totalWins || 0,
          totalLosses: legacy.totalLosses || 0,
          totalDraws: legacy.totalDraws || 0,
          currentStreak: legacy.currentStreak || 0,
          bestWinStreak: legacy.bestWinStreak || 0,
          soundEnabled: typeof legacy.soundEnabled === 'boolean' ? legacy.soundEnabled : true,
          customization: {
            ...primary.customization,
            ...(legacy.customization || {}),
            avatar: legacy.customization?.avatar === 'P+' ? 'TP' : legacy.customization?.avatar || 'TP',
          },
          gameStats: legacy.gameStats || {},
          history: Array.isArray(legacy.history)
            ? legacy.history.map((h) => ({
                ...h,
                opponentName: (h as MatchHistoryEntry).opponentName || 'Pit AI',
                durationSec: (h as MatchHistoryEntry).durationSec || 45,
              }))
            : [],
        };
      } catch {
        // Ignore corrupt legacy data
      }
    }

    saveStore(fresh);
    return fresh;
  } catch {
    return createInitialStore();
  }
}

export function saveStore(store: ThePitStore): void {
  try {
    window.localStorage.setItem(STORE_KEY, JSON.stringify(store));
  } catch {
    // Ignore storage quota errors
  }
}

export function unlockSupporterPack(profile: PlayerProfile): PlayerProfile {
  const badges = profile.badges.includes('supporter_founder')
    ? profile.badges
    : [...profile.badges, 'supporter_founder' as const];
  return {
    ...profile,
    supporterUnlocked: true,
    badges,
    customization: {
      ...profile.customization,
      frameId: 'supporter-brass',
    },
  };
}

export function redeemCodeForProfile(
  profile: PlayerProfile,
  rawCode: string
): { ok: boolean; message: string; profile: PlayerProfile; reward?: RedeemCodeReward } {
  const normalized = rawCode.trim().toUpperCase();
  if (!normalized) {
    return { ok: false, message: 'Enter a redeem code first.', profile };
  }
  const found = REDEEM_CATALOG.find((r) => r.code === normalized);
  if (!found) {
    return { ok: false, message: 'Invalid or expired redeem code.', profile };
  }
  if (profile.redeemedCodes.includes(found.code)) {
    return { ok: false, message: 'This code has already been redeemed on this account.', profile };
  }

  let xp = profile.xp + (found.grantXp || 0);
  let level = profile.level;
  while (xp >= getXpForLevel(level)) {
    xp -= getXpForLevel(level);
    level += 1;
  }

  let nextProfile: PlayerProfile = {
    ...profile,
    xp,
    level,
    redeemedCodes: [...profile.redeemedCodes, found.code],
    customization: {
      ...profile.customization,
      titleId: found.grantTitleId || profile.customization.titleId,
      frameId: found.grantFrameId || profile.customization.frameId,
    },
  };

  if (found.grantTitleId === 'dev') {
    nextProfile = { ...nextProfile, role: 'dev' };
  }

  if (found.grantSupporterPack) {
    nextProfile = unlockSupporterPack(nextProfile);
  }

  return {
    ok: true,
    message: `Redeemed! Unlocked ${found.label}.`,
    profile: nextProfile,
    reward: found,
  };
}

/**
 * Dynamic ELO K-factor by game depth:
 * Deep 1v1 strategy/card games use K=36; fast mini-games use K=24.
 * Actual ELO delta uses the standard logistic expected-score formula:
 *   E = 1 / (1 + 10^((oppElo - playerElo) / 400))
 *   delta = round(K * (S - E))
 * So a 1000 beating 1200 gains ~+27 ELO (loses only ~-9),
 * while a 1200 beating 1000 gains ~+9 ELO (loses ~-27)!
 */
const GAME_ELO_K: Record<string, { k: number; xpWin: number }> = {
  chess: { k: 38, xpWin: 55 },
  checkers: { k: 34, xpWin: 48 },
  othello: { k: 34, xpWin: 48 },
  backgammon: { k: 34, xpWin: 48 },
  rummy: { k: 36, xpWin: 52 },
  poker: { k: 36, xpWin: 52 },
  connect4: { k: 26, xpWin: 40 },
  minesweeper: { k: 24, xpWin: 38 },
};

export function applyMatchResult(
  profile: PlayerProfile,
  opts: {
    gameId: string;
    gameTitle: string;
    outcome: GameOutcome;
    reason: string;
    opponentName?: string;
    opponentElo?: number;
    duelMode?: DuelMode;
    durationSec?: number;
    isFriendDuel?: boolean;
    eloPenaltyMultiplier?: number;
  }
): { profile: PlayerProfile; reward: MatchRewardSummary } {
  const {
    gameId,
    gameTitle,
    outcome,
    reason,
    opponentName = 'Pit AI',
    opponentElo,
    duelMode,
    durationSec = 30,
    isFriendDuel = false,
    eloPenaltyMultiplier = 1,
  } = opts;

  const previousElo = profile.elo;
  const previousTier = getRankTier(previousElo);
  const previousLevel = profile.level;

  // If no explicit friend ELO, assign a realistic matchmade Pit AI rating around player ELO
  const oppElo =
    typeof opponentElo === 'number'
      ? opponentElo
      : Math.max(600, previousElo + Math.round((Math.random() - 0.45) * 220));

  const expectedScore = 1 / (1 + Math.pow(10, (oppElo - previousElo) / 400));
  const expectedWinPct = Math.round(expectedScore * 100);
  const eloDiff = oppElo - previousElo;
  const matchupLabel =
    eloDiff >= 90
      ? `Underdog Matchup (+${eloDiff} ELO opponent)`
      : eloDiff <= -90
      ? `Favored Matchup (${eloDiff} ELO opponent)`
      : 'Even Matchup';

  const cfg = GAME_ELO_K[gameId] || { k: 32, xpWin: 45 };
  const existingGameStats = profile.gameStats[gameId]
    ? { ...profile.gameStats[gameId] }
    : createEmptyGameStats();

  let newStreak = profile.currentStreak;
  let eloDelta = 0;
  let xpGain = 0;
  const beatHigher = outcome === 'win' && oppElo > previousElo;

  if (outcome === 'win') {
    newStreak = profile.currentStreak > 0 ? profile.currentStreak + 1 : 1;
    const streakBonus = Math.min(6, Math.max(0, (newStreak - 1) * 2));
    const rawDelta = Math.round(cfg.k * (1 - expectedScore));
    eloDelta = Math.max(5, rawDelta) + streakBonus;
    xpGain = cfg.xpWin + streakBonus * 2 + (beatHigher ? 15 : 0);

    existingGameStats.wins += 1;
    existingGameStats.currentStreak =
      existingGameStats.currentStreak > 0 ? existingGameStats.currentStreak + 1 : 1;
    existingGameStats.bestStreak = Math.max(
      existingGameStats.bestStreak,
      existingGameStats.currentStreak
    );
  } else if (outcome === 'loss') {
    newStreak = profile.currentStreak < 0 ? profile.currentStreak - 1 : -1;
    const rawDelta = Math.round(cfg.k * (0 - expectedScore) * eloPenaltyMultiplier);
    eloDelta = Math.min(-3, rawDelta);
    xpGain = 15;

    existingGameStats.losses += 1;
    existingGameStats.currentStreak = 0;
  } else {
    newStreak = 0;
    eloDelta = Math.round(cfg.k * (0.5 - expectedScore));
    xpGain = 25;

    existingGameStats.draws += 1;
    existingGameStats.currentStreak = 0;
  }

  existingGameStats.played += 1;

  // Update Quests
  const completedQuests: QuestProgress[] = [];
  const nextQuests = profile.quests.map((q) => {
    if (q.completed) return q;
    let inc = 0;
    if (q.id === 'play_3_games') inc = 1;
    if (q.id === 'win_2_duels' && outcome === 'win') inc = 1;
    if (q.id === 'beat_higher_elo' && beatHigher && isFriendDuel) inc = 1;
    if (inc === 0) return q;

    const nextCur = Math.min(q.target, q.current + inc);
    const nowDone = nextCur >= q.target;
    const updatedQ = { ...q, current: nextCur, completed: nowDone };
    if (nowDone) {
      completedQuests.push(updatedQ);
      xpGain += q.xpReward;
    }
    return updatedQ;
  });

  const nextGameStats = {
    ...profile.gameStats,
    [gameId]: existingGameStats,
  };

  // Update Badges
  const nextBadges = new Set(profile.badges);
  const unlockedBadges: BadgeDef[] = [];
  const tryUnlock = (id: BadgeDef['id'], cond: boolean) => {
    if (cond && !nextBadges.has(id)) {
      nextBadges.add(id);
      const def = BADGE_DEFS.find((b) => b.id === id);
      if (def) unlockedBadges.push(def);
    }
  };

  const bestStreak = Math.max(profile.bestWinStreak, newStreak > 0 ? newStreak : 0);
  const distinctGamesPlayed = Object.values(nextGameStats).filter((s) => s.played > 0).length;

  tryUnlock('streak_5', bestStreak >= 5);
  tryUnlock('giant_killer', beatHigher);
  tryUnlock('all_rounder', distinctGamesPlayed >= 4);

  const newElo = Math.max(0, previousElo + eloDelta);
  const actualEloDelta = newElo - previousElo;
  const newTier = getRankTier(newElo);

  const prevTierIdx = RANK_TIERS.findIndex((t) => t.name === previousTier.name);
  const newTierIdx = RANK_TIERS.findIndex((t) => t.name === newTier.name);
  const tierChanged: 'up' | 'down' | 'same' =
    newTierIdx > prevTierIdx ? 'up' : newTierIdx < prevTierIdx ? 'down' : 'same';

  let xp = profile.xp + xpGain;
  let level = profile.level;
  while (xp >= getXpForLevel(level)) {
    xp -= getXpForLevel(level);
    level += 1;
  }

  const matchEntry: MatchHistoryEntry = {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    gameId,
    gameTitle,
    opponentName,
    opponentElo: oppElo,
    duelMode,
    outcome,
    eloDelta: actualEloDelta,
    xpGain,
    durationSec: Math.max(1, Math.round(durationSec)),
    reason,
    timestamp: Date.now(),
  };

  const nextProfile: PlayerProfile = {
    ...profile,
    elo: newElo,
    xp,
    level,
    totalPlayed: profile.totalPlayed + 1,
    totalWins: profile.totalWins + (outcome === 'win' ? 1 : 0),
    totalLosses: profile.totalLosses + (outcome === 'loss' ? 1 : 0),
    totalDraws: profile.totalDraws + (outcome === 'draw' ? 1 : 0),
    currentStreak: newStreak,
    bestWinStreak: bestStreak,
    gameStats: nextGameStats,
    quests: nextQuests,
    badges: Array.from(nextBadges),
    history: [matchEntry, ...profile.history].slice(0, 30),
  };

  return {
    profile: nextProfile,
    reward: {
      previousElo,
      newElo,
      eloDelta: actualEloDelta,
      previousTier,
      newTier,
      tierChanged,
      previousLevel,
      newLevel: level,
      xpGain,
      xpIntoLevel: xp,
      xpForNextLevel: getXpForLevel(level),
      leveledUp: level > previousLevel,
      newStreak,
      completedQuests,
      unlockedBadges,
      matchEntry,
      opponentEloUsed: oppElo,
      expectedWinPct,
      matchupLabel,
    },
  };
}
