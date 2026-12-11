import { DurableObject } from 'cloudflare:workers';
import { V2RoomHub } from './v2gateway';
import { V2TableRoom } from './v2room';
import { V2_DEFAULT_RECONNECT_GRACE_MS, V2_MIN_PLAYERS } from './v2protocol';
import type { TableRoomEnv } from './env';

export interface TableRoomProps {
  readonly code: string;
}

const SWEEP_INTERVAL_MS = 10_000;

function clampSeats(rawSeats: string | null): number {
  if (rawSeats === null) return 8;
  const requested = Number(rawSeats);
  if (!Number.isFinite(requested)) return 8;
  return Math.min(8, Math.max(V2_MIN_PLAYERS, Math.trunc(requested)));
}

/**
 * One Durable Object per table room. Lobby bookkeeping and v2 game state live
 * here; every game action funnels through the pure v2 rules engine. All state
 * and event fan-out is viewer-redacted inside the hub.
 *
 * A periodic alarm runs the reconnect-grace sweep so a mid-game drop that is
 * never reclaimed is forfeited by the engine instead of stalling the table.
 */
export class TableRoomDO extends DurableObject<TableRoomEnv, TableRoomProps> {
  private readonly hubs = new Map<string, V2RoomHub>();
  private readonly durableState: DurableObjectState;

  constructor(ctx: DurableObjectState, env: TableRoomEnv) {
    super(ctx, env);
    this.durableState = ctx;
  }

  private hubFor(request: Request): V2RoomHub {
    const url = new URL(request.url);
    const fromUrl = url.pathname.match(/^\/api\/rooms\/([A-Z2-9]+)$/)?.[1];
    const code = fromUrl ?? this.ctx.props.code ?? 'room';
    let hub = this.hubs.get(code);
    if (!hub) {
      const maxPlayers = clampSeats(url.searchParams.get('seats'));
      const room = new V2TableRoom({
        code,
        maxPlayers,
        turnSeconds: 45,
        jokerSeeding: true,
        reconnectGraceMs: V2_DEFAULT_RECONNECT_GRACE_MS,
      });
      hub = new V2RoomHub(room, code);
      this.hubs.set(code, hub);
    }
    return hub;
  }

  get hub(): V2RoomHub {
    const code = this.ctx.props.code ?? 'room';
    let hub = this.hubs.get(code);
    if (!hub) {
      const room = new V2TableRoom({
        code,
        maxPlayers: 8,
        turnSeconds: 45,
        jokerSeeding: true,
        reconnectGraceMs: V2_DEFAULT_RECONNECT_GRACE_MS,
      });
      hub = new V2RoomHub(room, code);
      this.hubs.set(code, hub);
    }
    return hub;
  }

  async fetch(request: Request): Promise<Response> {
    const upgrade = request.headers.get('upgrade');

    if (upgrade?.toLowerCase() === 'websocket') {
      const pair = new WebSocketPair();
      const client = pair[0];
      const server = pair[1];
      if (!client || !server) {
        return new Response('WebSocketPair unavailable', { status: 500 });
      }
      const hub = this.hubFor(request);
      const socketId = crypto.randomUUID();
      // Accept first, then attach listeners, and hand the client side back
      // through the Worker upgrade response (pair sockets may not fire `open`).
      server.accept();
      hub.attach(socketId, (message) => server.send(JSON.stringify(message)));
      server.addEventListener('message', (event: MessageEvent<string>) => {
        void this.handleMessage(hub, socketId, event.data);
      });
      server.addEventListener('close', () => {
        hub.detach(socketId);
      });
      server.addEventListener('error', () => {
        server.close();
      });

      if (hub.room.getPhase() !== 'FINISHED') {
        await this.scheduleSweep();
      }

      return new Response(null, { status: 101, webSocket: client });
    }

    return new Response('Not Found', { status: 404 });
  }

  async alarm(): Promise<void> {
    const now = Date.now();
    for (const hub of this.hubs.values()) {
      hub.sweep(now);
    }
    if (Array.from(this.hubs.values()).some((hub) => hub.room.getPhase() === 'PLAYING')) {
      await this.scheduleSweep();
    }
  }

  private async scheduleSweep(): Promise<void> {
    const current = await this.durableState.storage.getAlarm();
    if (current === null) {
      await this.durableState.storage.setAlarm(Date.now() + SWEEP_INTERVAL_MS);
    }
  }

  private async handleMessage(hub: V2RoomHub, id: string, data: string): Promise<void> {
    const messages = hub.handleMessage(id, data);
    for (const message of messages) {
      hub.sendTo(id, message);
    }
  }
}
