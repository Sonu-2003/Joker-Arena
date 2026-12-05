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
  type ClientMessage,
  type MultiplayerConnectionStatus,
  type MultiplayerPhase,
  type ServerMessage,
} from '../lib/multiplayer';

type MultiplayerContextValue = {
  client: MultiplayerClient | null;
  status: MultiplayerConnectionStatus;
  phase: MultiplayerPhase;
  error: string | null;
  createRoom: (name: string) => Promise<string>;
  joinRoom: (code: string, name: string) => Promise<void>;
  send: (message: ClientMessage) => void;
  close: () => void;
};

const MultiplayerContext = createContext<MultiplayerContextValue | null>(null);

export function MultiplayerProvider({ children }: { children: ReactNode }) {
  const clientRef = useRef<MultiplayerClient | null>(null);
  const [client, setClient] = useState<MultiplayerClient | null>(null);
  const [status, setStatus] = useState<MultiplayerConnectionStatus>('idle');
  const [phase, setPhase] = useState<MultiplayerPhase>('lobby');
  const [error, setError] = useState<string | null>(null);

  const handleMessage = useCallback((message: ServerMessage) => {
    switch (message.type) {
      case 'WELCOME':
        setPhase('lobby');
        break;
      case 'STATE':
      case 'GAME_OVER': {
        const nextPhase: MultiplayerPhase = message.state.phase === 'GAME_OVER' ? 'finished' : 'playing';
        setPhase(nextPhase);
        break;
      }
      case 'ERROR':
        setError(message.message);
        break;
      default:
        break;
    }
  }, []);

  useEffect(() => {
    const multiplayerClient = new MultiplayerClient({
      url: (code) => `${window.location.origin}/api/rooms/${code}`,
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

  const createRoom = useCallback(async (name: string) => {
    const multiplayerClient = clientRef.current;
    if (!multiplayerClient) {
      throw new Error('Multiplayer provider is not ready');
    }
    const code = await multiplayerClient.createRoom(name);
    setPhase('lobby');
    setError(null);
    return code;
  }, []);

  const joinRoom = useCallback(async (code: string, name: string) => {
    const multiplayerClient = clientRef.current;
    if (!multiplayerClient) {
      throw new Error('Multiplayer provider is not ready');
    }
    await multiplayerClient.connect(code, name);
    setPhase('lobby');
    setError(null);
  }, []);

  const send = useCallback((message: ClientMessage) => {
    clientRef.current?.send(message);
  }, []);

  const close = useCallback(() => {
    clientRef.current?.close();
  }, []);

  const value = useMemo(
    () => ({ client, status, phase, error, createRoom, joinRoom, send, close }),
    [client, status, phase, error, createRoom, joinRoom, send, close],
  );

  return <MultiplayerContext.Provider value={value}>{children}</MultiplayerContext.Provider>;
}

export function useMultiplayer(): MultiplayerContextValue {
  const value = useContext(MultiplayerContext);
  if (!value) throw new Error('useMultiplayer must be used inside MultiplayerProvider');
  return value;
}
