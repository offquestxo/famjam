// The room: players, party leader, game lifecycle and timers, as a pure reducer.
//
//   reduce(state, event) -> { state, effects, broadcast, persist, reply }
//
// The input state is never modified. Time comes in on every event (`now`) and
// randomness from the seeded RNG stored in the state, so the same state + events
// always give the same result. The Durable Object owns all I/O: it stores the
// state, sets an alarm for nextAlarm(state), sends views and effects.
import type { Api, Effect, GameHandlers, JoinData, Player, PlayerPub, Result, RoomEvent, RoomState } from './types.ts';
import { engineFor, GAMES } from './registry.ts';
import { nextRandom } from './util.ts';

export const MAX_PLAYERS = 16;
export const IDLE_MS = 2 * 3600e3;          // close a room idle for 2 hours…
export const NO_HOST_IDLE_MS = 30 * 60e3;   // …or with no TV for 30 minutes
const COLORS = ['#ff4d6d', '#4d96ff', '#ffc93c', '#2ec4b6', '#9b5de5', '#ff8c42', '#06d6a0', '#f15bb5',
  '#00bbf9', '#e63946', '#8ac926', '#ffca3a', '#6a4c93', '#1982c4', '#ff595e', '#c77dff'];

export function createRoom(o: { code: string; hostToken: string; seed: number; speed?: number; drafts?: boolean; now: number }): RoomState {
  return {
    v: 1, code: o.code, hostToken: o.hostToken, seed: o.seed >>> 0, speed: o.speed ?? 1, drafts: !!o.drafts,
    players: [], state: 'lobby', gameKey: null, game: null, final: null, timers: [],
    leaderId: null, lastActive: o.now, hostConnected: false, totals: {}, blobs: {},
  };
}

/** Deep copy, except blobs, which are immutable values and shared by reference. */
function cloneRoom(r: RoomState): RoomState {
  const { blobs, ...rest } = r;
  const c = JSON.parse(JSON.stringify(rest)) as RoomState; // also guarantees the state is plain JSON
  c.blobs = blobs;
  return c;
}

interface Cx { room: RoomState; now: number; effects: Effect[] }

export function playersList(room: RoomState): PlayerPub[] {
  return room.players.map(p => ({ id: p.id, name: p.name, emoji: p.emoji, color: p.color, age: p.age, score: p.score, connected: p.connected }));
}
const leaderboard = (room: RoomState) => playersList(room).sort((a, b) => b.score - a.score);
const findPlayer = (room: RoomState, id: unknown) => room.players.find(p => p.id === id);

function rng(cx: Cx) {
  const [x, seed] = nextRandom(cx.room.seed);
  cx.room.seed = seed;
  return x;
}

function makeApi(cx: Cx): Api {
  const { room } = cx;
  return {
    now: cx.now,
    speed: room.speed,
    T: ms => Math.max(50, Math.round(ms * room.speed)),
    rng: () => rng(cx),
    players: () => room.players,
    connectedPlayers: () => room.players.filter(p => p.connected),
    player: id => findPlayer(room, id),
    leaderboard: () => leaderboard(room),
    timer(ms, key) { room.timers.push({ at: cx.now + ms, key }); },
    clearTimers() { room.timers = []; },
    toHost(evt, data) { cx.effects.push({ t: 'toHost', evt, data }); },
    toPlayer(pid, evt, data) { cx.effects.push({ t: 'toPlayer', pid, evt, data }); },
    end() { endGame(cx); },
    blob: <T>(key: string) => room.blobs[key] as T | undefined,
    setBlob(key, value) {
      const next = { ...room.blobs };
      if (value === undefined) delete next[key]; else next[key] = value;
      room.blobs = next;
    },
  };
}

function handlers(cx: Cx): GameHandlers | null {
  const { room } = cx;
  if (room.state !== 'game' || !room.game || !room.gameKey) return null;
  const engine = engineFor(room.gameKey, room.drafts);
  return engine ? engine.bind(room.game, makeApi(cx)) : null;
}

function ensureLeader(room: RoomState) {
  const cur = findPlayer(room, room.leaderId);
  if (cur && cur.connected) return;
  const next = room.players.find(p => p.connected);
  room.leaderId = next ? next.id : null;
}

function startGame(cx: Cx, key: unknown): string | null {
  const { room } = cx;
  const info = GAMES.find(g => g.key === key);
  if (!info) return 'Unknown game';
  const connected = room.players.filter(p => p.connected).length;
  if (connected < info.minPlayers) return `${info.name} needs at least ${info.minPlayers} players`;
  const engine = engineFor(info.key, room.drafts);
  if (!engine) return `${info.name} has no approved content yet`;
  room.timers = [];
  // Drop players who left before the new game starts.
  room.players = room.players.filter(p => p.connected);
  for (const p of room.players) p.score = 0;
  room.blobs = {};
  room.gameKey = info.key;
  room.state = 'game';
  room.final = null;
  const api = makeApi(cx);
  room.game = engine.init(api);
  engine.bind(room.game, api).start();
  return null;
}

function endGame(cx: Cx) {
  const { room } = cx;
  room.timers = [];
  const info = GAMES.find(g => g.key === room.gameKey);
  const board = leaderboard(room);
  board.forEach((p, i) => { room.totals[p.id] = (room.totals[p.id] || 0) + Math.max(0, 5 - i); });
  room.final = { game: info ? info.name : '', emoji: info ? info.emoji : '', board };
  room.game = null;
  room.state = 'final';
  room.blobs = {}; // drawings are never kept past the game
}

function toLobby(cx: Cx) {
  const { room } = cx;
  room.timers = [];
  room.game = null; room.state = 'lobby'; room.final = null; room.gameKey = null;
  room.blobs = {};
}

const cleanName = (s: unknown) => String(s || '').replace(/\s+/g, ' ').trim().slice(0, 14);

function newPlayerId(cx: Cx) {
  let id: string;
  do { id = 'p' + Math.floor(rng(cx) * 36 ** 7).toString(36).padStart(7, '0'); } while (findPlayer(cx.room, id));
  return id;
}

function join(cx: Cx, conn: string, data: JoinData): unknown {
  const { room } = cx;
  const name = cleanName(data.name);
  if (!name) return { error: 'Please enter a name.' };
  let p = typeof data.pid === 'string' ? findPlayer(room, data.pid) : undefined;
  if (!p) {
    if (room.players.length >= MAX_PLAYERS) return { error: 'Room is full (16 players).' };
    if (room.players.some(x => x.name.toLowerCase() === name.toLowerCase() && x.connected)) return { error: 'Someone already has that name.' };
    const used = new Set(room.players.map(x => x.color));
    p = { id: newPlayerId(cx), name, emoji: '', color: COLORS.find(c => !used.has(c)) || COLORS[room.players.length % COLORS.length], age: 'adult', score: 0, connected: false, conn: null };
    room.players.push(p);
  }
  p.name = name;
  p.emoji = String(data.emoji || '😀').slice(0, 4);
  p.age = data.age === 'kid' || data.age === 'teen' || data.age === 'adult' ? data.age : 'adult';
  p.connected = true;
  p.conn = conn;
  room.lastActive = cx.now;
  ensureLeader(room);
  handlers(cx)?.onPlayerJoin?.(p.id);
  return { ok: true, pid: p.id, code: room.code };
}

function isController(room: RoomState, ev: Extract<RoomEvent, { t: 'control' }>) {
  return ev.by.role === 'host' || room.leaderId === ev.by.pid;
}

export function reduce(state: RoomState, ev: RoomEvent): Result & { viewsFirst?: boolean } {
  const room = cloneRoom(state);
  const cx: Cx = { room, now: ev.now, effects: [] };
  let broadcast = true;
  let persist: Result['persist'] = 'now';
  let reply: unknown;
  let viewsFirst = false;

  switch (ev.t) {
    case 'hostConnect': {
      room.hostConnected = true;
      room.lastActive = ev.now;
      // The TV gets its fresh view before any catch-up data (sketch strokes, drawings).
      viewsFirst = true;
      handlers(cx)?.onHostReconnect?.();
      break;
    }
    case 'hostDisconnect': {
      room.hostConnected = false;
      broadcast = false;
      break;
    }
    case 'join': {
      reply = join(cx, ev.conn, ev.data || {});
      if ((reply as { error?: string }).error) { broadcast = false; persist = 'none'; }
      break;
    }
    case 'leave': {
      const p = findPlayer(room, ev.pid);
      if (!p || p.conn !== ev.conn) { broadcast = false; persist = 'none'; break; }
      p.connected = false; p.conn = null;
      if (room.state === 'lobby') room.players = room.players.filter(x => x !== p);
      ensureLeader(room);
      handlers(cx)?.onPlayerLeave?.(p.id);
      break;
    }
    case 'control': {
      const msg = ev.msg || {};
      if (!isController(room, ev)) { broadcast = false; persist = 'none'; break; }
      room.lastActive = ev.now;
      let error: string | null = null;
      if (msg.t === 'start') error = startGame(cx, msg.game);
      else if (msg.t === 'lobby') toLobby(cx);
      else if (msg.t === 'end' && room.game) endGame(cx);
      else if (msg.t === 'next' && room.game) { const h = handlers(cx); h?.skip?.(); }
      else if (msg.t === 'kick' && ev.by.role === 'host') {
        const p = findPlayer(room, msg.pid);
        if (p) {
          cx.effects.push({ t: 'kick', pid: p.id, conn: p.conn });
          room.players = room.players.filter(x => x !== p);
          ensureLeader(room);
        }
      }
      reply = { error };
      break;
    }
    case 'act': {
      const h = handlers(cx);
      if (!h || !ev.msg || !findPlayer(room, ev.pid)) { broadcast = false; persist = 'none'; break; }
      room.lastActive = ev.now;
      if (h.onAction(ev.pid, ev.msg) === false) broadcast = false;
      break;
    }
    case 'fast': {
      broadcast = false;
      const h = handlers(cx);
      const changed = !!(h?.onFast && ev.msg && h.onFast(ev.pid, ev.msg));
      persist = changed ? 'lazy' : 'none';
      break;
    }
    case 'hostact': {
      const h = handlers(cx);
      if (!h?.onHostAction || !ev.msg) { broadcast = false; persist = 'none'; break; }
      if (h.onHostAction(ev.msg) === false) broadcast = false;
      break;
    }
    case 'tick': {
      let fired = 0;
      for (let guard = 0; guard < 1000; guard++) {
        let i = -1;
        room.timers.forEach((t, j) => { if (t.at <= ev.now && (i < 0 || t.at < room.timers[i].at)) i = j; });
        if (i < 0) break;
        const [t] = room.timers.splice(i, 1);
        fired++;
        handlers(cx)?.onTimer(t.key);
      }
      if (ev.now - room.lastActive > (room.hostConnected ? IDLE_MS : NO_HOST_IDLE_MS)) cx.effects.push({ t: 'destroy' });
      broadcast = fired > 0;
      persist = fired > 0 ? 'now' : 'none';
      break;
    }
  }
  return { state: room, effects: cx.effects, broadcast, persist, reply, viewsFirst };
}

/** When the room next needs waking: earliest game timer, or the idle-close check. */
export function nextAlarm(room: RoomState): number {
  const idle = room.lastActive + (room.hostConnected ? IDLE_MS : NO_HOST_IDLE_MS) + 1000;
  return Math.min(idle, ...room.timers.map(t => t.at));
}

export interface Views {
  host: any;
  players: { pid: string; conn: string; msg: any }[];
}

/** Every client's view of the room. Private info only ever goes in that player's own view. */
export function views(room: RoomState, now: number): Views {
  const cx: Cx = { room: cloneRoom(room), now, effects: [] };
  const r = cx.room;
  const base = { code: r.code, state: r.state, gameKey: r.gameKey, players: playersList(r), leaderId: r.leaderId, serverNow: now };
  const h = handlers(cx);
  let hostView;
  if (r.state === 'game' && h) hostView = h.hostView();
  else if (r.state === 'final' && r.final) hostView = { type: 'final', ...r.final };
  else hostView = { type: 'lobby', totals: r.totals };
  const players: Views['players'] = [];
  for (const p of r.players) {
    if (!p.conn) continue;
    let pv;
    if (r.state === 'game' && h) pv = h.playerView(p.id) || { type: 'wait', msg: 'Look at the big screen!' };
    else if (r.state === 'final' && r.final) {
      const rank = r.final.board.findIndex(b => b.id === p.id) + 1;
      pv = { type: 'final', rank, score: p.score, total: r.final.board.length, game: r.final.game };
    } else pv = { type: 'lobby' };
    players.push({ pid: p.id, conn: p.conn, msg: { ...base, me: { id: p.id, name: p.name, emoji: p.emoji, color: p.color, age: p.age, score: p.score, isLeader: r.leaderId === p.id }, view: pv } });
  }
  return { host: { ...base, view: hostView }, players };
}

export type { Player };
