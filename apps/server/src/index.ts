import { generateRoomCode } from './room-code';
import { TableRoomDO } from './do';
import type { TableRoomEnv } from './env';

export { TableRoomDO };

export interface Env extends TableRoomEnv {}

const ROOM_PATH_PATTERN = /^\/api\/rooms\/([A-Z2-9]+)$/;

function clampSeats(value: unknown): number {
  const parsed = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(parsed)) return 8;
  return Math.min(8, Math.max(3, Math.trunc(parsed)));
}

export default {
  async fetch(request: Request, env: TableRoomEnv): Promise<Response> {
    const url = new URL(request.url);

    if (request.method === 'POST' && url.pathname === '/api/rooms') {
      let seats = 8;
      try {
        const body = (await request.json()) as { seats?: unknown; maxPlayers?: unknown };
        seats = clampSeats(body.maxPlayers ?? body.seats ?? 8);
      } catch {
        seats = 8;
      }
      const code = generateRoomCode();
      return Response.json(
        { code, endpoint: `/api/rooms/${code}?seats=${seats}` },
        { status: 201 },
      );
    }

    const match = url.pathname.match(ROOM_PATH_PATTERN);
    if (match?.[1]) {
      const stub = env.ROOMS.get(env.ROOMS.idFromName(match[1]));
      return stub.fetch(request);
    }

    return new Response('Not Found', { status: 404 });
  },
};
