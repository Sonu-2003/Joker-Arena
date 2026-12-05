import { generateRoomCode } from './room-code';
import { TableRoomDO } from './do';
import type { TableRoomEnv } from './env';

export { TableRoomDO };

export interface Env extends TableRoomEnv {}

const ROOM_PATH_PATTERN = /^\/api\/rooms\/([A-Z2-9]+)$/;

export default {
  async fetch(request: Request, env: TableRoomEnv): Promise<Response> {
    const url = new URL(request.url);

    if (request.method === 'POST' && url.pathname === '/api/rooms') {
      const code = generateRoomCode();
      return Response.json({ code, endpoint: `/api/rooms/${code}` }, { status: 201 });
    }

    const match = url.pathname.match(ROOM_PATH_PATTERN);
    if (match?.[1]) {
      const stub = env.ROOMS.get(env.ROOMS.idFromName(match[1]));
      return stub.fetch(request);
    }

    return new Response('Not Found', { status: 404 });
  },
};
