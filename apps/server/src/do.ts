import { DurableObject } from 'cloudflare:workers';
import { RoomHub } from './gateway';
import { TableRoom } from './room';
import type { TableRoomEnv } from './env';

export interface TableRoomProps {
  readonly code: string;
}

/**
 * One Durable Object per table room. Lobby bookkeeping and game state live here;
 * every game action funnels through the pure rules engine via the room controller.
 */
export class TableRoomDO extends DurableObject<TableRoomEnv, TableRoomProps> {
  private readonly hubs = new Map<string, RoomHub>();

  constructor(_ctx: DurableObjectState, _env: TableRoomEnv) {
    super(_ctx, _env);
  }

  /**
   * The room code arrives in the request URL (`/api/rooms/:code`); stub props
   * are a fallback only. The first connection may carry `?seats=` from room
   * creation to size the table (clamped to the rules range 3–8).
   */
  private hubFor(request: Request): RoomHub {
    const url = new URL(request.url);
    const fromUrl = url.pathname.match(/^\/api\/rooms\/([A-Z2-9]+)$/)?.[1];
    const code = fromUrl ?? this.ctx.props.code ?? 'room';
    let hub = this.hubs.get(code);
    if (!hub) {
      const rawSeats = url.searchParams.get('seats');
      const requested = rawSeats === null ? Number.NaN : Number(rawSeats);
      const maxPlayers = Number.isFinite(requested)
        ? Math.min(8, Math.max(3, Math.trunc(requested)))
        : 8;
      const room = new TableRoom({ code, maxPlayers, turnSeconds: 45, jokerSeeding: true });
      hub = new RoomHub(room, code);
      this.hubs.set(code, hub);
    }
    return hub;
  }

  get hub(): RoomHub {
    const code = this.ctx.props.code ?? 'room';
    let hub = this.hubs.get(code);
    if (!hub) {
      const room = new TableRoom({ code, maxPlayers: 8, turnSeconds: 45, jokerSeeding: true });
      hub = new RoomHub(room, code);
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
      // Accept first, then attach listeners (pre-accept listeners can be lost),
      // and hand the client side back through the Worker upgrade response.
      // Non-hibernated socket; hibernation + SQLite persistence remain the
      // documented follow-up.
      server.accept();
      // Attach synchronously: pair server sockets may not fire 'open', and
      // deferring attach to 'open' would drop the client's first JOIN.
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
      return new Response(null, { status: 101, webSocket: client });
    }

    return new Response('Not Found', { status: 404 });
  }

  private async handleMessage(hub: RoomHub, id: string, data: string): Promise<void> {
    const messages = hub.handleMessage(id, data);
    for (const message of messages) {
      hub.sendTo(id, message);
    }
  }
}
