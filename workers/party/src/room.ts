// The room Durable Object. It owns all I/O around the pure engine:
//   - loads the room from storage on wake (hibernation drops memory),
//   - runs every message/alarm through reduce(),
//   - saves the new state before anything is sent,
//   - keeps one DO alarm set to the next game deadline,
//   - sends each client its own view.
//
// Wire format (both directions): JSON { evt, data, rid? }. A message with `rid`
// is a request; the reply comes back as { evt: 'ack', rid, data }.
import { Server, type Connection, type ConnectionContext, type WSMessage } from 'partyserver';
import { reduce, createRoom, upgradeRoom, nextAlarm, views, type RoomEvent, type RoomState, type Effect } from '@famjam/engine';

export const CODE_RE = /^[A-HJ-NP-Z]{4}$/;
const ROOM_KEY = 'room';
const BLOB_PREFIX = 'blob:';
const LAZY_SAVE_MS = 1000;

/** Per-connection data, kept on the socket so it survives hibernation. */
type ConnState =
  | { role: 'host'; cid: string }
  | { role: 'player'; cid: string; pid: string | null };

interface Wire { evt: string; data?: any; rid?: number }

export class Room extends Server<Env> {
  static options = { hibernate: true };

  private room: RoomState | null = null;
  /** Blob values as last written, by reference, to save only what changed. */
  private savedBlobs: Record<string, unknown> = {};
  private alarmAt: number | null = null;
  private lazyTimer: ReturnType<typeof setTimeout> | null = null;

  async onStart() {
    // Runs on every cold start, including waking from hibernation.
    const stored = await this.ctx.storage.get<Omit<RoomState, 'blobs'>>(ROOM_KEY);
    if (!stored) return;
    const blobs: Record<string, unknown> = {};
    for (const [k, v] of await this.ctx.storage.list({ prefix: BLOB_PREFIX })) blobs[k.slice(BLOB_PREFIX.length)] = v;
    this.room = upgradeRoom({ ...stored, blobs });
    this.savedBlobs = { ...blobs };
    this.alarmAt = await this.ctx.storage.getAlarm();
    // No alarm armed (e.g. lost during a crash): re-arm from the saved deadlines.
    // A deadline already in the past makes the alarm fire right away and the game catches up.
    if (this.alarmAt == null) await this.syncAlarm(true);
  }

  // ---- RPC from the Worker ----

  async create(): Promise<{ code: string; token: string } | null> {
    if (this.room) return null; // code already in use
    const seed = crypto.getRandomValues(new Uint32Array(1))[0];
    this.room = createRoom({
      code: this.name, hostToken: crypto.randomUUID(), seed, now: Date.now(),
      speed: Number(this.env.SPEED) || 1, drafts: String(this.env.CONTENT_DRAFTS) === '1',
    });
    await this.save();
    await this.syncAlarm();
    return { code: this.room.code, token: this.room.hostToken };
  }

  async exists() { return !!this.room; }

  // ---- connections ----

  onConnect(conn: Connection<ConnState>, ctx: ConnectionContext) {
    const q = new URL(ctx.request.url).searchParams;
    if (!this.room) {
      this.send(conn, { evt: 'roomError', data: { error: 'Room not found. Check the code on the TV.', code: 'no-room' } });
      conn.close(4004, 'no-room');
      return;
    }
    const cid = crypto.randomUUID();
    if (q.get('role') === 'host') {
      if (q.get('token') !== this.room.hostToken) {
        this.send(conn, { evt: 'roomError', data: { error: 'This screen is not the host of that room.', code: 'bad-token' } });
        conn.close(4003, 'bad-token');
        return;
      }
      conn.setState({ role: 'host', cid });
      return this.apply({ t: 'hostConnect', now: Date.now() });
    }
    conn.setState({ role: 'player', cid, pid: null });
    this.send(conn, { evt: 'ready' });
  }

  async onMessage(conn: Connection<ConnState>, raw: WSMessage) {
    const st = conn.state;
    if (!st || !this.room || typeof raw !== 'string') return;
    let m: Wire;
    try { m = JSON.parse(raw); } catch { return; }
    if (!m || typeof m.evt !== 'string') return;
    const now = Date.now();
    const ack = (data: unknown) => { if (m.rid != null) this.send(conn, { evt: 'ack', rid: m.rid, data }); };

    if (st.role === 'player') {
      if (m.evt === 'player:join') {
        return this.apply({ t: 'join', now, conn: st.cid, data: m.data || {} }, reply => {
          const r = reply as { pid?: string };
          if (r.pid) conn.setState({ ...st, pid: r.pid });
          ack(reply);
        });
      }
      if (!st.pid) return;
      if (m.evt === 'act') return this.apply({ t: 'act', now, pid: st.pid, msg: m.data });
      if (m.evt === 'fast') return this.apply({ t: 'fast', now, pid: st.pid, msg: m.data });
      if (m.evt === 'control') return this.apply({ t: 'control', now, by: { role: 'player', pid: st.pid }, msg: m.data }, ack);
      if (m.evt === 'lobby') return this.apply({ t: 'lobby', now, pid: st.pid, msg: m.data }, ack);
      if (m.evt === 'react') return this.apply({ t: 'react', now, pid: st.pid, msg: m.data });
      return;
    }
    if (m.evt === 'control') return this.apply({ t: 'control', now, by: { role: 'host' }, msg: m.data }, ack);
    if (m.evt === 'hostact') return this.apply({ t: 'hostact', now, msg: m.data });
    if (m.evt === 'hostfast') return this.apply({ t: 'hostfast', now, msg: m.data });
  }

  onClose(conn: Connection<ConnState>) { return this.dropped(conn); }
  onError(conn: Connection<ConnState>) { return this.dropped(conn); }

  private async dropped(conn: Connection<ConnState>) {
    const st = conn.state;
    if (!st || !this.room) return;
    if (st.role === 'host') {
      const otherHost = [...this.getConnections<ConnState>()].some(c => c !== conn && c.state?.role === 'host' && c.readyState === WebSocket.OPEN);
      if (!otherHost) await this.apply({ t: 'hostDisconnect', now: Date.now() });
    } else if (st.pid) {
      await this.apply({ t: 'leave', now: Date.now(), conn: st.cid, pid: st.pid });
    }
  }

  async onAlarm() {
    this.alarmAt = null;
    if (!this.room) return;
    await this.apply({ t: 'tick', now: Date.now() });
  }

  // ---- core ----

  /** Run one event through the engine, persist, re-arm the alarm, then send. */
  private async apply(ev: RoomEvent, beforeViews?: (reply: unknown) => void) {
    if (!this.room) return;
    const r = reduce(this.room, ev);
    this.room = r.state;
    if (r.persist === 'now') await this.save();
    else if (r.persist === 'lazy') this.saveSoon();
    await this.syncAlarm();

    if (r.effects.some(e => e.t === 'destroy')) return this.destroy();
    beforeViews?.(r.reply);
    if (r.viewsFirst) { if (r.broadcast) this.sendViews(); this.sendEffects(r.effects); }
    else { this.sendEffects(r.effects); if (r.broadcast) this.sendViews(); }
  }

  private async save() {
    if (!this.room) return;
    if (this.lazyTimer) { clearTimeout(this.lazyTimer); this.lazyTimer = null; }
    const { blobs, ...rest } = this.room;
    const puts: Record<string, unknown> = { [ROOM_KEY]: rest };
    for (const [k, v] of Object.entries(blobs)) if (this.savedBlobs[k] !== v) puts[BLOB_PREFIX + k] = v;
    const dels = Object.keys(this.savedBlobs).filter(k => !(k in blobs)).map(k => BLOB_PREFIX + k);
    // No await between these two: the DO coalesces them into one atomic write.
    const p1 = this.ctx.storage.put(puts);
    const p2 = dels.length ? this.ctx.storage.delete(dels) : Promise.resolve();
    await Promise.all([p1, p2]);
    this.savedBlobs = { ...blobs };
  }

  /** High-frequency input (sketch strokes): save at most once a second. */
  private saveSoon() {
    if (this.lazyTimer) return;
    this.lazyTimer = setTimeout(() => { this.lazyTimer = null; void this.save(); }, LAZY_SAVE_MS);
  }

  private async syncAlarm(force = false) {
    if (!this.room) return;
    const at = nextAlarm(this.room);
    if (!force && at === this.alarmAt) return;
    this.alarmAt = at;
    await this.ctx.storage.setAlarm(at);
  }

  private async destroy() {
    // Room closed: delete everything (names, avatars, drawings). Privacy by design.
    const conns = [...this.getConnections<ConnState>()];
    this.room = null;
    this.savedBlobs = {};
    if (this.lazyTimer) clearTimeout(this.lazyTimer);
    await this.ctx.storage.deleteAlarm();
    await this.ctx.storage.deleteAll();
    for (const c of conns) { this.send(c, { evt: 'roomError', data: { error: 'This room has closed.', code: 'closed' } }); try { c.close(4000, 'closed'); } catch { /* already closed */ } }
  }

  // ---- sending ----

  private send(conn: Connection, m: Wire) {
    try { conn.send(JSON.stringify(m)); } catch { /* socket already gone */ }
  }

  private conns() { return [...this.getConnections<ConnState>()].filter(c => c.state); }

  private sendViews() {
    if (!this.room) return;
    const v = views(this.room, Date.now());
    const host = JSON.stringify({ evt: 'view', data: v.host });
    const byCid = new Map(v.players.map(p => [p.conn, p.msg]));
    for (const c of this.conns()) {
      const st = c.state!;
      if (st.role === 'host') { try { c.send(host); } catch { /* gone */ } }
      else { const msg = byCid.get(st.cid); if (msg) this.send(c, { evt: 'view', data: msg }); }
    }
  }

  private sendEffects(effects: Effect[]) {
    if (!effects.length || !this.room) return;
    const all = this.conns();
    for (const e of effects) {
      if (e.t === 'toHost') {
        const s = JSON.stringify({ evt: e.evt, data: e.data });
        for (const c of all) if (c.state!.role === 'host') { try { c.send(s); } catch { /* gone */ } }
      } else if (e.t === 'toPlayer') {
        const p = this.room.players.find(x => x.id === e.pid);
        const c = p && all.find(x => x.state!.cid === p.conn);
        if (c) this.send(c, { evt: e.evt, data: e.data });
      } else if (e.t === 'kick') {
        const c = all.find(x => x.state!.cid === e.conn);
        if (c) { this.send(c, { evt: 'kicked' }); c.setState({ ...(c.state as ConnState & { role: 'player' }), pid: null }); try { c.close(4001, 'kicked'); } catch { /* gone */ } }
      }
    }
  }
}
