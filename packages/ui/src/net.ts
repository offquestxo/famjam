// Connection to a room's Durable Object over partysocket (auto-reconnect + buffering).
// Exposes the same small API the screens used with socket.io: on(evt, fn) and
// emit(evt, data, ack?). Wire format: JSON { evt, data, rid? }; replies come back as
// { evt: 'ack', rid, data }.
import { PartySocket } from 'partysocket';

type Handler = (data: any) => void;
const PARTY = 'room';

class Emitter {
  private handlers = new Map<string, Handler[]>();
  on(evt: string, fn: Handler) { (this.handlers.get(evt) || this.handlers.set(evt, []).get(evt)!).push(fn); return this; }
  off(evt: string, fn: Handler) { const l = this.handlers.get(evt); if (l) { const i = l.indexOf(fn); if (i >= 0) l.splice(i, 1); } return this; }
  fire(evt: string, data?: unknown) { for (const fn of this.handlers.get(evt) || []) { try { fn(data); } catch (e) { console.error(e); } } }
}

class RoomSocket {
  ws: PartySocket;
  private rid = 0;
  private acks = new Map<number, Handler>();
  readyCount = 0;

  constructor(public code: string, query: Record<string, string>, private out: Emitter, private onReady: (first: boolean) => void, private onRoomError: (d: any) => void) {
    this.ws = new PartySocket({ host: location.host, party: PARTY, room: code, query });
    this.ws.addEventListener('message', e => {
      let m: any; try { m = JSON.parse(String(e.data)); } catch { return; }
      if (m.evt === 'ack') { const cb = this.acks.get(m.rid); this.acks.delete(m.rid); cb?.(m.data); return; }
      if (m.evt === 'ready') { this.onReady(this.readyCount++ === 0); return; }
      if (m.evt === 'roomError') { this.close(); this.onRoomError(m.data); return; }
      if (m.evt === 'kicked') this.close(); // don't auto-reconnect into a room you were removed from
      this.out.fire(m.evt, m.data);
    });
    // Replies in flight when the connection drops are lost; the caller resends on reconnect.
    this.ws.addEventListener('close', () => this.acks.clear());
  }
  send(evt: string, data?: unknown, ack?: Handler) {
    const m: any = { evt, data };
    if (ack) { m.rid = ++this.rid; this.acks.set(m.rid, ack); }
    this.ws.send(JSON.stringify(m));
  }
  close() { try { this.ws.close(); } catch { /* closed */ } }
}

const store = {
  get(k: string) { try { const v = localStorage.getItem('fj_' + k); return v == null ? null : JSON.parse(v); } catch { return null; } },
  set(k: string, v: unknown) { try { localStorage.setItem('fj_' + k, JSON.stringify(v)); } catch { /* unavailable */ } },
};

/**
 * The TV. Reclaims its saved room after a refresh (code + host token); creates a
 * new room when there is none or the saved one has closed.
 */
export function hostSocket() {
  const out = new Emitter();
  let sock: RoomSocket | null = null;
  let tries = 0;

  async function open() {
    let saved = store.get('host') as { code: string; token: string } | null;
    if (!saved) {
      try {
        const r = await fetch('/api/rooms', { method: 'POST' });
        if (!r.ok) throw new Error('create failed');
        saved = await r.json();
        store.set('host', saved);
      } catch {
        setTimeout(open, Math.min(10000, 500 * 2 ** tries++));
        return;
      }
    }
    tries = 0;
    sock = new RoomSocket(saved!.code, { role: 'host', token: saved!.token }, out, () => {}, () => {
      store.set('host', null); // that room is gone or not ours: start a fresh one
      open();
    });
    // Host connections get views straight away (no 'ready' handshake needed).
  }
  open();

  return {
    on(evt: string, fn: Handler) { out.on(evt, fn); return this; },
    off(evt: string, fn: Handler) { out.off(evt, fn); return this; },
    emit(evt: string, data?: unknown, ack?: Handler) { sock?.send(evt, data, ack); },
  };
}

/**
 * A phone. The socket opens when the player joins a room code. 'connect' fires once at
 * start-up (show the join screen or rejoin) and again after every reconnect, so the page
 * can re-send its join, exactly as it did with socket.io.
 */
export function playerSocket() {
  const out = new Emitter();
  let sock: RoomSocket | null = null;
  let pendingJoin: { data: any; ack?: Handler } | null = null;
  setTimeout(() => out.fire('connect'), 0);

  function openRoom(code: string) {
    sock?.close();
    const s: RoomSocket = new RoomSocket(code, { role: 'player' }, out, first => {
      if (first && pendingJoin) { const j = pendingJoin; pendingJoin = null; s.send('player:join', j.data, j.ack); }
      else if (!first) out.fire('connect'); // reconnected (e.g. the room woke from sleep): rejoin
    }, d => {
      if (sock === s) sock = null;
      if (pendingJoin) { const j = pendingJoin; pendingJoin = null; j.ack?.({ error: d.error }); }
      else out.fire('roomError', d);
    });
    sock = s;
  }

  return {
    on(evt: string, fn: Handler) { out.on(evt, fn); return this; },
    off(evt: string, fn: Handler) { out.off(evt, fn); return this; },
    async emit(evt: string, data?: any, ack?: Handler) {
      if (evt === 'player:join') {
        const code = String(data?.code || '').toUpperCase().trim();
        if (!sock || sock.code !== code || sock.readyCount === 0) {
          if (!/^[A-Z]{4}$/.test(code)) return ack?.({ error: 'Room not found. Check the code on the TV.' });
          const r = await fetch(`/api/rooms/${code}`).then(x => x.json()).catch(() => ({ exists: false }));
          if (!r.exists) return ack?.({ error: 'Room not found. Check the code on the TV.' });
          pendingJoin = { data, ack };
          if (!sock || sock.code !== code) openRoom(code);
          return;
        }
      }
      sock?.send(evt, data, ack);
    },
  };
}
