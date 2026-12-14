// npm run test:site — checks the test site server (branch test-site): password gate on pages, assets,
// music, the API and the live connection; privacy headers; drafts switch; a real room over WebSocket.
// Run `npm run build && node hosting/build.mjs` first.
import { spawn } from 'node:child_process';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import WebSocket from 'ws';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const PORT = 10600 + Math.floor(Math.random() * 300);
const B = `http://127.0.0.1:${PORT}`;
const PW = 'test-password-' + Math.random().toString(36).slice(2);
let fails = 0;
const ok = (cond, what) => { console.log(`${cond ? 'OK  ' : 'FAIL'} ${what}`); if (!cond) fails++; };

async function start(showDrafts) {
  const p = spawn(process.execPath, [join(root, 'hosting', 'server.mjs')], {
    env: { ...process.env, PORT: String(PORT), INNER_PORT: String(PORT + 1), TEST_PASSWORD: PW, SESSION_SECRET: 'x'.repeat(40), SHOW_DRAFTS: showDrafts },
    stdio: ['ignore', 'pipe', 'inherit'],
  });
  let log = ''; p.stdout.on('data', d => { log += d; });
  for (let i = 0; i < 120; i++) {
    try { if ((await fetch(B + '/healthz')).status === 200) return { p, log: () => log }; } catch { /* starting */ }
    await new Promise(r => setTimeout(r, 500));
  }
  p.kill(); throw new Error('server did not start');
}
const stop = p => new Promise(r => { p.on('exit', r); p.kill('SIGTERM'); });
const wsStatus = (path, cookie) => new Promise(res => {
  const ws = new WebSocket(`ws://127.0.0.1:${PORT}${path}`, { headers: cookie ? { cookie } : {} });
  ws.on('open', () => { ws.close(); res(101); });
  ws.on('unexpected-response', (_q, r) => res(r.statusCode));
  ws.on('error', () => res(0));
});

let { p, log } = await start('true');
try {
  const robots = await fetch(B + '/robots.txt');
  ok((await robots.text()).includes('Disallow: /'), 'robots.txt disallows everything');
  ok(robots.headers.get('x-robots-tag') === 'noindex, nofollow, noarchive', 'X-Robots-Tag on robots.txt');

  const page = await fetch(B + '/play?room=ABCD', { headers: { accept: 'text/html' }, redirect: 'manual' });
  ok(page.status === 303 && page.headers.get('location') === '/__login?next=%2Fplay%3Froom%3DABCD', 'page without password goes to the password page, then back to the join link');
  for (const path of ['/startup.m4a', '/api/games', '/host.html', '/__alive', '/cdn-cgi/local/explorer/api'])
    ok([401, 404].includes((await fetch(B + path)).status), `${path} closed without password`);
  ok(await wsStatus('/parties/room/ABCD') === 401, 'live connection refused without password');
  ok(await wsStatus('/parties/room/ABCD', 'gce_session=9999999999999.forged') === 401, 'live connection refused with a forged cookie');

  const t0 = Date.now();
  const wrong = await fetch(B + '/__login', { method: 'POST', body: new URLSearchParams({ password: 'nope', next: '/' }), redirect: 'manual' });
  ok(wrong.status === 401 && !wrong.headers.get('set-cookie') && Date.now() - t0 >= 1400, 'wrong password: no cookie, slowed down');
  const right = await fetch(B + '/__login', { method: 'POST', body: new URLSearchParams({ password: PW, next: '/play?room=ABCD' }), redirect: 'manual' });
  const sc = right.headers.get('set-cookie') || '';
  ok(right.status === 303 && right.headers.get('location') === '/play?room=ABCD', 'right password goes back to the join link');
  ok(/HttpOnly/.test(sc) && /Secure/.test(sc) && /Max-Age=2592000/.test(sc), 'cookie is httpOnly, secure, 30 days');
  const evil = await fetch(B + '/__login', { method: 'POST', body: new URLSearchParams({ password: PW, next: '//evil.example' }), redirect: 'manual' });
  ok(evil.headers.get('location') === '/', 'login never redirects to another site');
  const cookie = sc.split(';')[0];
  const H = { cookie };

  for (const [path, marks] of [['/', []], ['/host', ['PROTOTYPE', 'Hello Friends!', 'How was the Assembly?']], ['/play', ['PROTOTYPE']]]) {
    const r = await fetch(B + path, { headers: H });
    const html = await r.text();
    ok(r.status === 200 && html.includes('<meta name="robots" content="noindex, nofollow, noarchive">'), `${path} has the noindex meta tag`);
    ok(r.headers.get('x-robots-tag') === 'noindex, nofollow, noarchive', `${path} has X-Robots-Tag`);
    for (const m of marks) ok(html.includes(m), `${path} still shows "${m}"`);
  }
  const song = await fetch(B + '/startup.m4a', { headers: H });
  ok(song.status === 200 && /audio/.test(song.headers.get('content-type')) && song.headers.get('x-robots-tag'), 'startup.m4a plays with the password, with X-Robots-Tag');
  const games = await (await fetch(B + '/api/games', { headers: H })).json();
  const withContent = games.filter(g => g.packs.length).length;
  ok(withContent >= 12, `drafts on: ${withContent} of ${games.length} games have content`);

  const made = await (await fetch(B + '/api/rooms', { method: 'POST', headers: H })).json();
  const live = await new Promise(res => {
    const ws = new WebSocket(`ws://127.0.0.1:${PORT}/parties/room/${made.code}?role=host&token=${made.token}`, { headers: H });
    ws.on('message', d => { const m = JSON.parse(String(d)); if (m.evt === 'view' || m.evt === 'state') { ws.close(); res(true); } });
    ws.on('error', () => res(false)); setTimeout(() => res(false), 5000);
  });
  ok(live, `TV connects to room ${made.code} over the live connection and gets its screen`);
  ok(!/\d+\.\d+\.\d+\.\d+/.test(log().replace(/127\.0\.0\.1/g, '')), 'server log has no IP addresses');
} finally { await stop(p); }

({ p } = await start('false'));
try {
  const right = await fetch(B + '/__login', { method: 'POST', body: new URLSearchParams({ password: PW, next: '/' }), redirect: 'manual' });
  const games = await (await fetch(B + '/api/games', { headers: { cookie: (right.headers.get('set-cookie') || '').split(';')[0] } })).json();
  ok(games.filter(g => g.packs.length).length < 12, 'SHOW_DRAFTS=false: approved content only');
} finally { await stop(p); }

if (fails) { console.log(`${fails} failed`); process.exit(1); }
console.log('ALL PASSED');
