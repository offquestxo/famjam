// Test site server (owner, Dec 13): https://test.goodcompanyandette.business on Render's free plan.
// Branch test-site only. Never merges into main.
//
// One Node server on one port (PORT). It does only the hosting jobs:
//   - password gate on everything (pages, assets, music, the live room connection)
//   - privacy: robots.txt, X-Robots-Tag on every response, a noindex meta tag on each page,
//     no logging, client IP headers stripped before anything else sees them
//   - a quiet keep-awake ping from open pages, so the free server doesn't nap mid-game
// Behind it, on a private local port, it runs the game the way `npm run dev` does: the same build,
// the same room server bundle, in the same runtime (Miniflare/workerd). The game is not changed.
//
// Env: TEST_PASSWORD, SESSION_SECRET (32+ characters), SHOW_DRAFTS ("true" shows draft content;
// default false: approved content only), PORT (Render sets it).
import http from 'node:http';
import net from 'node:net';
import zlib from 'node:zlib';
import crypto from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Miniflare, convertV4MiniflareOptions } from 'miniflare';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const PORT = Number(process.env.PORT) || 10000;
const INNER = Number(process.env.INNER_PORT) || 8799; // the game, on 127.0.0.1 only
const PASSWORD = process.env.TEST_PASSWORD || '';
const SECRET = process.env.SESSION_SECRET || '';
const SHOW_DRAFTS = String(process.env.SHOW_DRAFTS || 'false').toLowerCase() === 'true';
if (!PASSWORD) { console.error('TEST_PASSWORD is not set.'); process.exit(1); }
if (SECRET.length < 32) { console.error('SESSION_SECRET must be at least 32 characters.'); process.exit(1); }

const COOKIE = 'gce_session';
const DAYS = 30;
const ROBOTS = 'noindex, nofollow, noarchive';
const BASE_HEADERS = { 'x-robots-tag': ROBOTS, 'referrer-policy': 'no-referrer' };

// ---------- the game: the room server bundle in Miniflare/workerd, as `wrangler dev` runs it ----------
// hosting/build.mjs made the bundle and the options from wrangler.jsonc. Room state stays in memory
// (nothing is written to disk) and is gone when the server restarts.
const built = JSON.parse(readFileSync(join(root, 'hosting', 'dist', 'options.json'), 'utf8'));
const mf = new Miniflare(convertV4MiniflareOptions({
  host: '127.0.0.1', port: INNER,
  name: 'famjam-party',
  modules: true, scriptPath: join(root, 'hosting', 'dist', built.bundle),
  ...built.worker,
  bindings: { ...built.worker.bindings, CONTENT_DRAFTS: SHOW_DRAFTS ? '1' : '0' },
  assets: { ...built.worker.assets, directory: join(root, built.worker.assets.directory) },
}));
mf.ready.catch(e => { console.error('Game server failed to start:', e); process.exit(1); });
for (const sig of ['SIGTERM', 'SIGINT']) process.on(sig, () => { mf.dispose().finally(() => process.exit(0)); });

let ready = false;
const waiting = [];
const whenReady = () => (ready ? Promise.resolve() : new Promise(r => waiting.push(r)));
(async function poll() {
  for (;;) {
    const ok = await new Promise(res => {
      const q = http.get({ host: '127.0.0.1', port: INNER, path: '/healthz', timeout: 2000 }, r => { r.resume(); res(r.statusCode === 200); });
      q.on('error', () => res(false)); q.on('timeout', () => { q.destroy(); res(false); });
    });
    if (ok) { ready = true; waiting.splice(0).forEach(r => r()); console.log(`Test site ready on port ${PORT} (drafts ${SHOW_DRAFTS ? 'on' : 'off'}).`); return; }
    await new Promise(r => setTimeout(r, 500));
  }
})();

// ---------- signed session cookie ----------
const sign = exp => crypto.createHmac('sha256', SECRET).update(`gce-v1.${exp}`).digest('base64url');
function makeCookie() {
  const exp = Date.now() + DAYS * 86400e3;
  return `${COOKIE}=${exp}.${sign(exp)}; Path=/; Max-Age=${DAYS * 86400}; HttpOnly; Secure; SameSite=Lax`;
}
function signedIn(req) {
  const raw = (req.headers.cookie || '').split(/;\s*/).find(c => c.startsWith(COOKIE + '='));
  if (!raw) return false;
  const [exp, mac] = raw.slice(COOKIE.length + 1).split('.');
  if (!/^\d+$/.test(exp || '') || !mac || Number(exp) < Date.now()) return false;
  const want = Buffer.from(sign(exp)), got = Buffer.from(mac);
  return want.length === got.length && crypto.timingSafeEqual(want, got);
}
function passwordOk(pw) {
  const a = crypto.createHash('sha256').update(String(pw)).digest(), b = crypto.createHash('sha256').update(PASSWORD).digest();
  return crypto.timingSafeEqual(a, b);
}

// ---------- pages the server makes itself ----------
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const safeNext = n => (typeof n === 'string' && n.startsWith('/') && !n.startsWith('//') && !n.startsWith('/\\') ? n : '/');
function loginPage(next, wrong) {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="${ROBOTS}"><title>Password</title>
<style>body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#FFF3DC;color:#111;font:18px/1.4 system-ui,sans-serif}
form{display:flex;flex-direction:column;gap:12px;width:min(320px,86vw)}input,button{font:inherit;padding:12px 14px;border:3px solid #111;border-radius:14px}
button{background:#F4533F;color:#fff;font-weight:700;cursor:pointer}p{margin:0;color:#B3261E}</style></head>
<body><form method="post" action="/__login"><label for="pw">Password</label>
<input id="pw" name="password" type="password" autocomplete="current-password" autofocus required>
<input type="hidden" name="next" value="${esc(next)}">${wrong ? '<p>That password isn\'t right.</p>' : ''}<button type="submit">Enter</button></form></body></html>`;
}
// Added to every game page on the way out: the noindex tag, and a ping every 4 minutes while the page is
// open, so the free server doesn't nap in the middle of a game. Nothing on screen changes.
const HEAD_TAG = `<meta name="robots" content="${ROBOTS}">`;
const BODY_TAG = `<script>setInterval(function(){fetch('/__alive',{cache:'no-store'}).catch(function(){})},240000)</script>`;

function send(res, status, body, headers = {}) {
  res.writeHead(status, { ...BASE_HEADERS, 'cache-control': 'no-store', ...headers });
  res.end(body);
}
function readBody(req, limit = 4096) {
  return new Promise((resolve, reject) => {
    let size = 0; const parts = [];
    req.on('data', c => { size += c.length; if (size > limit) { reject(new Error('too big')); req.destroy(); } else parts.push(c); });
    req.on('end', () => resolve(Buffer.concat(parts).toString('utf8')));
    req.on('error', reject);
  });
}
// Headers passed to the game: no cookies (the game doesn't use them) and no client IP addresses.
const DROP = new Set(['cookie', 'x-forwarded-for', 'x-real-ip', 'true-client-ip', 'cf-connecting-ip', 'forwarded', 'rndr-id']);
function innerHeaders(h) {
  const out = {};
  for (const [k, v] of Object.entries(h)) if (!DROP.has(k)) out[k] = v;
  out.host = `127.0.0.1:${INNER}`;
  return out;
}

// ---------- HTTP ----------
const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://x');
    const path = url.pathname;
    if (path === '/robots.txt') return send(res, 200, 'User-agent: *\nDisallow: /\n', { 'content-type': 'text/plain; charset=utf-8' });
    // wrangler dev's own tools (a data explorer that can read room storage) never go online.
    if (path.startsWith('/cdn-cgi/')) return send(res, 404, 'Not found', { 'content-type': 'text/plain' });
    if (path === '/healthz') return send(res, ready ? 200 : 503, ready ? 'ok' : 'starting', { 'content-type': 'text/plain' });
    if (path === '/__login') {
      if (req.method === 'POST') {
        const form = new URLSearchParams(await readBody(req));
        const next = safeNext(form.get('next'));
        if (passwordOk(form.get('password') || '')) return send(res, 303, '', { location: next, 'set-cookie': makeCookie() });
        // A short pause after a wrong password, to slow down guessing (no addresses are kept).
        await new Promise(r => setTimeout(r, 1500));
        return send(res, 401, loginPage(next, true), { 'content-type': 'text/html; charset=utf-8' });
      }
      return send(res, 200, loginPage(safeNext(url.searchParams.get('next')), false), { 'content-type': 'text/html; charset=utf-8' });
    }
    if (!signedIn(req)) {
      const wantsPage = req.method === 'GET' && (req.headers.accept || '').includes('text/html');
      if (wantsPage) return send(res, 303, '', { location: '/__login?next=' + encodeURIComponent(req.url) });
      return send(res, 401, 'Password needed', { 'content-type': 'text/plain' });
    }
    if (path === '/__alive') return send(res, 204, '');

    await whenReady();
    const up = http.request({ host: '127.0.0.1', port: INNER, method: req.method, path: req.url, headers: innerHeaders(req.headers) }, ur => {
      const type = String(ur.headers['content-type'] || '');
      if (!type.includes('text/html')) {
        res.writeHead(ur.statusCode, { ...ur.headers, ...BASE_HEADERS });
        return ur.pipe(res);
      }
      // A game page: add the noindex tag and the keep-awake ping.
      const enc = String(ur.headers['content-encoding'] || '');
      const src = enc === 'gzip' ? ur.pipe(zlib.createGunzip()) : enc === 'br' ? ur.pipe(zlib.createBrotliDecompress()) : enc === 'deflate' ? ur.pipe(zlib.createInflate()) : ur;
      const parts = [];
      src.on('data', c => parts.push(c));
      src.on('error', () => { if (!res.headersSent) send(res, 502, 'Bad gateway'); else res.destroy(); });
      src.on('end', () => {
        let html = Buffer.concat(parts).toString('utf8');
        html = html.includes('</head>') ? html.replace('</head>', HEAD_TAG + '</head>') : HEAD_TAG + html;
        html = html.includes('</body>') ? html.replace(/<\/body>(?![\s\S]*<\/body>)/, BODY_TAG + '</body>') : html + BODY_TAG;
        const headers = { ...ur.headers, ...BASE_HEADERS };
        delete headers['content-length']; delete headers['content-encoding']; delete headers.etag;
        res.writeHead(ur.statusCode, headers);
        res.end(html);
      });
    });
    up.on('error', () => { if (!res.headersSent) send(res, 502, 'The game server is restarting. Try again in a moment.'); else res.destroy(); });
    req.pipe(up);
  } catch {
    if (!res.headersSent) send(res, 400, 'Bad request'); else res.destroy();
  }
});

// ---------- the live room connection (WebSocket) ----------
server.on('upgrade', async (req, socket, head) => {
  socket.on('error', () => socket.destroy());
  if (!signedIn(req) || req.url.startsWith('/cdn-cgi/')) {
    socket.end(`HTTP/1.1 401 Unauthorized\r\nX-Robots-Tag: ${ROBOTS}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`);
    return;
  }
  await whenReady();
  const up = net.connect(INNER, '127.0.0.1', () => {
    const lines = [`${req.method} ${req.url} HTTP/1.1`];
    for (const [k, v] of Object.entries(innerHeaders(req.headers))) for (const one of [].concat(v)) lines.push(`${k}: ${one}`);
    up.write(lines.join('\r\n') + '\r\n\r\n');
    if (head && head.length) up.write(head);
    up.pipe(socket); socket.pipe(up);
  });
  up.on('error', () => socket.destroy());
  socket.on('close', () => up.destroy());
  up.on('close', () => socket.destroy());
});

server.keepAliveTimeout = 65e3;
server.listen(PORT, () => console.log(`Test site starting on port ${PORT}…`));
