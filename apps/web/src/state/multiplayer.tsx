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
  type MultiplayerPhase,
  type MultiplayerState,
  type ServerMessage,
} from '../lib/multiplayer';

export interface LobbyPlayer {
  readonly seat: number;
  readonly name: string;
  readonly ready: boolean;
  readonly isHost: boolean;
}

type MultiplayerContextValue = {
  client: MultiplayerClient | null;
  status: MultiplayerConnectionStatus;
  phase: MultiplayerPhase;
  error: string | null;
  seat: number | null;
  isHost: boolean;
  /** Latest redacted snapshot from the server (null until the game starts). */
  state: MultiplayerState | null;
  /** Lobby roster learned from WELCOME / PLAYER_JOINED / READY / PLAYER_LEFT. */
  players: readonly LobbyPlayer[];
  createRoom: (name: string, seats?: number) => Promise<string>;
  joinRoom: (code: string, name: string) => Promise<void>;
  send: (message: ClientMessage) => void;
  /** Sends a game-action intent with a fresh idempotency key. */
  act: (action: ClientAction) => void;
  close: () => void;
};

const MultiplayerContext = createContext<MultiplayerContextValue | null>(null);

function upsertPlayer(
  players: readonly LobbyPlayer[],
  next: LobbyPlayer,
): readonly LobbyPlayer[] {
  const existing = players.find((player) => player.seat === next.seat);
  if (!existing) return [...players, next].sort((a, b) => a.seat - b.seat);
  return players.map((player) =>
    player.seat === next.seat
      ? { ...player, name: next.name, isHost: next.isHost || player.isHost }
      : player,
  );
}

export function MultiplayerProvider({ children }: { children: ReactNode }) {
  const clientRef = useRef<MultiplayerClient | null>(null);
  const [client, setClient] = useState<MultiplayerClient | null>(null);
  const [status, setStatus] = useState<MultiplayerConnectionStatus>('idle');
  const [phase, setPhase] = useState<MultiplayerPhase>('lobby');
  const [error, setError] = useState<string | null>(null);
  const [seat, setSeat] = useState<number | null>(null);
  const [isHost, setIsHost] = useState(false);
  const [state, setState] = useState<MultiplayerState | null>(null);
  const [players, setPlayers] = useState<readonly LobbyPlayer[]>([]);

  const handleMessage = useCallback((message: ServerMessage) => {
    switch (message.type) {
      case 'WELCOME': {
        setPhase('lobby');
        setSeat(message.seat);
        setIsHost(message.isHost);
        setError(null);
        const ownName = clientRef.current?.currentPlayerName ?? 'You';
        setPlayers((current) =>
          upsertPlayer(current, {
            seat: message.seat,
            name: ownName,
            ready: false,
            isHost: message.isHost,
          }),
        );
        break;
      }
      case 'PLAYER_JOINED':
        setPlayers((current) =>
          upsertPlayer(current, {
            seat: message.seat,
            name: message.name,
            ready: current.find((player) => player.seat === message.seat)?.ready ?? false,
            isHost: false,
          }),
        );
        break;
      case 'PLAYER_LEFT':
        setPlayers((current) => current.filter((player) => player.seat !== message.seat));
        break;
      case 'READY':
        setPlayers((current) =>
          current.some((player) => player.seat === message.seat)
            ? current.map((player) =>
                player.seat === message.seat ? { ...player, ready: message.ready } : player,
              )
            : [...current, { seat: message.seat, name: `Seat ${message.seat + 1}`, ready: message.ready, isHost: false }].sort(
                (a, b) => a.seat - b.seat,
              ),
        );
        break;
      case 'STATE':
        setState(message.state);
        setError(null);
        setPhase('playing');
        break;
      case 'GAME_OVER':
        setState(message.state);
        setError(null);
        setPhase('finished');
        break;
      case 'ERROR':
        setError(message.message);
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

  const createRoom = useCallback(async (name: string, seats = 8) => {
    const multiplayerClient = clientRef.current;
    if (!multiplayerClient) {
      throw new Error('Multiplayer provider is not ready');
    }
    setPlayers([]);
    setState(null);
    const code = await multiplayerClient.createRoom(name, seats);
    setPhase('lobby');
    setError(null);
    return code;
  }, []);

  const joinRoom = useCallback(async (code: string, name: string) => {
    const multiplayerClient = clientRef.current;
    if (!multiplayerClient) {
      throw new Error('Multiplayer provider is not ready');
    }
    setPlayers([]);
    setState(null);
    await multiplayerClient.connect(code, name);
    setPhase('lobby');
    setError(null);
  }, []);

  const send = useCallback((message: ClientMessage) => {
    clientRef.current?.send(message);
  }, []);

  const act = useCallback((action: ClientAction) => {
    clientRef.current?.send({
      type: 'ACTION',
      requestId: globalThis.crypto?.randomUUID?.() ?? `act-${Date.now()}-${Math.random()}`,
      action,
    });
  }, []);

  const close = useCallback(() => {
    clientRef.current?.close();
  }, []);

  const value = useMemo(
    () => ({ client, status, phase, error, seat, isHost, state, players, createRoom, joinRoom, send, act, close }),
    [client, status, phase, error, seat, isHost, state, players, createRoom, joinRoom, send, act, close],
  );

  return <MultiplayerContext.Provider value={value}>{children}</MultiplayerContext.Provider>;
}

export function useMultiplayer(): MultiplayerContextValue {
  const value = useContext(MultiplayerContext);
  if (!value) throw new Error('useMultiplayer must be used inside MultiplayerProvider');
  return value;
}
