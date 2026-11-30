// Test harness: runs `wrangler dev` as a child process and connects clients over
// real WebSockets (partysocket), speaking the same wire protocol as the apps.
import { spawn, type ChildProcess } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PartySocket } from 'partysocket';

const WORKER_DIR = join(dirname(fileURLToPath(import.meta.url)), '..');
export const wait = (ms: number) => new Promise(r => setTimeout(r, ms));

export interface Server { url: string; host: string; persist: string; proc: ChildProcess; stop(): Promise<void> }

/** Start wrangler dev. Pass the same `persist` dir to a second start to keep storage across a restart. */
export async function startServer(o: { port: number; speed: number; persist?: string }): Promise<Server> {
  const persist = o.persist || mkdtempSync(join(tmpdir(), 'famjam-do-'));
  const proc = spawn('npx', ['wrangler', 'dev', '--port', String(o.port), '--ip', '127.0.0.1', '--persist-to', persist,
    '--var', `SPEED:${o.speed}`, '--var', 'CONTENT_DRAFTS:1', '--show-interactive-dev-session=false'], {
    cwd: WORKER_DIR, detached: true, stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, WRANGLER_SEND_METRICS: 'false' },
  });
  let log = '';
  const ready = new Promise<void>((res, rej) => {
    const t = setTimeout(() => rej(new Error('wrangler dev did not start:\n' + log)), 60000);
    const on = (d: Buffer) => { log += d; if (/Ready on/.test(log)) { clearTimeout(t); res(); } };
    proc.stdout!.on('data', on); proc.stderr!.on('data', on);
    proc.on('exit', c => rej(new Error(`wrangler dev exited (${c}):\n${log}`)));
  });
  await ready;
  const host = `127.0.0.1:${o.port}`;
  return {
    url: `http://${host}`, host, persist, proc,
    async stop() {
      // Kill the whole process group (npx -> wrangler -> workerd): all memory is gone.
      try { process.kill(-proc.pid!, 'SIGKILL'); } catch { /* already gone */ }
      await new Promise(r => proc.exitCode !== null || proc.signalCode !== null ? r(null) : proc.once('exit', r));
      await wait(300);
    },
  };
}
export const cleanup = (persist: string) => rmSync(persist, { recursive: true, force: true });

type Handler = (data: any) => void;

/** One WebSocket client (TV or phone). Auto-reconnects like the apps do. */
export class Client {
  ws: PartySocket;
  view: any = null;
  pid: string | null = null;
  readyCount = 0;
  views = 0;
  private rid = 0;
  private acks = new Map<number, Handler>();
  private handlers = new Map<string, Handler[]>();

  code: string;
  constructor(host: string, code: string, query: Record<string, string>) {
    this.code = code;
    this.ws = new PartySocket({ host, party: 'room', room: code, query, protocol: 'ws' });
    this.ws.addEventListener('message', e => {
      const m = JSON.parse(String(e.data));
      if (m.evt === 'ack') { const cb = this.acks.get(m.rid); this.acks.delete(m.rid); cb?.(m.data); return; }
      if (m.evt === 'ready') this.readyCount++;
      if (m.evt === 'view') { this.view = m.data; this.views++; }
      if (m.evt === 'kicked' || m.evt === 'roomError') this.ws.close(); // as the apps do: no auto-reconnect
      for (const fn of this.handlers.get(m.evt) || []) fn(m.data);
    });
  }
  on(evt: string, fn: Handler) { (this.handlers.get(evt) || this.handlers.set(evt, []).get(evt)!).push(fn); return this; }
  send(evt: string, data?: unknown) { this.ws.send(JSON.stringify({ evt, data })); }
  request(evt: string, data?: unknown): Promise<any> {
    const rid = ++this.rid;
    return new Promise(res => { this.acks.set(rid, res); this.ws.send(JSON.stringify({ evt, data, rid })); });
  }
  close() { this.ws.close(); }
}

export async function createRoom(s: Server): Promise<{ code: string; token: string }> {
  const r = await fetch(s.url + '/api/rooms', { method: 'POST' });
  return r.json();
}

export function host(s: Server, room: { code: string; token: string }) {
  return new Client(s.host, room.code, { role: 'host', token: room.token });
}

/** A phone that joins, and rejoins with the same player id after every reconnect (as play.js does). */
export function player(s: Server, code: string, profile: { name: string; age: string; emoji?: string }) {
  const c = new Client(s.host, code, { role: 'player' });
  const joined = new Promise<any>(res => {
    c.on('ready', async () => {
      const r = await c.request('player:join', { code, ...profile, emoji: profile.emoji || '🙂', pid: c.pid });
      if (r.pid) c.pid = r.pid;
      res(r);
    });
  });
  return { c, joined };
}

export async function until(cond: () => boolean, ms: number, step = 25) {
  const t0 = Date.now();
  while (!cond()) { if (Date.now() - t0 > ms) return false; await wait(step); }
  return true;
}
