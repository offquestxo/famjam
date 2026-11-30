// Worker entry: room creation, the game list, and routing WebSockets to the
// room's Durable Object (/parties/room/<CODE>). Static TV/phone apps are served
// from ./public by Workers static assets.
import { routePartykitRequest, getServerByName } from 'partyserver';
import { GAMES } from '@famjam/engine';
import { Room, CODE_RE } from './room.ts';

export { Room };

const LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
function randomCode() {
  const b = crypto.getRandomValues(new Uint8Array(4));
  return Array.from(b, x => LETTERS[x % LETTERS.length]).join('');
}

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const url = new URL(req.url);

    if (url.pathname === '/api/rooms' && req.method === 'POST') {
      for (let i = 0; i < 20; i++) {
        const code = randomCode();
        const stub = await getServerByName(env.Room, code);
        const made = await stub.create();
        if (made) return Response.json(made);
      }
      return Response.json({ error: 'Could not create a room. Try again.' }, { status: 503 });
    }

    const exists = url.pathname.match(/^\/api\/rooms\/([A-Za-z]{4})$/);
    if (exists && req.method === 'GET') {
      const code = exists[1].toUpperCase();
      if (!CODE_RE.test(code)) return Response.json({ exists: false });
      const stub = await getServerByName(env.Room, code);
      return Response.json({ exists: await stub.exists() });
    }

    if (url.pathname === '/api/games') {
      return Response.json(GAMES.map(g => ({ key: g.key, name: g.name, emoji: g.emoji, blurb: g.blurb, category: g.category, minPlayers: g.minPlayers })));
    }
    if (url.pathname === '/healthz') return new Response('ok');

    const party = await routePartykitRequest(req, env, {
      onBeforeConnect: (_req, lobby) => (CODE_RE.test(lobby.name) ? undefined : new Response('Bad room code', { status: 400 })),
    });
    return party ?? new Response('Not found', { status: 404 });
  },
} satisfies ExportedHandler<Env>;
