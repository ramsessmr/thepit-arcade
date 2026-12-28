import {
  createEmptyGameStats,
  getRankTier,
  NAME_COLOR_OPTIONS,
  type PlayerProfile,
  type RankTier,
  TITLE_OPTIONS,
} from './ranking';

export interface LeaderboardEntry {
  rank: number;
  id: string;
  isUser: boolean;
  displayName: string;
  tag: string;
  avatar: string;
  customAvatarUrl?: string;
  frameId: string;
  titleLabel: string;
  nameColorHex: string;
  nameColorClass?: string;
  elo: number;
  tier: RankTier;
  wins: number;
  losses: number;
  played: number;
  winRate: number;
  bestStreak: number;
}

function profileToGlobalEntry(acc: PlayerProfile, activeAccountId: string): Omit<LeaderboardEntry, 'rank'> {
  const titleObj = TITLE_OPTIONS.find((t) => t.id === acc.customization.titleId) || TITLE_OPTIONS[0];
  const colorObj = NAME_COLOR_OPTIONS.find((c) => c.id === acc.customization.nameColorId) || NAME_COLOR_OPTIONS[0];

  return {
    id: acc.accountId,
    isUser: acc.accountId === activeAccountId,
    displayName: acc.customization.displayName.trim() || 'Player',
    tag: acc.tag,
    avatar: acc.customization.avatar,
    customAvatarUrl: acc.customization.customAvatarUrl,
    frameId: acc.customization.frameId,
    titleLabel: titleObj.id === 'dev' ? '[DEV]' : titleObj.label,
    nameColorHex: colorObj.hex,
    nameColorClass: colorObj.cssClass,
    elo: acc.elo,
    tier: getRankTier(acc.elo),
    wins: acc.totalWins,
    losses: acc.totalLosses,
    played: acc.totalPlayed,
    winRate: acc.totalPlayed > 0 ? Math.round((acc.totalWins / acc.totalPlayed) * 100) : 0,
    bestStreak: acc.bestWinStreak,
  };
}

export function getAllRankedPlayers(profile: PlayerProfile, allAccounts: PlayerProfile[] = [profile]): LeaderboardEntry[] {
  const accounts = allAccounts.length > 0 ? allAccounts : [profile];
  const merged = accounts
    .map((acc) => profileToGlobalEntry(acc, profile.accountId))
    .sort((a, b) => b.elo - a.elo || b.wins - a.wins);

  return merged.map((item, idx) => ({
    ...item,
    rank: idx + 1,
  }));
}

export function getGlobalTop100(profile: PlayerProfile, allAccounts: PlayerProfile[] = [profile]): LeaderboardEntry[] {
  return getAllRankedPlayers(profile, allAccounts).slice(0, 100);
}

export function getPerGameTop100(
  gameId: string,
  profile: PlayerProfile,
  allAccounts: PlayerProfile[] = [profile]
): LeaderboardEntry[] {
  const accounts = allAccounts.length > 0 ? allAccounts : [profile];

  const merged = accounts
    .map((acc) => {
      const stats = acc.gameStats[gameId] || createEmptyGameStats();
      const titleObj = TITLE_OPTIONS.find((t) => t.id === acc.customization.titleId) || TITLE_OPTIONS[0];
      const colorObj = NAME_COLOR_OPTIONS.find((c) => c.id === acc.customization.nameColorId) || NAME_COLOR_OPTIONS[0];

      const gameElo = Math.max(
        0,
        1000 + stats.wins * 22 - stats.losses * 12 + stats.draws * 4 + Math.min(20, stats.bestStreak * 3)
      );

      return {
        id: acc.accountId,
        isUser: acc.accountId === profile.accountId,
        displayName: acc.customization.displayName.trim() || 'Player',
        tag: acc.tag,
        avatar: acc.customization.avatar,
        customAvatarUrl: acc.customization.customAvatarUrl,
        frameId: acc.customization.frameId,
        titleLabel: titleObj.id === 'dev' ? '[DEV]' : titleObj.label,
        nameColorHex: colorObj.hex,
        nameColorClass: colorObj.cssClass,
        elo: gameElo,
        tier: getRankTier(gameElo),
        wins: stats.wins,
        losses: stats.losses,
        played: stats.played,
        winRate: stats.played > 0 ? Math.round((stats.wins / stats.played) * 100) : 0,
        bestStreak: stats.bestStreak,
      };
    })
    .sort((a, b) => b.elo - a.elo || b.wins - a.wins);

  return merged.slice(0, 100).map((item, idx) => ({
    ...item,
    rank: idx + 1,
  }));
}
