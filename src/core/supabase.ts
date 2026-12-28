import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import {
  createAccountProfile,
  createDefaultQuests,
  generatePlayerTag,
  getDefaultCosmetics,
  getDefaultCustomization,
  type PlayerProfile,
} from './ranking';

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const SUPABASE_ANON_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

export const isCloudEnabled = Boolean(SUPABASE_URL && SUPABASE_ANON_KEY);

export const supabase: SupabaseClient | null = isCloudEnabled
  ? createClient(SUPABASE_URL!, SUPABASE_ANON_KEY!)
  : null;

export interface CloudProfileRow {
  id: string;
  email: string;
  display_name: string;
  tag: string;
  role: 'player' | 'dev';
  is_banned: boolean;
  ban_reason: string | null;
  banned_until?: string | null;
  supporter_unlocked: boolean;
  elo: number;
  xp: number;
  level: number;
  total_played: number;
  total_wins: number;
  total_losses: number;
  total_draws: number;
  current_streak: number;
  best_win_streak: number;
  customization: Record<string, unknown>;
  cosmetics: Record<string, unknown>;
  game_stats: Record<string, unknown>;
  quests: unknown[];
  badges: string[];
  redeemed_codes: string[];
  history: unknown[];
  created_at?: string;
  updated_at?: string;
}

export function rowToPlayerProfile(row: CloudProfileRow, localFallback?: PlayerProfile): PlayerProfile {
  const base = createAccountProfile(row.display_name, 'email', row.email, row.id);
  const banActive =
    Boolean(row.is_banned) &&
    (!row.banned_until || new Date(row.banned_until).getTime() > Date.now());

  return {
    ...base,
    accountId: row.id,
    email: row.email,
    tag: row.tag || base.tag,
    role: row.role === 'dev' ? 'dev' : 'player',
    isBanned: banActive,
    banReason: banActive ? row.ban_reason || undefined : undefined,
    bannedUntil: banActive ? row.banned_until || null : null,
    supporterUnlocked: Boolean(row.supporter_unlocked),
    elo: typeof row.elo === 'number' ? row.elo : 1000,
    xp: typeof row.xp === 'number' ? row.xp : 0,
    level: typeof row.level === 'number' ? row.level : 1,
    totalPlayed: row.total_played || 0,
    totalWins: row.total_wins || 0,
    totalLosses: row.total_losses || 0,
    totalDraws: row.total_draws || 0,
    currentStreak: row.current_streak || 0,
    bestWinStreak: row.best_win_streak || 0,
    soundEnabled: localFallback ? localFallback.soundEnabled : true,
    soundVolume: localFallback ? localFallback.soundVolume : 0.75,
    turnTimerSec: localFallback ? localFallback.turnTimerSec : 0,
    friends: localFallback ? localFallback.friends : [],
    customization: {
      ...getDefaultCustomization(row.display_name),
      ...(row.customization as Partial<PlayerProfile['customization']>),
      displayName: row.display_name,
    },
    cosmetics: {
      ...getDefaultCosmetics(),
      ...(row.cosmetics as Partial<PlayerProfile['cosmetics']>),
    },
    gameStats: (row.game_stats as PlayerProfile['gameStats']) || {},
    quests:
      Array.isArray(row.quests) && row.quests.length > 0
        ? (row.quests as PlayerProfile['quests'])
        : createDefaultQuests(),
    badges: Array.isArray(row.badges) ? (row.badges as PlayerProfile['badges']) : [],
    redeemedCodes: Array.isArray(row.redeemed_codes) ? row.redeemed_codes : [],
    history: Array.isArray(row.history) ? (row.history as PlayerProfile['history']) : [],
  };
}

export async function signUpWithEmail(
  email: string,
  password: string,
  displayName: string,
  localProfile?: PlayerProfile
): Promise<{ ok: boolean; message: string; profile?: PlayerProfile }> {
  if (!supabase) return { ok: false, message: 'Cloud database is not configured.' };

  const cleanEmail = email.trim().toLowerCase();
  const cleanName = displayName.trim() || cleanEmail.split('@')[0] || 'Player';

  const redirectUrl =
    typeof window !== 'undefined' ? window.location.origin : 'https://thepit-arcade.vercel.app';

  const { data, error } = await supabase.auth.signUp({
    email: cleanEmail,
    password,
    options: {
      emailRedirectTo: redirectUrl,
      data: { display_name: cleanName },
    },
  });

  if (error) return { ok: false, message: error.message };
  const user = data.user;
  if (!user) return { ok: false, message: 'Sign-up failed. Please try again.' };

  const tag = localProfile?.tag || generatePlayerTag();
  const initialRow = {
    id: user.id,
    email: cleanEmail,
    display_name: cleanName,
    tag,
    elo: localProfile?.elo ?? 1000,
    xp: localProfile?.xp ?? 0,
    level: localProfile?.level ?? 1,
    total_played: localProfile?.totalPlayed ?? 0,
    total_wins: localProfile?.totalWins ?? 0,
    total_losses: localProfile?.totalLosses ?? 0,
    total_draws: localProfile?.totalDraws ?? 0,
    current_streak: localProfile?.currentStreak ?? 0,
    best_win_streak: localProfile?.bestWinStreak ?? 0,
    supporter_unlocked: localProfile?.supporterUnlocked ?? false,
    customization: {
      ...(localProfile?.customization || getDefaultCustomization(cleanName)),
      displayName: cleanName,
    },
    cosmetics: localProfile?.cosmetics || getDefaultCosmetics(),
    game_stats: localProfile?.gameStats || {},
    quests: localProfile?.quests || createDefaultQuests(),
    badges: localProfile?.badges || [],
    redeemed_codes: localProfile?.redeemedCodes || [],
    history: localProfile?.history || [],
  };

  if (data.session) {
    const { data: inserted, error: insertErr } = await supabase
      .from('profiles')
      .upsert(initialRow, { onConflict: 'id' })
      .select('*')
      .single();

    if (insertErr) {
      return { ok: false, message: `Account created, but profile sync failed: ${insertErr.message}` };
    }
    return {
      ok: true,
      message: 'Account created and signed in!',
      profile: rowToPlayerProfile(inserted as CloudProfileRow, localProfile),
    };
  }

  return {
    ok: true,
    message: 'Account created! Check your email to confirm your address, then sign in.',
  };
}

export async function signInWithEmail(
  email: string,
  password: string,
  localFallback?: PlayerProfile
): Promise<{ ok: boolean; message: string; profile?: PlayerProfile }> {
  if (!supabase) return { ok: false, message: 'Cloud database is not configured.' };

  const cleanEmail = email.trim().toLowerCase();
  const { data, error } = await supabase.auth.signInWithPassword({
    email: cleanEmail,
    password,
  });

  if (error) return { ok: false, message: error.message };
  const user = data.user;
  if (!user) return { ok: false, message: 'Sign-in failed.' };

  let { data: row, error: fetchErr } = await supabase
    .from('profiles')
    .select('*')
    .eq('id', user.id)
    .maybeSingle();

  if (fetchErr) return { ok: false, message: fetchErr.message };

  if (!row) {
    const fallbackName =
      (user.user_metadata?.display_name as string | undefined) ||
      cleanEmail.split('@')[0] ||
      'Player';
    const { data: created, error: createErr } = await supabase
      .from('profiles')
      .insert({
        id: user.id,
        email: cleanEmail,
        display_name: fallbackName,
        tag: generatePlayerTag(),
        customization: getDefaultCustomization(fallbackName),
        cosmetics: getDefaultCosmetics(),
        quests: createDefaultQuests(),
      })
      .select('*')
      .single();
    if (createErr) return { ok: false, message: createErr.message };
    row = created;
  }

  return {
    ok: true,
    message: 'Signed in to ThePit Cloud!',
    profile: rowToPlayerProfile(row as CloudProfileRow, localFallback),
  };
}

export async function fetchCurrentCloudSession(
  localFallback?: PlayerProfile
): Promise<PlayerProfile | null> {
  if (!supabase) return null;
  const { data } = await supabase.auth.getSession();
  const user = data.session?.user;
  if (!user) return null;

  const { data: row } = await supabase
    .from('profiles')
    .select('*')
    .eq('id', user.id)
    .maybeSingle();

  if (!row) return null;
  return rowToPlayerProfile(row as CloudProfileRow, localFallback);
}

export async function signOutCloud(): Promise<void> {
  if (!supabase) return;
  await supabase.auth.signOut();
}

export async function syncProfileToCloud(profile: PlayerProfile): Promise<void> {
  if (!supabase || profile.authProvider !== 'email') return;
  const { data } = await supabase.auth.getSession();
  if (!data.session?.user || data.session.user.id !== profile.accountId) return;

  await supabase
    .from('profiles')
    .update({
      display_name: profile.customization.displayName.trim() || 'Player',
      tag: profile.tag,
      supporter_unlocked: profile.supporterUnlocked,
      elo: profile.elo,
      xp: profile.xp,
      level: profile.level,
      total_played: profile.totalPlayed,
      total_wins: profile.totalWins,
      total_losses: profile.totalLosses,
      total_draws: profile.totalDraws,
      current_streak: profile.currentStreak,
      best_win_streak: profile.bestWinStreak,
      customization: profile.customization,
      cosmetics: profile.cosmetics,
      game_stats: profile.gameStats,
      quests: profile.quests,
      badges: profile.badges,
      redeemed_codes: profile.redeemedCodes,
      history: profile.history,
    })
    .eq('id', profile.accountId);
}

export async function claimCloudDevRole(secretCode: string): Promise<boolean> {
  if (!supabase) return false;
  const { data, error } = await supabase.rpc('claim_dev_role', { secret_code: secretCode });
  return !error && Boolean(data);
}

export async function fetchCloudLeaderboard(): Promise<PlayerProfile[]> {
  if (!supabase) return [];
  const { data, error } = await supabase
    .from('profiles')
    .select('*')
    .eq('is_banned', false)
    .order('elo', { ascending: false })
    .limit(1000);
  if (error || !data) return [];
  return (data as CloudProfileRow[]).map((r) => rowToPlayerProfile(r));
}

export async function fetchBlockedUserIds(userId: string): Promise<string[]> {
  if (!supabase) return [];
  const { data, error } = await supabase
    .from('blocked_users')
    .select('blocked_id')
    .eq('blocker_id', userId);
  if (error || !data) return [];
  return data.map((r) => r.blocked_id as string);
}

export async function blockCloudUser(
  blockerId: string,
  blockedId: string
): Promise<{ ok: boolean; error?: string }> {
  if (!supabase) return { ok: false, error: 'Not configured' };
  const { error } = await supabase
    .from('blocked_users')
    .upsert({ blocker_id: blockerId, blocked_id: blockedId }, { onConflict: 'blocker_id,blocked_id' });
  if (error) return { ok: false, error: error.message };
  // Also remove any existing friend request or friendship between the two
  await supabase
    .from('friend_requests')
    .delete()
    .or(
      `and(sender_id.eq.${blockerId},receiver_id.eq.${blockedId}),and(sender_id.eq.${blockedId},receiver_id.eq.${blockerId})`
    );
  return { ok: true };
}

export async function unblockCloudUser(
  blockerId: string,
  blockedId: string
): Promise<{ ok: boolean; error?: string }> {
  if (!supabase) return { ok: false, error: 'Not configured' };
  const { error } = await supabase
    .from('blocked_users')
    .delete()
    .eq('blocker_id', blockerId)
    .eq('blocked_id', blockedId);
  return error ? { ok: false, error: error.message } : { ok: true };
}

export async function searchCloudPlayers(query: string): Promise<CloudProfileRow[]> {
  if (!supabase) return [];
  const q = query.trim();
  let req = supabase
    .from('profiles')
    .select('*')
    .order('elo', { ascending: false })
    .limit(50);

  if (q) {
    const escaped = q.replace(/[%_,]/g, '');
    req = req.or(`display_name.ilike.%${escaped}%,tag.ilike.%${escaped}%,email.ilike.%${escaped}%`);
  }

  const { data, error } = await req;
  if (error || !data) return [];
  return data as CloudProfileRow[];
}

export async function adminUpdateCloudPlayer(
  targetId: string,
  patch: {
    isBanned?: boolean;
    banReason?: string | null;
    bannedUntil?: string | null;
    supporterUnlocked?: boolean;
    role?: 'player' | 'dev';
    elo?: number;
    level?: number;
    xp?: number;
    addXp?: number;
    grantTitleId?: string;
  }
): Promise<{ ok: boolean; row?: CloudProfileRow; error?: string }> {
  if (!supabase) return { ok: false, error: 'Cloud database not configured.' };
  const { data, error } = await supabase.rpc('admin_update_player', {
    target_id: targetId,
    p_is_banned: patch.isBanned ?? null,
    p_ban_reason: patch.banReason ?? null,
    p_banned_until: patch.bannedUntil ?? null,
    p_supporter_unlocked: patch.supporterUnlocked ?? null,
    p_role: patch.role ?? null,
    p_elo: patch.elo ?? null,
    p_level: patch.level ?? null,
    p_xp: patch.xp ?? null,
    p_add_xp: patch.addXp ?? null,
    p_grant_title_id: patch.grantTitleId ?? null,
  });

  if (error) return { ok: false, error: error.message };
  return { ok: true, row: data as CloudProfileRow };
}

export interface CloudFriendRequestItem {
  requestId: string;
  direction: 'incoming' | 'outgoing' | 'accepted';
  status: 'pending' | 'accepted' | 'denied';
  otherPlayer: {
    id: string;
    displayName: string;
    tag: string;
    avatar: string;
    customAvatarUrl?: string;
    frameId: string;
    nameColorId: string;
    elo: number;
    lastSeenAt: string | null;
    currentGameTitle: string | null;
    matchStartedAt: string | null;
  };
}

export async function updateCloudPresence(
  userId: string,
  currentGameTitle: string | null,
  matchStartedAtIso: string | null
): Promise<void> {
  if (!supabase) return;
  await supabase
    .from('profiles')
    .update({
      last_seen_at: new Date().toISOString(),
      current_game_title: currentGameTitle,
      match_started_at: matchStartedAtIso,
    })
    .eq('id', userId);
}

export async function setCloudOffline(userId: string): Promise<void> {
  if (!supabase) return;
  const past = new Date(Date.now() - 5 * 60 * 1000).toISOString();
  await supabase
    .from('profiles')
    .update({
      last_seen_at: past,
      current_game_title: null,
      match_started_at: null,
    })
    .eq('id', userId);
}

export async function fetchCloudFriendsAndRequests(userId: string): Promise<{
  accepted: CloudFriendRequestItem[];
  incoming: CloudFriendRequestItem[];
  outgoing: CloudFriendRequestItem[];
}> {
  if (!supabase) return { accepted: [], incoming: [], outgoing: [] };

  const { data: reqs, error } = await supabase
    .from('friend_requests')
    .select('*')
    .or(`sender_id.eq.${userId},receiver_id.eq.${userId}`)
    .neq('status', 'denied')
    .order('created_at', { ascending: false });

  if (error || !reqs || reqs.length === 0) {
    return { accepted: [], incoming: [], outgoing: [] };
  }

  const otherIds = Array.from(
    new Set(reqs.map((r) => (r.sender_id === userId ? r.receiver_id : r.sender_id)))
  );

  const { data: profiles } = await supabase
    .from('profiles')
    .select('id, display_name, tag, elo, customization, last_seen_at, current_game_title, match_started_at')
    .in('id', otherIds);

  const byId = new Map<string, Record<string, unknown>>();
  for (const p of profiles || []) byId.set(p.id as string, p as Record<string, unknown>);

  const accepted: CloudFriendRequestItem[] = [];
  const incoming: CloudFriendRequestItem[] = [];
  const outgoing: CloudFriendRequestItem[] = [];

  for (const r of reqs) {
    const otherId = r.sender_id === userId ? r.receiver_id : r.sender_id;
    const prof = byId.get(otherId);
    if (!prof) continue;
    const cust = (prof.customization || {}) as Record<string, string>;
    const item: CloudFriendRequestItem = {
      requestId: r.id,
      status: r.status,
      direction:
        r.status === 'accepted'
          ? 'accepted'
          : r.receiver_id === userId
          ? 'incoming'
          : 'outgoing',
      otherPlayer: {
        id: otherId,
        displayName: (prof.display_name as string) || 'Player',
        tag: (prof.tag as string) || '#0000',
        avatar: cust.avatar || 'TP',
        customAvatarUrl: cust.customAvatarUrl,
        frameId: cust.frameId || 'minimal',
        nameColorId: cust.nameColorId || 'ink',
        elo: typeof prof.elo === 'number' ? prof.elo : 1000,
        lastSeenAt: (prof.last_seen_at as string | null) ?? null,
        currentGameTitle: (prof.current_game_title as string | null) ?? null,
        matchStartedAt: (prof.match_started_at as string | null) ?? null,
      },
    };
    if (item.direction === 'accepted') accepted.push(item);
    else if (item.direction === 'incoming') incoming.push(item);
    else outgoing.push(item);
  }

  return { accepted, incoming, outgoing };
}

export async function sendCloudFriendRequest(
  senderId: string,
  rawQuery: string
): Promise<{ ok: boolean; message: string }> {
  if (!supabase) return { ok: false, message: 'Cloud database is not configured.' };
  const q = rawQuery.trim();
  if (!q) return { ok: false, message: 'Enter a registered player name or #TAG.' };

  // Escape SQL LIKE wildcards so users can never match random accounts with % or _
  const sanitizeExact = (s: string) => s.replace(/[%_\\]/g, '').trim();

  let nameQuery = sanitizeExact(q);
  let tagQuery = '';
  if (q.includes('#')) {
    const parts = q.split('#');
    nameQuery = sanitizeExact(parts[0]);
    const rawTag = sanitizeExact(parts[1] || '').toUpperCase();
    tagQuery = rawTag ? `#${rawTag}` : '';
  }

  if (!nameQuery && !tagQuery) {
    return { ok: false, message: 'Enter a valid player name or #TAG.' };
  }

  let req = supabase
    .from('profiles')
    .select('id, display_name, tag')
    .eq('is_banned', false)
    .limit(5);

  if (tagQuery && nameQuery) {
    req = req.ilike('display_name', nameQuery).ilike('tag', tagQuery);
  } else if (tagQuery) {
    req = req.ilike('tag', tagQuery);
  } else {
    req = req.ilike('display_name', nameQuery);
  }

  const { data: matches, error: findErr } = await req;
  if (findErr) return { ok: false, message: findErr.message };
  if (!matches || matches.length === 0) {
    return {
      ok: false,
      message: `No registered player found in ThePit database for "${q}".`,
    };
  }

  const target = matches.find((m) => m.id !== senderId);
  if (!target) {
    return { ok: false, message: "You can't send a friend request to yourself." };
  }

  // Check existing relationship in either direction
  const { data: existing } = await supabase
    .from('friend_requests')
    .select('id, sender_id, receiver_id, status')
    .or(
      `and(sender_id.eq.${senderId},receiver_id.eq.${target.id}),and(sender_id.eq.${target.id},receiver_id.eq.${senderId})`
    );

  if (existing && existing.length > 0) {
    const rel = existing[0];
    if (rel.status === 'accepted') {
      return {
        ok: false,
        message: `You are already friends with ${target.display_name}${target.tag}.`,
      };
    }
    if (rel.status === 'pending') {
      if (rel.sender_id === senderId) {
        return {
          ok: false,
          message: `Friend request already pending for ${target.display_name}${target.tag}.`,
        };
      }
      return {
        ok: false,
        message: `${target.display_name}${target.tag} already sent you a request — accept it in Incoming Requests below!`,
      };
    }
    // If previously denied, remove old denied row so a fresh request can be sent
    if (rel.status === 'denied') {
      await supabase.from('friend_requests').delete().eq('id', rel.id);
    }
  }

  const { error: insertErr } = await supabase.from('friend_requests').insert({
    sender_id: senderId,
    receiver_id: target.id,
    status: 'pending',
  });

  if (insertErr) {
    if (insertErr.code === '23505') {
      return {
        ok: false,
        message: `A request or friendship with ${target.display_name}${target.tag} already exists.`,
      };
    }
    return { ok: false, message: insertErr.message };
  }

  return {
    ok: true,
    message: `Verified in database — friend request sent to ${target.display_name}${target.tag}!`,
  };
}

export interface MatchmakingOpponent {
  id: string;
  displayName: string;
  tag: string;
  elo: number;
}

export interface MatchmakingJoinResult {
  ok: boolean;
  matched: boolean;
  queueId?: string;
  roomId?: string;
  matchedGameId?: string;
  opponent?: MatchmakingOpponent;
  error?: string;
}

export async function joinMatchmakingQueue(gameId = 'any'): Promise<MatchmakingJoinResult> {
  if (!supabase) return { ok: false, matched: false, error: 'Cloud database not configured.' };
  const { data, error } = await supabase.rpc('find_or_join_matchmaking', {
    p_game_id: gameId,
  });
  if (error || !data) {
    return { ok: false, matched: false, error: error?.message || 'Matchmaking error.' };
  }
  const res = data as Record<string, unknown>;
  return {
    ok: Boolean(res.ok),
    matched: Boolean(res.matched),
    queueId: res.queueId as string | undefined,
    roomId: res.roomId as string | undefined,
    matchedGameId: res.matchedGameId as string | undefined,
    opponent: res.opponent as MatchmakingOpponent | undefined,
    error: res.error as string | undefined,
  };
}

export async function pollMatchmakingQueue(queueId: string): Promise<MatchmakingJoinResult> {
  if (!supabase) return { ok: false, matched: false, error: 'Cloud database not configured.' };
  const { data, error } = await supabase.rpc('poll_matchmaking_queue', {
    p_queue_id: queueId,
  });
  if (error || !data) {
    return { ok: false, matched: false, error: error?.message || 'Poll failed.' };
  }
  const res = data as Record<string, unknown>;
  return {
    ok: Boolean(res.ok),
    matched: Boolean(res.matched),
    roomId: res.roomId as string | undefined,
    matchedGameId: res.matchedGameId as string | undefined,
    opponent: res.opponent as MatchmakingOpponent | undefined,
    error: res.error as string | undefined,
  };
}

export async function cancelMatchmakingQueue(queueId: string): Promise<void> {
  if (!supabase || !queueId) return;
  await supabase
    .from('matchmaking_queue')
    .update({ status: 'cancelled', updated_at: new Date().toISOString() })
    .eq('id', queueId)
    .eq('status', 'searching');
}

export interface DuelParticipantInfo {
  id: string;
  displayName: string;
  tag: string;
  elo: number;
  avatar: string;
  frameId: string;
  nameColorId: string;
}

export interface CloudDuelInvite {
  id: string;
  senderId: string;
  receiverId: string;
  mode: 'single' | 'bo3' | 'draft' | 'blind';
  senderGameId: string;
  receiverGameId: string | null;
  finalGames: string[];
  senderReady: boolean;
  receiverReady: boolean;
  status: 'pending' | 'lobby' | 'started' | 'declined' | 'cancelled';
  createdAt: string;
  sender?: DuelParticipantInfo;
  receiver?: DuelParticipantInfo;
}

async function hydrateDuelInvites(rows: Record<string, unknown>[]): Promise<CloudDuelInvite[]> {
  if (!supabase || rows.length === 0) return [];
  const ids = Array.from(
    new Set(rows.flatMap((r) => [r.sender_id as string, r.receiver_id as string]))
  );
  const { data: profiles } = await supabase
    .from('profiles')
    .select('id, display_name, tag, elo, customization')
    .in('id', ids);

  const byId = new Map<string, DuelParticipantInfo>();
  for (const p of profiles || []) {
    const cust = ((p.customization as Record<string, string>) || {});
    byId.set(p.id as string, {
      id: p.id as string,
      displayName: (p.display_name as string) || 'Player',
      tag: (p.tag as string) || '#0000',
      elo: typeof p.elo === 'number' ? p.elo : 1000,
      avatar: cust.avatar || 'TP',
      frameId: cust.frameId || 'minimal',
      nameColorId: cust.nameColorId || 'ink',
    });
  }

  return rows.map((r) => ({
    id: r.id as string,
    senderId: r.sender_id as string,
    receiverId: r.receiver_id as string,
    mode: r.mode as CloudDuelInvite['mode'],
    senderGameId: r.sender_game_id as string,
    receiverGameId: (r.receiver_game_id as string | null) ?? null,
    finalGames: Array.isArray(r.final_games) ? (r.final_games as string[]) : [],
    senderReady: Boolean(r.sender_ready),
    receiverReady: Boolean(r.receiver_ready),
    status: r.status as CloudDuelInvite['status'],
    createdAt: r.created_at as string,
    sender: byId.get(r.sender_id as string),
    receiver: byId.get(r.receiver_id as string),
  }));
}

export async function createCloudDuelInvite(
  senderId: string,
  receiverId: string,
  mode: 'single' | 'bo3' | 'draft' | 'blind',
  senderGameId: string
): Promise<{ ok: boolean; invite?: CloudDuelInvite; error?: string }> {
  if (!supabase) return { ok: false, error: 'Cloud database not configured.' };

  // Cancel any stale pending/lobby invites from this sender to this receiver
  await supabase
    .from('duel_invites')
    .update({ status: 'cancelled', updated_at: new Date().toISOString() })
    .eq('sender_id', senderId)
    .eq('receiver_id', receiverId)
    .in('status', ['pending', 'lobby']);

  const { data, error } = await supabase
    .from('duel_invites')
    .insert({
      sender_id: senderId,
      receiver_id: receiverId,
      mode,
      sender_game_id: senderGameId,
      status: 'pending',
    })
    .select('*')
    .single();

  if (error || !data) return { ok: false, error: error?.message || 'Failed to send duel invite.' };
  const hydrated = await hydrateDuelInvites([data as Record<string, unknown>]);
  return { ok: true, invite: hydrated[0] };
}

export async function fetchPendingIncomingDuels(userId: string): Promise<CloudDuelInvite[]> {
  if (!supabase) return [];
  const cutoff = new Date(Date.now() - 10 * 60 * 1000).toISOString();
  const { data, error } = await supabase
    .from('duel_invites')
    .select('*')
    .eq('receiver_id', userId)
    .eq('status', 'pending')
    .gte('created_at', cutoff)
    .order('created_at', { ascending: false })
    .limit(5);

  if (error || !data) return [];
  return hydrateDuelInvites(data as Record<string, unknown>[]);
}

export async function fetchCloudDuelInviteById(inviteId: string): Promise<CloudDuelInvite | null> {
  if (!supabase) return null;
  const { data, error } = await supabase
    .from('duel_invites')
    .select('*')
    .eq('id', inviteId)
    .maybeSingle();

  if (error || !data) return null;
  const hydrated = await hydrateDuelInvites([data as Record<string, unknown>]);
  return hydrated[0] || null;
}

export async function updateCloudDuelInvite(
  inviteId: string,
  patch: {
    status?: CloudDuelInvite['status'];
    senderGameId?: string;
    receiverGameId?: string | null;
    senderReady?: boolean;
    receiverReady?: boolean;
    finalGames?: string[];
  }
): Promise<{ ok: boolean; error?: string }> {
  if (!supabase) return { ok: false, error: 'Not configured' };
  const body: Record<string, unknown> = { updated_at: new Date().toISOString() };
  if (patch.status !== undefined) body.status = patch.status;
  if (patch.senderGameId !== undefined) body.sender_game_id = patch.senderGameId;
  if (patch.receiverGameId !== undefined) body.receiver_game_id = patch.receiverGameId;
  if (patch.senderReady !== undefined) body.sender_ready = patch.senderReady;
  if (patch.receiverReady !== undefined) body.receiver_ready = patch.receiverReady;
  if (patch.finalGames !== undefined) body.final_games = patch.finalGames;

  const { error } = await supabase.from('duel_invites').update(body).eq('id', inviteId);
  return error ? { ok: false, error: error.message } : { ok: true };
}

export async function respondCloudFriendRequest(
  requestId: string,
  status: 'accepted' | 'denied'
): Promise<{ ok: boolean; error?: string }> {
  if (!supabase) return { ok: false, error: 'Not configured' };
  const { error } = await supabase
    .from('friend_requests')
    .update({ status, updated_at: new Date().toISOString() })
    .eq('id', requestId);
  return error ? { ok: false, error: error.message } : { ok: true };
}

export async function deleteCloudFriendRequest(requestId: string): Promise<{ ok: boolean }> {
  if (!supabase) return { ok: false };
  const { error } = await supabase.from('friend_requests').delete().eq('id', requestId);
  return { ok: !error };
}
