import type { GameOutcome } from './types';
import { SHOP_COSMETICS } from './cosmeticsCatalog';

export type RankTierName = 'Bronze' | 'Silver' | 'Platinum' | 'Diamond' | 'Emerald' | 'TOP';

export interface RankTier {
  name: RankTierName;
  minElo: number;
  maxElo: number | null;
  color: string;
  bg: string;
  badge: string;
  isTopFlame?: boolean;
}

export const RANK_TIERS: RankTier[] = [
  { name: 'Bronze', minElo: 0, maxElo: 1049, color: '#D99B66', bg: 'rgba(217, 155, 102, 0.14)', badge: 'BRZ' },
  { name: 'Silver', minElo: 1050, maxElo: 1199, color: '#CBD5E1', bg: 'rgba(203, 213, 225, 0.14)', badge: 'SLV' },
  { name: 'Platinum', minElo: 1200, maxElo: 1399, color: '#38BDF8', bg: 'rgba(56, 189, 248, 0.14)', badge: 'PLT' },
  { name: 'Diamond', minElo: 1400, maxElo: 1599, color: '#A78BFA', bg: 'rgba(167, 139, 250, 0.16)', badge: 'DMD' },
  { name: 'Emerald', minElo: 1600, maxElo: 1799, color: '#10B981', bg: 'rgba(16, 185, 129, 0.16)', badge: 'EMR' },
  { name: 'TOP', minElo: 1800, maxElo: null, color: '#EF4444', bg: 'rgba(239, 68, 68, 0.16)', badge: '🔥 TOP', isTopFlame: true },
];

export function isDevAccount(p: PlayerProfile): boolean {
  return p.role === 'dev' || p.redeemedCodes.includes('PIT-DEV-9X4K-7Q2M-2026');
}

/** Free Christmas / Winter holiday window: Dec 1 through Jan 15 (inclusive) */
export function isHolidayFreeWindow(now = new Date()): boolean {
  const m = now.getMonth() + 1; // 1..12
  const d = now.getDate();
  return m === 12 || (m === 1 && d <= 15);
}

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
  cssClass?: string;
  animated?: boolean;
  unlockHint?: string;
  isUnlocked: (p: PlayerProfile) => boolean;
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
  chessSkin?: string;
  connect4Skin?: string;
  checkersSkin?: string;
  othelloSkin?: string;
  unoSkin?: string;
  victoryEffect?: 'none' | 'snow_burst' | 'gold_confetti' | 'lime_sparks' | 'crimson_flame';
}

export const SUPPORTER_REDEEM_CODE = 'THEPIT-SUPPORTER-699-X7Q4';

export const AVATAR_OPTIONS = ['TP', '♞', '♠', '◆', '◎', '✦', '▲', '⚡', '★', '⌘', '◉', '♛', '⬡'];

export const FRAME_OPTIONS: FrameOption[] = [
  { id: 'minimal', name: 'Hairline', border: '1.5px solid #3A3A44', bg: '#18181E', isUnlocked: () => true },
  { id: 'ink', name: 'Chalk Edge', border: '2px solid #F4F4F6', bg: '#16161B', isUnlocked: () => true },
  {
    id: 'christmas-2026',
    name: 'Christmas Frost',
    border: '2.5px solid #DC2626',
    ring: '0 0 0 3px rgba(34, 197, 94, 0.45), 0 0 12px rgba(250, 204, 21, 0.25)',
    bg: '#1D1214',
    unlockHint: 'Free until Jan 15',
    isUnlocked: (p) => isDevAccount(p) || isHolidayFreeWindow() || p.redeemedCodes.includes('PIT-FRAME-WINTER-2026'),
  },
  {
    id: 'lime',
    name: 'ThePit Lime',
    border: '2px solid #C6F135',
    ring: '0 0 0 3px rgba(198, 241, 53, 0.2)',
    bg: '#181E0E',
    unlockHint: 'Reach Level 2',
    isUnlocked: (p) => isDevAccount(p) || p.level >= 2,
  },
  {
    id: 'vermilion',
    name: 'Vermilion',
    border: '2px solid #E55336',
    ring: '0 0 0 3px rgba(229, 83, 54, 0.2)',
    bg: '#241513',
    unlockHint: '3-Day Streak',
    isUnlocked: (p) => isDevAccount(p) || (p.dayStreak || 1) >= 3,
  },
  {
    id: 'cobalt',
    name: 'Cobalt Precision',
    border: '2px solid #60A5FA',
    ring: '0 0 0 3px rgba(96, 165, 250, 0.2)',
    bg: '#121B2B',
    unlockHint: 'Reach Platinum (1200 ELO)',
    isUnlocked: (p) => isDevAccount(p) || p.elo >= 1200,
  },
  {
    id: 'slate-forge',
    name: 'Slate Forge',
    border: '2px solid #A1A1AA',
    ring: '0 0 0 3px rgba(161, 161, 170, 0.2)',
    bg: '#18181D',
    unlockHint: 'Reach Level 5',
    isUnlocked: (p) => isDevAccount(p) || p.level >= 5,
  },
  {
    id: 'diamond-prism',
    name: 'Diamond Prism',
    border: '2.5px solid #A78BFA',
    ring: '0 0 0 3px rgba(167, 139, 250, 0.24)',
    bg: '#1B1528',
    unlockHint: 'Reach Diamond (1400 ELO)',
    isUnlocked: (p) => isDevAccount(p) || p.elo >= 1400,
  },
  {
    id: 'emerald-crest',
    name: 'Emerald Crest',
    border: '2.5px solid #10B981',
    ring: '0 0 0 3px rgba(16, 185, 129, 0.24)',
    bg: '#0E1F18',
    unlockHint: 'Reach Emerald (1600 ELO)',
    isUnlocked: (p) => isDevAccount(p) || p.elo >= 1600,
  },
  {
    id: 'top-flame',
    name: 'TOP Inferno',
    border: '2.5px solid #EF4444',
    ring: '0 0 0 3px rgba(249, 115, 22, 0.32)',
    bg: '#24110E',
    unlockHint: 'Reach TOP (1800 ELO)',
    isUnlocked: (p) => isDevAccount(p) || p.elo >= 1800,
  },
  {
    id: 'supporter-brass',
    name: 'Supporter Brass',
    border: '2px solid #C5A059',
    bg: '#191713',
    unlockHint: 'Supporter Pack (€6.99)',
    isUnlocked: (p) => isDevAccount(p) || p.supporterUnlocked,
  },
  {
    id: 'pit-regular',
    name: 'Pit Regular',
    border: '2px solid #94A3B8',
    ring: '0 0 0 2px rgba(148, 163, 184, 0.2)',
    bg: '#16181D',
    unlockHint: 'Supporter Pack (€6.99)',
    isUnlocked: (p) => isDevAccount(p) || p.supporterUnlocked,
  },
  {
    id: 'dev-frame',
    name: 'DEV Terminal',
    border: '2.5px solid #C6F135',
    ring: '0 0 0 4px rgba(198, 241, 53, 0.28)',
    bg: '#0E150A',
    unlockHint: 'Redeem secret DEV code',
    isUnlocked: (p) => isDevAccount(p),
  },
];

export const TITLE_OPTIONS: TitleOption[] = [
  { id: 'challenger', label: 'Pit Challenger', isUnlocked: () => true },
  { id: 'newcomer', label: 'Arena Rookie', isUnlocked: () => true },
  {
    id: 'winter-champ',
    label: 'Winter Champion',
    unlockHint: 'Free until Jan 15',
    isUnlocked: (p) => isDevAccount(p) || isHolidayFreeWindow(),
  },
  { id: 'tactician', label: 'Blitz Tactician', unlockHint: 'Reach Level 2', isUnlocked: (p) => isDevAccount(p) || p.level >= 2 },
  { id: 'card-shark', label: 'Card Shark', unlockHint: 'Reach Level 4', isUnlocked: (p) => isDevAccount(p) || p.level >= 4 },
  { id: 'architect', label: 'Board Architect', unlockHint: 'Reach Level 6', isUnlocked: (p) => isDevAccount(p) || p.level >= 6 },
  { id: 'veteran', label: 'Pit Veteran', unlockHint: 'Reach Level 8', isUnlocked: (p) => isDevAccount(p) || p.level >= 8 },
  { id: 'daily-grinder', label: 'Daily Grinder', unlockHint: '3-Day Streak', isUnlocked: (p) => isDevAccount(p) || (p.dayStreak || 1) >= 3 },
  { id: 'unstoppable', label: 'Unstoppable', unlockHint: '7-Day Streak', isUnlocked: (p) => isDevAccount(p) || (p.dayStreak || 1) >= 7 },
  { id: 'streak-hunter', label: 'Streak Hunter', unlockHint: '3-Win Streak', isUnlocked: (p) => isDevAccount(p) || p.bestWinStreak >= 3 },
  { id: 'platinum-ace', label: 'Platinum Ace', unlockHint: 'Reach Platinum (1200 ELO)', isUnlocked: (p) => isDevAccount(p) || p.elo >= 1200 },
  { id: 'grandmaster', label: 'Diamond Mind', unlockHint: 'Reach Diamond (1400 ELO)', isUnlocked: (p) => isDevAccount(p) || p.elo >= 1400 },
  { id: 'emerald-master', label: 'Emerald Master', unlockHint: 'Reach Emerald (1600 ELO)', isUnlocked: (p) => isDevAccount(p) || p.elo >= 1600 },
  {
    id: 'apex-top100',
    label: 'Apex Top 100',
    unlockHint: 'Reach TOP (1800 ELO)',
    isUnlocked: (p) => isDevAccount(p) || p.elo >= 1800 || p.redeemedCodes.includes('PIT-TITLE-APEX-TOP100'),
  },
  {
    id: 'founder',
    label: 'Pit Founder',
    unlockHint: 'Redeem Founder code',
    isUnlocked: (p) => isDevAccount(p) || p.redeemedCodes.includes('THEPIT-FOUNDER-88') || p.supporterUnlocked,
  },
  {
    id: 'dev',
    label: 'DEV',
    unlockHint: 'Redeem secret DEV code',
    isUnlocked: (p) => isDevAccount(p),
  },
];

export const NAME_COLOR_OPTIONS: NameColorOption[] = [
  { id: 'ink', name: 'Chalk White', hex: '#F4F4F6', isUnlocked: () => true },
  { id: 'stone', name: 'Warm Stone', hex: '#D4D4D8', isUnlocked: () => true },
  { id: 'cobalt', name: 'Sky Blue', hex: '#60A5FA', isUnlocked: () => true },
  { id: 'vermilion', name: 'Vermilion', hex: '#FB7155', unlockHint: 'Reach Level 2', isUnlocked: (p) => isDevAccount(p) || p.level >= 2 },
  { id: 'forest', name: 'Emerald', hex: '#34D399', unlockHint: 'Reach Level 4', isUnlocked: (p) => isDevAccount(p) || p.level >= 4 },
  { id: 'lime', name: 'Pit Lime', hex: '#C6F135', unlockHint: 'Reach Level 5', isUnlocked: (p) => isDevAccount(p) || p.level >= 5 },
  { id: 'ochre', name: 'Warm Gold', hex: '#FACC15', unlockHint: 'Reach Platinum (1200 ELO)', isUnlocked: (p) => isDevAccount(p) || p.elo >= 1200 },
  { id: 'plum', name: 'Orchid', hex: '#C084FC', unlockHint: 'Reach Diamond (1400 ELO)', isUnlocked: (p) => isDevAccount(p) || p.elo >= 1400 },
  {
    id: 'anim-frost',
    name: 'Frost Shimmer',
    hex: '#BAE6FD',
    cssClass: 'name-anim-frost',
    animated: true,
    unlockHint: 'Free until Jan 15',
    isUnlocked: (p) => isDevAccount(p) || isHolidayFreeWindow(),
  },
  {
    id: 'anim-lime',
    name: 'Neon Lime Pulse',
    hex: '#C6F135',
    cssClass: 'name-anim-lime',
    animated: true,
    unlockHint: '5-Day Streak',
    isUnlocked: (p) => isDevAccount(p) || (p.dayStreak || 1) >= 5 || p.redeemedCodes.includes('PIT-COLOR-LIME-33'),
  },
  {
    id: 'anim-gold',
    name: 'Liquid Gold',
    hex: '#FACC15',
    cssClass: 'name-anim-gold',
    animated: true,
    unlockHint: 'Reach Level 10',
    isUnlocked: (p) => isDevAccount(p) || p.level >= 10 || p.redeemedCodes.includes('PIT-COLOR-GOLD-55'),
  },
  {
    id: 'anim-aurora',
    name: 'Aurora Shift',
    hex: '#34D399',
    cssClass: 'name-anim-aurora',
    animated: true,
    unlockHint: 'Reach Emerald (1600 ELO)',
    isUnlocked: (p) => isDevAccount(p) || p.elo >= 1600 || p.redeemedCodes.includes('PIT-COLOR-AURORA-77'),
  },
  {
    id: 'anim-flame',
    name: 'Crimson Flame',
    hex: '#EF4444',
    cssClass: 'name-anim-flame',
    animated: true,
    unlockHint: 'Reach TOP (1800 ELO)',
    isUnlocked: (p) => isDevAccount(p) || p.elo >= 1800 || p.redeemedCodes.includes('PIT-COLOR-FLAME-99'),
  },
];

export interface RedeemCodeReward {
  code: string;
  label: string;
  description: string;
  grantTitleId?: string;
  grantFrameId?: string;
  grantNameColorId?: string;
  grantXp?: number;
  grantSupporterPack?: boolean;
}

export const REDEEM_CATALOG: RedeemCodeReward[] = [
  {
    code: 'PIT-DEV-9X4K-7Q2M-2026',
    label: 'DEV Role + [DEV] Title + All Cosmetics Unlocked',
    description: 'Exclusive developer access, DEV console, and every cosmetic unlocked.',
    grantTitleId: 'dev',
    grantFrameId: 'dev-frame',
    grantSupporterPack: true,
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
    code: 'PIT-FRAME-WINTER-2026',
    label: 'Christmas Frost Frame (Permanent)',
    description: 'Permanently unlocks the Christmas Frost avatar frame.',
    grantFrameId: 'christmas-2026',
  },
  {
    code: 'PIT-TITLE-APEX-TOP100',
    label: 'Apex Top 100 Title',
    description: 'Unlocks the Apex Top 100 title.',
    grantTitleId: 'apex-top100',
  },
  {
    code: 'PIT-COLOR-FLAME-99',
    label: 'Crimson Flame Animated Name Color',
    description: 'Unlocks the animated Crimson Flame name style.',
    grantNameColorId: 'anim-flame',
  },
  {
    code: 'PIT-COLOR-AURORA-77',
    label: 'Aurora Shift Animated Name Color',
    description: 'Unlocks the animated Aurora Shift name style.',
    grantNameColorId: 'anim-aurora',
  },
  {
    code: 'PIT-COLOR-GOLD-55',
    label: 'Liquid Gold Animated Name Color',
    description: 'Unlocks the animated Liquid Gold name style.',
    grantNameColorId: 'anim-gold',
  },
  {
    code: 'PIT-COLOR-LIME-33',
    label: 'Neon Lime Pulse Animated Name Color',
    description: 'Unlocks the animated Neon Lime Pulse name style.',
    grantNameColorId: 'anim-lime',
  },
  {
    code: 'LIME-BOOST-250',
    label: '+250 Bonus XP',
    description: 'Instant experience boost for your account.',
    grantXp: 250,
  },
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
  dayStreak?: number;
  lastActiveDay?: string;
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
    chessSkin: 'classic',
    connect4Skin: 'classic',
    checkersSkin: 'classic',
    othelloSkin: 'classic',
    victoryEffect: 'none',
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
    const shopItem = SHOP_COSMETICS.find((s) => s.redeemCode === normalized);
    if (!shopItem) {
      return { ok: false, message: 'Invalid or expired redeem code.', profile };
    }
    if (profile.redeemedCodes.includes(shopItem.redeemCode)) {
      return { ok: false, message: 'This code has already been redeemed on this account.', profile };
    }
    const nextProfile: PlayerProfile = {
      ...profile,
      redeemedCodes: [...profile.redeemedCodes, shopItem.redeemCode],
      cosmetics: {
        ...profile.cosmetics,
        [shopItem.slot]: shopItem.slotValue,
      },
    };
    return {
      ok: true,
      message: `Redeemed! Unlocked & equipped ${shopItem.name} (${shopItem.gameLabel}).`,
      profile: nextProfile,
    };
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
      nameColorId: found.grantNameColorId || profile.customization.nameColorId,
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
  uno: { k: 32, xpWin: 46 },
  blackjack: { k: 32, xpWin: 46 },
  connect4: { k: 26, xpWin: 40 },
  minesweeper: { k: 24, xpWin: 38 },
  armwrestle: { k: 26, xpWin: 42 },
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
    isDailyMatch?: boolean;
    isBotMatch?: boolean;
    eloPenaltyMultiplier?: number;
  }
): { profile: PlayerProfile; reward: MatchRewardSummary } {
  const {
    gameId,
    gameTitle,
    outcome,
    reason,
    opponentName = 'Opponent',
    opponentElo,
    duelMode,
    durationSec = 30,
    isFriendDuel = false,
    isDailyMatch = false,
    isBotMatch = false,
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
  const matchupLabel = isFriendDuel
    ? 'Friendly Duel (Unranked · 0 ELO)'
    : isBotMatch
    ? 'Pit Bot Match (Mitigated ELO · 55%)'
    : eloDiff >= 90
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

  if (isBotMatch && !isDailyMatch) {
    // Mitigated ELO swing (55%) for optional Pit Bot matches
    if (eloDelta > 0) eloDelta = Math.max(3, Math.round(eloDelta * 0.55));
    else if (eloDelta < 0) eloDelta = Math.min(-2, Math.round(eloDelta * 0.55));
  }

  if (isDailyMatch) {
    eloDelta = 0;
    xpGain = outcome === 'win' ? 75 : outcome === 'draw' ? 45 : 35;
  }

  if (isFriendDuel) {
    // Friend duels are strictly Friendly Play (no ELO gain or loss)
    eloDelta = 0;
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
