import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import {
  MultiplayerClient,
  type ClientAction,
  type ClientMessage,
  type MultiplayerConnectionStatus,
  type MultiplayerEvent,
  type MultiplayerPhase,
  type MultiplayerState,
  type ServerMessage,
} from '../lib/multiplayer';

export interface LobbyPlayer {
  readonly seat: number;
  readonly name: string;
  readonly ready: boolean;
  readonly isHost: boolean;
  readonly connected: boolean;
}

const SPECTATOR_KEY_PREFIX = 'jokers-table:spectator:';

function readSpectatorFlag(code: string): boolean {
  try {
    return window.sessionStorage.getItem(`${SPECTATOR_KEY_PREFIX}${code}`) === '1';
  } catch {
    return false;
  }
}

function writeSpectatorFlag(code: string, spectator: boolean): void {
  try {
    if (spectator) window.sessionStorage.setItem(`${SPECTATOR_KEY_PREFIX}${code}`, '1');
    else window.sessionStorage.removeItem(`${SPECTATOR_KEY_PREFIX}${code}`);
  } catch {
    // Storage can be unavailable; spectator state still works for this session.
  }
}

type MultiplayerContextValue = {
  client: MultiplayerClient | null;
  status: MultiplayerConnectionStatus;
  phase: MultiplayerPhase;
  error: string | null;
  /** The viewer's seat, or -1 for a spectator. Null before admission. */
  seat: number | null;
  isHost: boolean;
  spectator: boolean;
  /** Latest redacted snapshot from the server (null until the game starts). */
  state: MultiplayerState | null;
  /** Lobby roster learned from WELCOME / PLAYER_JOINED / READY / PLAYER_LEFT. */
  players: readonly LobbyPlayer[];
  /** Redacted v2 events seen this session, newest last (bounded). */
  events: readonly MultiplayerEvent[];
  createRoom: (name: string, seats?: number) => Promise<string>;
  joinRoom: (code: string, name: string) => Promise<void>;
  watchRoom: (code: string, name: string) => Promise<void>;
  /** Reconnects a refreshed tab: reclaims the seat or re-enters as spectator. */
  resume: (code: string, name: string) => Promise<void>;
  send: (message: ClientMessage) => void;
  /** Sends a game-action intent with the current authoritative version. */
  act: (action: ClientAction) => void;
  close: () => void;
};

const MultiplayerContext = createContext<MultiplayerContextValue | null>(null);

/** The server promotes the lowest occupied seat when a host leaves. */
function withHost(players: readonly LobbyPlayer[]): readonly LobbyPlayer[] {
  const hostSeat = players.reduce<number | null>(
    (lowest, player) => (lowest === null || player.seat < lowest ? player.seat : lowest),
    null,
  );
  return players
    .map((player) => ({ ...player, isHost: player.seat === hostSeat }))
    .sort((a, b) => a.seat - b.seat);
}

function upsertPlayer(players: readonly LobbyPlayer[], next: LobbyPlayer): readonly LobbyPlayer[] {
  const existing = players.find((player) => player.seat === next.seat);
  if (!existing) return withHost([...players, next]);
  return withHost(
    players.map((player) =>
      player.seat === next.seat
        ? {
            ...player,
            name: next.name || player.name,
            ready: next.ready,
            connected: next.connected,
          }
        : player,
    ),
  );
}

const MAX_EVENTS = 40;

export function MultiplayerProvider({ children }: { children: ReactNode }) {
  const clientRef = useRef<MultiplayerClient | null>(null);
  const [client, setClient] = useState<MultiplayerClient | null>(null);
  const [status, setStatus] = useState<MultiplayerConnectionStatus>('idle');
  const [phase, setPhase] = useState<MultiplayerPhase>('lobby');
  const [error, setError] = useState<string | null>(null);
  const [seat, setSeat] = useState<number | null>(null);
  const [spectator, setSpectator] = useState(false);
  const [state, setState] = useState<MultiplayerState | null>(null);
  const [players, setPlayers] = useState<readonly LobbyPlayer[]>([]);
  const [events, setEvents] = useState<readonly MultiplayerEvent[]>([]);

  // Host = the lowest occupied seat (the server promotes on departure). Deriving
  // it from the roster keeps every client in step without a host message.
  const seated = seat !== null && seat >= 0;
  const hostSeat = players.find((player) => player.isHost)?.seat ?? null;
  const isHost = seated && hostSeat === seat;

  const handleMessage = useCallback((message: ServerMessage) => {
    switch (message.type) {
      case 'WELCOME': {
        setSeat(message.seat);
        setSpectator(message.spectator);
        setError(null);
        if (!message.spectator && message.seat >= 0) {
          const ownName = clientRef.current?.currentPlayerName ?? 'You';
          setPlayers((current) =>
            upsertPlayer(current, {
              seat: message.seat,
              name: ownName,
              ready: current.find((player) => player.seat === message.seat)?.ready ?? false,
              isHost: message.isHost,
              connected: true,
            }),
          );
        }
        break;
      }
      case 'PLAYER_JOINED':
        setPlayers((current) =>
          upsertPlayer(current, {
            seat: message.seat,
            name: message.name,
            ready: current.find((player) => player.seat === message.seat)?.ready ?? false,
            isHost: false,
            connected: true,
          }),
        );
        break;
      case 'PLAYER_LEFT':
        setPlayers((current) =>
          withHost(current.filter((player) => player.seat !== message.seat)),
        );
        break;
      case 'PRESENCE':
        setPlayers((current) =>
          current.some((player) => player.seat === message.seat)
            ? current.map((player) =>
                player.seat === message.seat
                  ? { ...player, connected: message.connected }
                  : player,
              )
            : withHost([
                ...current,
                {
                  seat: message.seat,
                  name: `Seat ${message.seat + 1}`,
                  ready: false,
                  isHost: false,
                  connected: message.connected,
                },
              ]),
        );
        break;
      case 'READY':
        setPlayers((current) =>
          current.some((player) => player.seat === message.seat)
            ? current.map((player) =>
                player.seat === message.seat ? { ...player, ready: message.ready } : player,
              )
            : withHost([
                ...current,
                {
                  seat: message.seat,
                  name: `Seat ${message.seat + 1}`,
                  ready: message.ready,
                  isHost: false,
                  connected: true,
                },
              ]),
        );
        break;
      case 'STATE':
        setState(message.state);
        setError(null);
        setPhase(message.state.phase === 'GAME_OVER' ? 'finished' : 'playing');
        break;
      case 'GAME_OVER':
        setState(message.state);
        setError(null);
        setPhase('finished');
        break;
      case 'EVENT':
        setEvents((current) => [...current, message.event].slice(-MAX_EVENTS));
        break;
      case 'ERROR':
        // A stale intent lost a race with a newer broadcast. The next STATE
        // already carries the authoritative table, so this is not user-facing.
        if (message.code !== 'STALE_STATE') setError(message.message);
        break;
      default:
        break;
    }
  }, []);

  useEffect(() => {
    const multiplayerClient = new MultiplayerClient({
      url: (code) => `${window.location.protocol}//${window.location.host}/api/rooms/${code}`,
      onMessage: handleMessage,
      onStatusChange: (nextStatus) => setStatus(nextStatus),
    });
    clientRef.current = multiplayerClient;
    setClient(multiplayerClient);

    return () => {
      multiplayerClient.close();
      clientRef.current = null;
      setClient(null);
    };
  }, [handleMessage]);

  const resetForRoom = useCallback(() => {
    setPlayers([]);
    setState(null);
    setEvents([]);
    setError(null);
    setPhase('lobby');
  }, []);

  const createRoom = useCallback(
    async (name: string, seats = 8) => {
      const multiplayerClient = clientRef.current;
      if (!multiplayerClient) {
        throw new Error('Multiplayer provider is not ready');
      }
      resetForRoom();
      const code = await multiplayerClient.createRoom(name, seats);
      writeSpectatorFlag(code, false);
      setPhase('lobby');
      setError(null);
      return code;
    },
    [resetForRoom],
  );

  const joinRoom = useCallback(
    async (code: string, name: string) => {
      const multiplayerClient = clientRef.current;
      if (!multiplayerClient) {
        throw new Error('Multiplayer provider is not ready');
      }
      resetForRoom();
      await multiplayerClient.connect(code, name);
      writeSpectatorFlag(code, false);
      setPhase('lobby');
      setError(null);
    },
    [resetForRoom],
  );

  const watchRoom = useCallback(
    async (code: string, name: string) => {
      const multiplayerClient = clientRef.current;
      if (!multiplayerClient) {
        throw new Error('Multiplayer provider is not ready');
      }
      resetForRoom();
      await multiplayerClient.connect(code, name, undefined, { spectator: true });
      writeSpectatorFlag(code, true);
      setPhase('lobby');
      setError(null);
    },
    [resetForRoom],
  );

  const resume = useCallback(async (code: string, name: string) => {
    const multiplayerClient = clientRef.current;
    if (!multiplayerClient) {
      throw new Error('Multiplayer provider is not ready');
    }
    if (multiplayerClient.status !== 'idle') return;
    await multiplayerClient.connect(code, name, undefined, {
      spectator: readSpectatorFlag(code),
    });
  }, []);

  const send = useCallback((message: ClientMessage) => {
    clientRef.current?.send(message);
  }, []);

  const act = useCallback(
    (action: ClientAction) => {
      const version = state?.version;
      if (version === undefined) return;
      clientRef.current?.send({
        type: 'ACTION',
        requestId: globalThis.crypto?.randomUUID?.() ?? `act-${Date.now()}-${Math.random()}`,
        version,
        action,
      });
    },
    [state?.version],
  );

  const close = useCallback(() => {
    clientRef.current?.close();
  }, []);

  const value = useMemo(
    () => ({
      client,
      status,
      phase,
      error,
      seat,
      isHost,
      spectator,
      state,
      players,
      events,
      createRoom,
      joinRoom,
      watchRoom,
      resume,
      send,
      act,
      close,
    }),
    [
      client,
      status,
      phase,
      error,
      seat,
      isHost,
      spectator,
      state,
      players,
      events,
      createRoom,
      joinRoom,
      watchRoom,
      resume,
      send,
      act,
      close,
    ],
  );

  return <MultiplayerContext.Provider value={value}>{children}</MultiplayerContext.Provider>;
}

export function useMultiplayer(): MultiplayerContextValue {
  const value = useContext(MultiplayerContext);
  if (!value) throw new Error('useMultiplayer must be used inside MultiplayerProvider');
  return value;
}
