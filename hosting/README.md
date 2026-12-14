# Test site (branch test-site only)

Puts tonight's build online at https://test.goodcompanyandette.business on Render's free plan, for the
owner's family testing. Not a launch. This branch never merges into main.

- `hosting/build.mjs`: after `npm run build`, bundles the room server the way `wrangler deploy` does and
  saves the Miniflare options wrangler derives from `workers/party/wrangler.jsonc`.
- `hosting/server.mjs`: one Node server on `PORT`. Password gate (signed 30-day cookie, also checked on
  the WebSocket handshake), `robots.txt`, `X-Robots-Tag` on every response, a noindex meta tag and a
  4-minute keep-awake ping added to each page, client IPs stripped, no request logging. Behind it, the
  game runs unchanged in Miniflare/workerd (the runtime `wrangler dev` uses) on a private local port.
  wrangler's own dev tools (`/cdn-cgi/…`) are blocked.
- `hosting/test.mjs` (`npm run test:site`): checks all of the above.

Render: Build `npm ci --include=dev && npm run build && node hosting/build.mjs`, Start `node hosting/server.mjs`.
Env: `TEST_PASSWORD`, `SESSION_SECRET`, `SHOW_DRAFTS=true`, `NODE_VERSION=22` (see `.env.example`).

Naps: the free server sleeps after 15 minutes with no visits. Any open game page pings it every 4 minutes,
so it stays awake while the TV or a phone has the game open. Room state lives in memory only, so if it
does nap (nobody had the game open), the next visit starts a new room.
