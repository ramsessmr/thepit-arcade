import { supabase } from './supabase';
import type { PlayerProfile } from './ranking';

export type PartyGameId = 'uno' | 'blackjack';

export interface PartyPlayer {
  id: string;
  displayName: string;
  tag: string;
  avatar: string;
  elo: number;
  ready: boolean;
}

export interface PartyLobbyRow {
  id: string;
  host_id: string;
  game_id: PartyGameId;
  status: 'lobby' | 'playing' | 'finished' | 'cancelled';
  invited_ids: string[];
  players: PartyPlayer[];
  state: Record<string, unknown>;
  version: number;
  winner_id: string | null;
  finish_reason: string | null;
  created_at: string;
  updated_at: string;
}

export function profileToPartyPlayer(profile: PlayerProfile, ready = false): PartyPlayer {
  return {
    id: profile.accountId,
    displayName: profile.customization.displayName,
    tag: profile.tag,
    avatar: profile.customization.avatar,
    elo: profile.elo,
    ready,
  };
}

export async function createPartyLobby(
  host: PlayerProfile,
  initialGame: PartyGameId = 'uno',
  initialInvitedIds: string[] = []
): Promise<PartyLobbyRow | null> {
  if (!supabase) return null;
  const hostPlayer = profileToPartyPlayer(host, true);
  const { data, error } = await supabase
    .from('party_lobbies')
    .insert({
      host_id: host.accountId,
      game_id: initialGame,
      status: 'lobby',
      invited_ids: initialInvitedIds,
      players: [hostPlayer],
      state: {},
      version: 0,
      updated_at: new Date().toISOString(),
    })
    .select('*')
    .single();
  if (error || !data) return null;
  return data as PartyLobbyRow;
}

export async function fetchPartyLobby(lobbyId: string): Promise<PartyLobbyRow | null> {
  if (!supabase) return null;
  const { data, error } = await supabase
    .from('party_lobbies')
    .select('*')
    .eq('id', lobbyId)
    .maybeSingle();
  if (error || !data) return null;
  return data as PartyLobbyRow;
}

export async function fetchIncomingPartyInvites(myId: string): Promise<PartyLobbyRow[]> {
  if (!supabase) return [];
  const cutoff = new Date(Date.now() - 20 * 60 * 1000).toISOString();
  const { data, error } = await supabase
    .from('party_lobbies')
    .select('*')
    .eq('status', 'lobby')
    .gte('updated_at', cutoff)
    .order('updated_at', { ascending: false })
    .limit(20);
  if (error || !data) return [];
  return (data as PartyLobbyRow[]).filter(
    (row) =>
      row.host_id !== myId &&
      Array.isArray(row.invited_ids) &&
      row.invited_ids.includes(myId) &&
      !row.players.some((p) => p.id === myId) &&
      row.players.length < 4
  );
}

export async function updatePartyLobby(
  lobbyId: string,
  patch: Partial<
    Pick<
      PartyLobbyRow,
      'game_id' | 'status' | 'invited_ids' | 'players' | 'state' | 'version' | 'winner_id' | 'finish_reason'
    >
  >
): Promise<PartyLobbyRow | null> {
  if (!supabase) return null;
  const { data, error } = await supabase
    .from('party_lobbies')
    .update({
      ...patch,
      updated_at: new Date().toISOString(),
    })
    .eq('id', lobbyId)
    .select('*')
    .single();
  if (error || !data) return null;
  return data as PartyLobbyRow;
}

export async function joinPartyLobby(
  lobbyId: string,
  player: PlayerProfile
): Promise<PartyLobbyRow | null> {
  const latest = await fetchPartyLobby(lobbyId);
  if (!latest || latest.status !== 'lobby') return null;
  if (latest.players.some((p) => p.id === player.accountId)) return latest;
  if (latest.players.length >= 4) return null;
  const nextPlayers = [...latest.players, profileToPartyPlayer(player, true)];
  const nextInvited = (latest.invited_ids || []).filter((id) => id !== player.accountId);
  return updatePartyLobby(lobbyId, {
    players: nextPlayers,
    invited_ids: nextInvited,
  });
}

export async function declinePartyInvite(lobbyId: string, myId: string): Promise<void> {
  const latest = await fetchPartyLobby(lobbyId);
  if (!latest) return;
  const nextInvited = (latest.invited_ids || []).filter((id) => id !== myId);
  await updatePartyLobby(lobbyId, { invited_ids: nextInvited });
}

export async function leavePartyLobby(lobbyId: string, myId: string): Promise<void> {
  const latest = await fetchPartyLobby(lobbyId);
  if (!latest) return;
  if (latest.host_id === myId) {
    await updatePartyLobby(lobbyId, { status: 'cancelled' });
    return;
  }
  const nextPlayers = latest.players.filter((p) => p.id !== myId);
  await updatePartyLobby(lobbyId, { players: nextPlayers });
}
