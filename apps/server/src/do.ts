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

  get hub(): RoomHub {
    const code = this.ctx.props.code;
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
      const server = pair[1];
      this.ctx.acceptWebSocket(server, [this.ctx.props.code]);
      const socketId = crypto.randomUUID();
      const hub = this.hub;
      server.onopen = () => {
        hub.attach(socketId, (message) => server.send(JSON.stringify(message)));
      };
      server.onmessage = (event: MessageEvent<string>) => {
        void this.handleMessage(hub, socketId, event.data);
      };
      server.onclose = () => {
        hub.detach(socketId);
      };
      server.onerror = () => {
        server.close();
      };
      return new Response(null, { status: 101, webSocket: server });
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
