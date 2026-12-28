import { useCallback, useEffect, useRef, useState } from 'react';
import { supabase } from './supabase';
import { bgTicker } from './bgTimer';

export interface PvpContext {
  roomId: string;
  gameId: string;
  myId: string;
  opponentId: string;
  myName: string;
  opponentName: string;
  opponentTag: string;
  opponentElo: number;
  mySeat: 0 | 1;
  player1Id: string;
  player2Id: string;
  isBot?: boolean;
}

export interface PvpFinishInfo {
  winnerSeat: 0 | 1 | 'draw';
  reason: string;
}

export interface RemoteFinishEvent {
  winnerId: string | null;
  reason: string;
}

/**
 * Deterministic player seat assignment: lexicographically smaller user ID is Seat 0 (Host / White / P1),
 * larger user ID is Seat 1 (Guest / Black / P2). Both clients always agree on seats with zero ambiguity.
 */
export function buildPvpContext(params: {
  roomId: string;
  gameId: string;
  myId: string;
  myName: string;
  opponentId: string;
  opponentName: string;
  opponentTag: string;
  opponentElo: number;
  isBot?: boolean;
}): PvpContext {
  const isP1 = params.isBot ? true : params.myId <= params.opponentId;
  return {
    roomId: params.roomId,
    gameId: params.gameId,
    myId: params.myId,
    opponentId: params.opponentId,
    myName: params.myName,
    opponentName: params.opponentName,
    opponentTag: params.opponentTag,
    opponentElo: params.opponentElo,
    mySeat: isP1 ? 0 : 1,
    player1Id: isP1 ? params.myId : params.opponentId,
    player2Id: isP1 ? params.opponentId : params.myId,
    isBot: Boolean(params.isBot),
  };
}

export async function reportPvpForfeit(pvp: PvpContext, reason: string): Promise<void> {
  if (pvp.isBot || !supabase) return;
  await supabase
    .from('live_matches')
    .update({
      status: 'finished',
      winner_id: pvp.opponentId,
      finish_reason: reason,
      updated_at: new Date().toISOString(),
    })
    .eq('room_id', pvp.roomId)
    .eq('status', 'active');

  // Also broadcast immediate finish so opponent's screen ends instantaneously
  const ch = supabase.channel(`pvp:${pvp.roomId}`);
  await ch.send({
    type: 'broadcast',
    event: 'state',
    payload: {
      status: 'finished',
      winner_id: pvp.opponentId,
      finish_reason: reason,
    },
  });
  void supabase.removeChannel(ch);
}

export async function reportPvpOpponentAbandoned(pvp: PvpContext, reason: string): Promise<void> {
  if (pvp.isBot || !supabase) return;
  await supabase
    .from('live_matches')
    .update({
      status: 'finished',
      winner_id: pvp.myId,
      finish_reason: reason,
      updated_at: new Date().toISOString(),
    })
    .eq('room_id', pvp.roomId)
    .eq('status', 'active');
}

export interface PersistedMatchSession {
  gameId: string;
  roomId: string;
  opponent: {
    id: string;
    displayName: string;
    tag: string;
    elo: number;
  };
  isDaily: boolean;
  rematchCount: number;
  startedAt: number;
  isBot?: boolean;
  leftAt?: number;
}

const ACTIVE_MATCH_PREFIX = 'thepit_active_match_v1:';

export function saveActiveMatchSession(accountId: string, session: PersistedMatchSession): void {
  try {
    window.localStorage.setItem(`${ACTIVE_MATCH_PREFIX}${accountId}`, JSON.stringify(session));
  } catch {
    // Ignore storage quota issues
  }
}

export function loadActiveMatchSession(accountId: string): PersistedMatchSession | null {
  try {
    const raw = window.localStorage.getItem(`${ACTIVE_MATCH_PREFIX}${accountId}`);
    return raw ? (JSON.parse(raw) as PersistedMatchSession) : null;
  } catch {
    return null;
  }
}

export function clearActiveMatchSession(accountId: string): void {
  try {
    window.localStorage.removeItem(`${ACTIVE_MATCH_PREFIX}${accountId}`);
  } catch {
    // Ignore
  }
}

export async function checkLiveMatchStatus(
  roomId: string
): Promise<{ status: 'active' | 'finished' | 'missing'; winnerId: string | null; finishReason: string | null }> {
  if (!supabase) return { status: 'missing', winnerId: null, finishReason: null };
  const { data } = await supabase
    .from('live_matches')
    .select('status, winner_id, finish_reason')
    .eq('room_id', roomId)
    .maybeSingle();
  if (!data) return { status: 'missing', winnerId: null, finishReason: null };
  return {
    status: data.status === 'finished' ? 'finished' : 'active',
    winnerId: data.winner_id ?? null,
    finishReason: data.finish_reason ?? null,
  };
}

const DISCONNECT_AUTO_WIN_SEC = 10; // 10 seconds (synced with Leave reconnect window)

/**
 * Monitors opponent presence inside a live 1v1 match (detects Alt+F4 / tab close / network drop).
 * Gives a 3s debounce so normal page refreshes don't flicker, then counts down 10:00 until auto-win.
 */
export function useOpponentPresence(
  pvp: PvpContext,
  matchFinished: boolean,
  onOpponentAbandoned: () => void
): { opponentDisconnected: boolean; secondsLeft: number; reconnectedFlash: boolean } {
  const [disconnectedAt, setDisconnectedAt] = useState<number | null>(null);
  const [secondsLeft, setSecondsLeft] = useState<number>(DISCONNECT_AUTO_WIN_SEC);
  const [reconnectedFlash, setReconnectedFlash] = useState(false);

  const oppSeenRef = useRef(false);
  const debounceRef = useRef<number | null>(null);
  const flashTimerRef = useRef<number | null>(null);
  const abandonedFiredRef = useRef(false);
  const onAbandonedRef = useRef(onOpponentAbandoned);
  onAbandonedRef.current = onOpponentAbandoned;

  useEffect(() => {
    if (pvp.isBot || !supabase || matchFinished) {
      setDisconnectedAt(null);
      return;
    }

    oppSeenRef.current = false;
    abandonedFiredRef.current = false;
    setDisconnectedAt(null);
    setSecondsLeft(DISCONNECT_AUTO_WIN_SEC);

    const channel = supabase.channel(`presence:match:${pvp.roomId}`, {
      config: { presence: { key: pvp.myId }, broadcast: { self: false } },
    });

    const markOpponentOnline = () => {
      oppSeenRef.current = true;
      if (debounceRef.current) {
        window.clearTimeout(debounceRef.current);
        debounceRef.current = null;
      }
      setDisconnectedAt((prev) => {
        if (prev !== null) {
          setReconnectedFlash(true);
          if (flashTimerRef.current) window.clearTimeout(flashTimerRef.current);
          flashTimerRef.current = window.setTimeout(() => setReconnectedFlash(false), 3000);
        }
        return null;
      });
    };

    const scheduleOpponentOffline = () => {
      if (!oppSeenRef.current || debounceRef.current) return;
      const leftAt = Date.now();
      debounceRef.current = window.setTimeout(() => {
        debounceRef.current = null;
        setDisconnectedAt((prev) => prev ?? leftAt);
      }, 2200);
    };

    channel
      .on('presence', { event: 'sync' }, () => {
        const state = channel.presenceState();
        const keys = Object.keys(state);
        if (keys.includes(pvp.opponentId)) {
          markOpponentOnline();
        } else if (oppSeenRef.current) {
          scheduleOpponentOffline();
        }
      })
      .on('presence', { event: 'join' }, ({ key }) => {
        if (key === pvp.opponentId) markOpponentOnline();
      })
      .on('presence', { event: 'leave' }, ({ key }) => {
        if (key === pvp.opponentId) scheduleOpponentOffline();
      })
      .on('broadcast', { event: 'tab_closing' }, ({ payload }) => {
        if (payload?.userId === pvp.opponentId) {
          oppSeenRef.current = true;
          scheduleOpponentOffline();
        }
      })
      .subscribe(async (status) => {
        if (status === 'SUBSCRIBED') {
          await channel.track({ userId: pvp.myId, onlineAt: Date.now() });
        }
      });

    // If opponent never connects within 12s of match start, start tracking disconnect
    const initialGrace = window.setTimeout(() => {
      if (!oppSeenRef.current) {
        oppSeenRef.current = true;
        setDisconnectedAt((prev) => prev ?? Date.now());
      }
    }, 12000);

    const handleUnload = () => {
      void channel.send({
        type: 'broadcast',
        event: 'tab_closing',
        payload: { userId: pvp.myId },
      });
      void channel.untrack();
    };
    window.addEventListener('pagehide', handleUnload);
    window.addEventListener('beforeunload', handleUnload);

    return () => {
      window.clearTimeout(initialGrace);
      if (debounceRef.current) window.clearTimeout(debounceRef.current);
      if (flashTimerRef.current) window.clearTimeout(flashTimerRef.current);
      window.removeEventListener('pagehide', handleUnload);
      window.removeEventListener('beforeunload', handleUnload);
      if (supabase) void supabase.removeChannel(channel);
    };
  }, [pvp.roomId, pvp.myId, pvp.opponentId, pvp.isBot, matchFinished]);

  // Countdown tick while opponent is disconnected
  useEffect(() => {
    if (disconnectedAt === null || matchFinished) return;
    const tick = () => {
      const elapsed = Math.floor((Date.now() - disconnectedAt) / 1000);
      const rem = Math.max(0, DISCONNECT_AUTO_WIN_SEC - elapsed);
      setSecondsLeft(rem);
      if (rem <= 0 && !abandonedFiredRef.current) {
        abandonedFiredRef.current = true;
        const reason = `${pvp.opponentName} disconnected for 10 seconds — automatic victory!`;
        void reportPvpOpponentAbandoned(pvp, reason);
        onAbandonedRef.current();
      }
    };
    tick();
    const id = window.setInterval(tick, 1000);
    return () => window.clearInterval(id);
  }, [disconnectedAt, matchFinished, pvp]);

  return {
    opponentDisconnected: disconnectedAt !== null,
    secondsLeft,
    reconnectedFlash,
  };
}

export function usePvpState<T extends Record<string, unknown>>(
  pvp: PvpContext,
  createInitialState: () => T
) {
  const [state, setState] = useState<T | null>(null);
  const [remoteFinish, setRemoteFinish] = useState<RemoteFinishEvent | null>(null);
  const versionRef = useRef<number>(0);
  const channelRef = useRef<ReturnType<NonNullable<typeof supabase>['channel']> | null>(null);
  const initFactoryRef = useRef(createInitialState);
  initFactoryRef.current = createInitialState;

  useEffect(() => {
    // Local Bot Mode: run 100% locally in memory with zero Supabase roundtrips
    if (pvp.isBot) {
      versionRef.current = 1;
      setRemoteFinish(null);
      setState(initFactoryRef.current());
      return;
    }
    if (!supabase) return;
    let active = true;
    versionRef.current = 0;
    setState(null);
    setRemoteFinish(null);

    const applyIncoming = (row: {
      state?: unknown;
      version?: number;
      status?: string;
      winner_id?: string | null;
      finish_reason?: string | null;
    }) => {
      if (!active) return;
      const incomingVer = typeof row.version === 'number' ? row.version : 0;
      if (row.state && typeof row.state === 'object' && Object.keys(row.state as object).length > 0) {
        if (versionRef.current === 0 || incomingVer > versionRef.current) {
          versionRef.current = incomingVer;
          setState(row.state as T);
        }
      }
      if (row.status === 'finished') {
        setRemoteFinish({
          winnerId: row.winner_id ?? null,
          reason: row.finish_reason || 'Match finished.',
        });
      }
    };

    const bootstrap = async () => {
      if (!supabase) return;
      const { data: existing } = await supabase
        .from('live_matches')
        .select('*')
        .eq('room_id', pvp.roomId)
        .maybeSingle();

      if (!active) return;
      if (existing && existing.state && Object.keys(existing.state as object).length > 0) {
        applyIncoming(existing);
        return;
      }

      if (pvp.mySeat === 0) {
        const initial = initFactoryRef.current();
        const { data: created } = await supabase
          .from('live_matches')
          .upsert(
            {
              room_id: pvp.roomId,
              game_id: pvp.gameId,
              player1_id: pvp.player1Id,
              player2_id: pvp.player2Id,
              state: initial,
              version: 1,
              status: 'active',
              updated_at: new Date().toISOString(),
            },
            { onConflict: 'room_id' }
          )
          .select('*')
          .single();
        if (created && active) {
          applyIncoming(created);
        } else if (active) {
          versionRef.current = 1;
          setState(initial);
        }
      }
    };

    void bootstrap();

    const channel = supabase
      .channel(`pvp:${pvp.roomId}`, { config: { broadcast: { self: false } } })
      .on('broadcast', { event: 'state' }, ({ payload }) => {
        if (!payload) return;
        applyIncoming(payload as {
          state?: unknown;
          version?: number;
          status?: string;
          winner_id?: string | null;
          finish_reason?: string | null;
        });
      })
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'live_matches',
          filter: `room_id=eq.${pvp.roomId}`,
        },
        (payload) => {
          if (payload.new) {
            applyIncoming(payload.new as {
              state?: unknown;
              version?: number;
              status?: string;
              winner_id?: string | null;
              finish_reason?: string | null;
            });
          }
        }
      )
      .subscribe();

    channelRef.current = channel;

    const fetchLatestNow = async () => {
      if (!supabase || !active) return;
      const { data } = await supabase
        .from('live_matches')
        .select('state, version, status, winner_id, finish_reason')
        .eq('room_id', pvp.roomId)
        .maybeSingle();
      if (data && active) {
        applyIncoming(data);
      }
    };

    // Background-safe Web Worker poll every 2s (runs even when Alt+Tabbed / minimized!)
    let bgTickCount = 0;
    const unsubBg = bgTicker.subscribe(() => {
      bgTickCount++;
      if (bgTickCount % 2 === 0) void fetchLatestNow();
    });

    // Instant resync the millisecond user Alt+Tabs back into the game
    const handleVisibility = () => {
      if (!document.hidden) void fetchLatestNow();
    };
    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('focus', handleVisibility);

    return () => {
      active = false;
      unsubBg();
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('focus', handleVisibility);
      if (supabase && channelRef.current) {
        void supabase.removeChannel(channelRef.current);
      }
      channelRef.current = null;
    };
  }, [pvp.roomId, pvp.gameId, pvp.mySeat, pvp.player1Id, pvp.player2Id, pvp.isBot]);

  const commitState = useCallback(
    async (nextState: T, finish?: PvpFinishInfo) => {
      const nextVersion = versionRef.current + 1;
      versionRef.current = nextVersion;
      setState(nextState);

      if (pvp.isBot) {
        if (finish) {
          const winnerId =
            finish.winnerSeat === 0
              ? pvp.player1Id
              : finish.winnerSeat === 1
              ? pvp.player2Id
              : null;
          setRemoteFinish({ winnerId, reason: finish.reason });
        }
        return;
      }

      const winnerId =
        finish?.winnerSeat === 0
          ? pvp.player1Id
          : finish?.winnerSeat === 1
          ? pvp.player2Id
          : null;
      const status = finish ? 'finished' : 'active';

      const payload = {
        state: nextState,
        version: nextVersion,
        status,
        winner_id: winnerId,
        finish_reason: finish?.reason ?? null,
      };

      // Instant low-latency broadcast to opponent
      if (channelRef.current) {
        void channelRef.current.send({
          type: 'broadcast',
          event: 'state',
          payload,
        });
      }

      // Authoritative persist in Postgres
      if (supabase) {
        await supabase
          .from('live_matches')
          .update({
            ...payload,
            updated_at: new Date().toISOString(),
          })
          .eq('room_id', pvp.roomId);
      }
    },
    [pvp.roomId, pvp.player1Id, pvp.player2Id]
  );

  return {
    state,
    ready: state !== null,
    remoteFinish,
    commitState,
  };
}
