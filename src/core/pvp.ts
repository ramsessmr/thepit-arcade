import { useCallback, useEffect, useRef, useState } from 'react';
import { supabase } from './supabase';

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
        if (incomingVer >= versionRef.current) {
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

    // Lightweight safety poll every 1.8s (also bootstraps Seat 1 cleanly if Seat 0 took a moment)
    const poll = window.setInterval(async () => {
      if (!supabase || !active) return;
      const { data } = await supabase
        .from('live_matches')
        .select('state, version, status, winner_id, finish_reason')
        .eq('room_id', pvp.roomId)
        .maybeSingle();
      if (data && active) {
        applyIncoming(data);
      }
    }, 1800);

    return () => {
      active = false;
      window.clearInterval(poll);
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
