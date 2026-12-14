/**
 * Single-player table driver.
 *
 * The v2 engine runs headless in the browser: `createV2Game` deals the table and
 * `reduceV2` resolves every action. Bots only ever see their own redacted view
 * (`redactV2State`), and their intents go through the same reducer as the human,
 * so single-player cannot drift from the multiplayer rules.
 *
 * AI pacing lives here, not in the engine. Each scheduled beat is cancelled when
 * the table changes or the screen unmounts, and a version guard prevents a stale
 * timer from overwriting a human action.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  createV2Game,
  redactV2Events,
  redactV2State,
  reduceV2,
  type V2Action,
  type V2GameEvent,
  type V2GameState,
  type V2RedactedEvent,
  type V2RedactedState,
} from '@jokers-table/engine/v2';
import { generateSeed } from '@jokers-table/engine';
import { botStep, createSinglePlayerInput } from '@jokers-table/engine/ai';
import type { ClientAction } from './multiplayer';

export type SinglePlayerCount = 4 | 6 | 7 | 8;

export interface SinglePlayerStartOptions {
  readonly playerCount: SinglePlayerCount;
  readonly humanSeat: number;
  /** Explicit seed for reproducible replays; a fresh CSPRNG seed otherwise. */
  readonly seed?: string | Uint8Array;
  readonly humanName?: string;
}

export interface SinglePlayerTable {
  /** Human-facing redacted snapshot; never contains hidden opponent data. */
  readonly view: V2RedactedState | null;
  /** Redacted, viewer-filtered events in chronological order. */
  readonly events: readonly V2RedactedEvent[];
  readonly humanSeat: number;
  readonly playerCount: SinglePlayerCount;
  /** True while a bot beat is queued. */
  readonly thinking: boolean;
  readonly error: string | null;
  readonly start: (options: SinglePlayerStartOptions) => void;
  readonly restart: () => void;
  readonly act: (action: ClientAction) => void;
  readonly clearError: () => void;
}

/** Readable pacing for a table of automated seats. */
const BOT_DELAY_MS = 600;
/** Hard stop for pathological tables; the UI never spins forever. */
const MAX_BOT_BEATS = 4000;
const MAX_EVENT_HISTORY = 120;

function mergeEvents(
  previous: readonly V2GameEvent[],
  next: readonly V2GameEvent[],
): V2GameEvent[] {
  if (next.length === 0) return [...previous];
  const seen = new Set(previous.map((event) => event.seq));
  const merged = [...previous];
  for (const event of next) {
    if (seen.has(event.seq)) continue;
    seen.add(event.seq);
    merged.push(event);
  }
  return merged.slice(-MAX_EVENT_HISTORY);
}

export function useSinglePlayer(): SinglePlayerTable {
  const [game, setGame] = useState<V2GameState | null>(null);
  const [history, setHistory] = useState<V2GameEvent[]>([]);
  const [humanSeat, setHumanSeat] = useState(0);
  const [playerCount, setPlayerCount] = useState<SinglePlayerCount>(4);
  const [thinking, setThinking] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const gameRef = useRef<V2GameState | null>(null);
  const beatsRef = useRef(0);
  /** Bumped per deal so a timer from a previous table can never land. */
  const generationRef = useRef(0);

  useEffect(() => {
    gameRef.current = game;
  }, [game]);

  const start = useCallback((options: SinglePlayerStartOptions) => {
    setError(null);
    try {
      const input = createSinglePlayerInput({
        playerCount: options.playerCount,
        humanSeat: options.humanSeat,
        seed: options.seed ?? generateSeed(),
        humanName: options.humanName ?? 'You',
      });
      const created = createV2Game(input);
      if (!created.ok) {
        setError(created.error.message);
        return;
      }
      beatsRef.current = 0;
      generationRef.current += 1;
      setHumanSeat(options.humanSeat);
      setPlayerCount(options.playerCount);
      setHistory([...created.events]);
      setGame(created.state);
      setThinking(false);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'The table could not be dealt.');
    }
  }, []);

  const restart = useCallback(() => {
    start({ playerCount, humanSeat });
  }, [start, playerCount, humanSeat]);

  const clearError = useCallback(() => setError(null), []);

  const act = useCallback(
    (action: ClientAction) => {
      const current = gameRef.current;
      if (!current || current.phase === 'GAME_OVER') return;
      const playerId = current.seats[humanSeat]?.playerId;
      if (!playerId) return;

      const reduced = reduceV2(
        current,
        { playerId, expectedVersion: current.version, ...action } as V2Action,
        { now: Date.now() },
      );
      if (!reduced.ok) {
        setError(reduced.error.message);
        return;
      }

      beatsRef.current = 0;
      setError(null);
      setHistory((previous) => mergeEvents(previous, reduced.events));
      setGame(reduced.state);
    },
    [humanSeat],
  );

  // One bot beat per state change, paced for readability. The cleanup clears a
  // queued beat whenever the table moves (human action, restart, unmount).
  useEffect(() => {
    if (!game || game.phase === 'GAME_OVER') {
      setThinking(false);
      return;
    }

    const beat = botStep(game, humanSeat, { now: Date.now() });
    if (beat.error) {
      setError(beat.error);
      setThinking(false);
      return;
    }
    if (!beat.acted) {
      setThinking(false);
      if (!beat.waitingForHuman) setError('The table cannot continue from this position.');
      return;
    }
    if (beatsRef.current >= MAX_BOT_BEATS) {
      setThinking(false);
      setError('The house stopped after too many actions. Restart the table.');
      return;
    }

    setThinking(true);
    const generation = generationRef.current;
    const timer = window.setTimeout(() => {
      // A human action, a restart or another beat may have moved the table.
      if (generationRef.current !== generation) return;
      if (gameRef.current?.version !== game.version) return;
      beatsRef.current += 1;
      setHistory((previous) => mergeEvents(previous, beat.events));
      setGame(beat.state);
    }, BOT_DELAY_MS);

    return () => window.clearTimeout(timer);
  }, [game, humanSeat]);

  const view = useMemo(
    () => (game ? redactV2State(game, humanSeat) : null),
    [game, humanSeat],
  );

  const events = useMemo(
    () => (game ? redactV2Events(history, humanSeat) : []),
    [game, history, humanSeat],
  );

  return {
    view,
    events,
    humanSeat,
    playerCount,
    thinking,
    error,
    start,
    restart,
    act,
    clearError,
  };
}
