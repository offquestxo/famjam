// The room: players, party leader, game lifecycle and timers, as a pure reducer.
//
//   reduce(state, event) -> { state, effects, broadcast, persist, reply }
//
// The input state is never modified. Time comes in on every event (`now`) and
// randomness from the seeded RNG stored in the state, so the same state + events
// always give the same result. The Durable Object owns all I/O: it stores the
// state, sets an alarm for nextAlarm(state), sends views and effects.
import type { Served } from '@famjam/content';
import type {
  Api, AwardWon, CustomItem, CustomKind, Effect, GameHandlers, JoinData, Player, PlayerPub, Result, RoomEvent, RoomState,
  Settings, TeamScore,
  FinalInfo,
} from './types.ts';
import { AWARDS, engineFor, GAMES, lobbyQuestions } from './registry.ts';
import { drawItems, nextRandom, shuffle, sub, fillDivine } from './util.ts';
import { AVATAR_COLORS, AVATAR_GLYPHS, CUSTOM_KINDS, MAX_CUSTOM, MAX_LOBBY_ANSWERS, REACT_GAP_MS, REACTIONS, teamNames } from './constants.ts';
import { packsOf, TRANSLATIONS } from '@famjam/content';

export const MAX_PLAYERS = 16;
export const IDLE_MS = 2 * 3600e3;          // close a room idle for 2 hours…
export const NO_HOST_IDLE_MS = 30 * 60e3;   // …or with no TV for 30 minutes
const SEEN_CAP = 3000;
export const DEFAULT_SETTINGS: Settings = { teams: 'off', units: 'imperial', translation: 'FE', divineName: 'Jehovah', doodleTime: 80, kartMode: 'race', kartTrack: 'random', packsOff: {} };
const TEAM_COLORS = ['#ff4d6d', '#4d96ff'];

export function createRoom(o: { code: string; hostToken: string; seed: number; speed?: number; drafts?: boolean; now: number }): RoomState {
  return {
    v: 2, code: o.code, hostToken: o.hostToken, seed: o.seed >>> 0, speed: o.speed ?? 1, drafts: !!o.drafts,
    players: [], state: 'lobby', gameKey: null, game: null, final: null, timers: [],
    leaderId: null, lastActive: o.now, hostConnected: false, totals: {},
    settings: { ...DEFAULT_SETTINGS, packsOff: {} }, custom: [], seen: {}, restored: false, stats: {}, reactAt: {},
    blobs: {},
  };
}

/** Brings a room saved by an older version up to date (rooms persist across deploys). */
export function upgradeRoom(r: any): RoomState {
  if (r.v === 2) return r as RoomState;
  r.v = 2;
  r.settings = { ...DEFAULT_SETTINGS, packsOff: {} };
  r.custom = []; r.seen = {}; r.restored = false; r.stats = {}; r.reactAt = {};
  for (const p of r.players || []) {
    const i = AVATAR_GLYPHS.indexOf(p.emoji);
    p.avatar = i >= 0 ? i : 0;
    p.team = null; p.lobbyQ = null; p.answers = [];
  }
  if (r.final) r.final = { key: '', category: 'Family', awards: [], teams: null, ...r.final };
  return r as RoomState;
}

/** Deep copy, except blobs, which are immutable values and shared by reference. */
function cloneRoom(r: RoomState): RoomState {
  const { blobs, ...rest } = r;
  const c = JSON.parse(JSON.stringify(rest)) as RoomState; // also guarantees the state is plain JSON
  c.blobs = blobs;
  // Rooms saved before the owner removed "GOD" as a divine name come back as Jehovah (the default).
  if (c.settings && c.settings.divineName !== 'Jehovah' && c.settings.divineName !== 'Yahweh') c.settings.divineName = 'Jehovah';
  return c;
}

interface Cx { room: RoomState; now: number; effects: Effect[] }

export function playersList(room: RoomState): PlayerPub[] {
  return room.players.map(p => ({ ...sub(p), age: p.age, score: p.score, connected: p.connected, team: p.team }));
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
    end(extra) { endGame(cx, extra); },
    blob: <T>(key: string) => room.blobs[key] as T | undefined,
    setBlob(key, value) {
      const next = { ...room.blobs };
      if (value === undefined) delete next[key]; else next[key] = value;
      room.blobs = next;
    },
    settings: room.settings,
    draw: <P>(items: readonly Served<P>[], n: number) => draw(cx, items, n),
    custom: kind => room.custom.filter(c => c.kind === kind),
    stat(pid, key, n, mode = 'add') {
      const st = room.stats[pid] || (room.stats[pid] = {});
      const cur = st[key];
      if (mode === 'add') st[key] = (cur || 0) + n;
      else if (cur === undefined || (mode === 'min' ? n < cur : n > cur)) st[key] = n;
    },
  };
}

function draw<P>(cx: Cx, items: readonly Served<P>[], n: number): P[] {
  const { room } = cx;
  const gk = room.gameKey || '';
  const r = drawItems(items, n, room.settings.packsOff[gk] || [], room.seen[gk] || [], () => rng(cx));
  room.seen[gk] = r.seen.slice(-SEEN_CAP);
  return r.picked.map(x => fillDivine(x.payload, room.settings.divineName));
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
  const packs = packsOf(info.key, { includeDrafts: room.drafts });
  const off = room.settings.packsOff[info.key] || [];
  if (packs.length && packs.every(p => off.includes(p))) return `Turn on at least one ${info.name} pack in Settings`;
  room.stats = {};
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

function endGame(cx: Cx, extra?: Pick<FinalInfo, 'yearbook'>) {
  const { room } = cx;
  room.timers = [];
  const info = GAMES.find(g => g.key === room.gameKey);
  const board = leaderboard(room);
  board.forEach((p, i) => { room.totals[p.id] = (room.totals[p.id] || 0) + Math.max(0, 5 - i); });
  room.final = {
    game: info ? info.name : '', key: info ? info.key : '', emoji: info ? info.emoji : '', category: info ? info.category : 'Family',
    board, awards: awards(room, board), teams: teamScores(room), ...(extra?.yearbook ? { yearbook: extra.yearbook } : {}),
  };
  room.game = null;
  room.state = 'final';
  room.blobs = {}; // drawings are never kept past the game
}

/** End-of-game titles from the stats the game recorded. Ties go to the higher score. */
function awards(room: RoomState, board: PlayerPub[]): AwardWon[] {
  const defs = AWARDS[room.gameKey || ''] || [];
  // Derived stat: places climbed from a player's lowest point to their final place.
  board.forEach((p, i) => {
    const st = room.stats[p.id];
    if (st && st.lowRank) st.comeback = st.lowRank - (i + 1);
  });
  const out: AwardWon[] = [];
  for (const d of defs) {
    let best: PlayerPub | null = null; let bestV = 0;
    for (const p of board) {
      const v = room.stats[p.id]?.[d.stat];
      if (v === undefined) continue;
      if (d.best === 'max' && v < (d.atLeast ?? 1)) continue;
      if (!best || (d.best === 'max' ? v > bestV : v < bestV)) { best = p; bestV = v; }
    }
    const p = best && findPlayer(room, best.id);
    if (p) out.push({ title: d.title, desc: d.desc, player: sub(p) });
  }
  return out;
}

// ---------- Teams ----------
function connectedOn(room: RoomState, team: number, except?: Player) {
  return room.players.filter(x => x !== except && x.connected && x.team === team).length;
}
/** Puts one (new or returning) player on a team for the current mode. */
function placeOnTeam(room: RoomState, p: Player) {
  const m = room.settings.teams;
  if (m === 'off') p.team = null;
  else if (m === 'age') p.team = p.age === 'adult' ? 1 : 0;
  else if (p.team !== 0 && p.team !== 1) p.team = connectedOn(room, 0, p) <= connectedOn(room, 1, p) ? 0 : 1;
}
/** Re-forms every team (mode change, or the host reshuffles random teams). */
function assignTeams(cx: Cx) {
  const { room } = cx;
  const m = room.settings.teams;
  if (m === 'random') {
    for (const p of room.players) p.team = null;
    shuffle(room.players.filter(p => p.connected), () => rng(cx)).forEach((p, i) => { p.team = i % 2; });
    return;
  }
  if (m === 'choose') for (const p of room.players) p.team = null; // start balanced; players then pick
  for (const p of room.players) placeOnTeam(room, p);
}
/** Team score = average score per player, so uneven teams compete fairly. */
export function teamScores(room: RoomState): TeamScore[] | null {
  if (room.settings.teams === 'off') return null;
  const names = teamNames(room.settings.teams);
  return [0, 1].map(id => {
    const members = room.players.filter(p => p.team === id);
    const score = members.length ? Math.round(members.reduce((a, p) => a + p.score, 0) / members.length) : 0;
    return { id, name: names[id], color: TEAM_COLORS[id], score, members: members.map(p => p.id) };
  });
}

// ---------- Settings, custom content, saved memory ----------
const oneOf = <T>(v: unknown, list: readonly T[]): v is T => list.includes(v as T);

function applySettings(cur: Settings, patch: any): Settings {
  const n: Settings = { ...cur, packsOff: { ...cur.packsOff } };
  if (!patch || typeof patch !== 'object') return n;
  if (oneOf(patch.teams, ['off', 'age', 'random', 'choose'] as const)) n.teams = patch.teams;
  if (oneOf(patch.units, ['imperial', 'metric'] as const)) n.units = patch.units;
  if (oneOf(patch.translation, TRANSLATIONS)) n.translation = patch.translation;
  if (oneOf(patch.divineName, ['Jehovah', 'Yahweh'] as const)) n.divineName = patch.divineName;
  const dt = Number(patch.doodleTime);
  if (patch.doodleTime != null && oneOf(dt, [0, 60, 80] as const)) n.doodleTime = dt;
  if (oneOf(patch.kartMode, ['race', 'balloon', 'coins'] as const)) n.kartMode = patch.kartMode;
  if (oneOf(patch.kartTrack, ['random', 'meadow', 'beach', 'snow', 'candy', 'desert', 'space'] as const)) n.kartTrack = patch.kartTrack;
  if (patch.packsOff && typeof patch.packsOff === 'object') {
    for (const g of GAMES) {
      const v = patch.packsOff[g.key];
      if (Array.isArray(v)) n.packsOff[g.key] = v.filter(x => typeof x === 'string').map(x => x.slice(0, 40)).slice(0, 100);
    }
  }
  return n;
}

const cleanText = (s: unknown, max: number) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, max);

function addCustom(cx: Cx, kind: unknown, text: unknown, by: CustomItem['by'], pid?: string): string | null {
  const { room } = cx;
  if (!oneOf(kind, CUSTOM_KINDS)) return 'Pick fact, joke, word or prompt.';
  const t = cleanText(text, kind === 'word' ? 30 : 120);
  if (!t) return 'Type something first.';
  if (room.custom.some(c => c.kind === kind && c.text.toLowerCase() === t.toLowerCase())) return 'That one is already saved.';
  if (room.custom.length >= MAX_CUSTOM) return `The list is full (${MAX_CUSTOM}).`;
  let id: string;
  do { id = 'c' + Math.floor(rng(cx) * 36 ** 6).toString(36).padStart(6, '0'); } while (room.custom.some(c => c.id === id));
  room.custom.push({ id, kind, text: t, by, ...(pid ? { pid } : {}) });
  return null;
}

/** The TV's saved memory (from its localStorage) for a new room. Applied once per room. */
function restore(cx: Cx, msg: any) {
  const { room } = cx;
  if (room.restored) return;
  room.restored = true;
  room.settings = applySettings(room.settings, msg.settings);
  if (Array.isArray(msg.custom)) {
    for (const c of msg.custom.slice(0, MAX_CUSTOM)) {
      if (!c || !oneOf(c.kind, CUSTOM_KINDS)) continue;
      const t = cleanText(c.text, c.kind === 'word' ? 30 : 120);
      const id = cleanText(c.id, 12);
      if (!t || !/^c[0-9a-z]{1,11}$/.test(id) || room.custom.some(x => x.id === id || (x.kind === c.kind && x.text.toLowerCase() === t.toLowerCase()))) continue;
      room.custom.push({ id, kind: c.kind, text: t, by: c.by === 'player' ? 'player' : 'host' });
    }
  }
  if (msg.seen && typeof msg.seen === 'object') {
    for (const g of GAMES) {
      const v = msg.seen[g.key];
      if (Array.isArray(v)) room.seen[g.key] = v.filter(x => typeof x === 'string' && x.length <= 80).slice(-SEEN_CAP);
    }
  }
  assignTeams(cx);
}

const memory = (r: RoomState) => JSON.stringify([r.settings, r.custom, r.seen]);

// ---------- Lobby questions ----------
function nextLobbyQ(cx: Cx, p: Player) {
  const qs = lobbyQuestions(cx.room.drafts);
  const done = new Set(p.answers.map(a => a.id));
  let left = qs.filter(q => !done.has(q.id) && q.id !== p.lobbyQ);
  // One number question first (Guesstimate's room question needs them), then any question.
  const nums = left.filter(q => q.num);
  if (nums.length && !p.answers.some(a => a.n != null)) left = nums;
  p.lobbyQ = p.answers.length >= MAX_LOBBY_ANSWERS || !left.length ? null : left[Math.floor(rng(cx) * left.length)].id;
}

function lobbyAction(cx: Cx, p: Player, msg: any): unknown {
  const { room } = cx;
  if (msg.t === 'answer') {
    const q = lobbyQuestions(room.drafts).find(x => x.id === p.lobbyQ);
    const a = cleanText(msg.text, 80);
    if (!q || !a) return { error: 'Type an answer first.' };
    if (q.num) {
      const n = Number(a.replace(/[, ]/g, ''));
      if (!Number.isFinite(n) || n < 0 || n > q.num) return { error: `Type a number from 0 to ${q.num}.` };
      p.answers.push({ id: q.id, q: q.payload, a: String(n), n });
    } else p.answers.push({ id: q.id, q: q.payload, a });
    nextLobbyQ(cx, p);
    return { ok: true };
  }
  if (msg.t === 'skipQ') { nextLobbyQ(cx, p); return { ok: true }; }
  if (msg.t === 'team') {
    if (room.settings.teams !== 'choose') return { error: 'The host picks the teams.' };
    if (room.state === 'game') return { error: 'Switch teams between games.' };
    if (msg.team !== 0 && msg.team !== 1) return { error: 'Pick a team.' };
    p.team = msg.team;
    return { ok: true };
  }
  if (msg.t === 'custom') {
    if (room.state === 'game') return { error: 'Add these between games.' };
    const error = addCustom(cx, msg.kind, msg.text, 'player', p.id);
    return error ? { error } : { ok: true };
  }
  return { error: 'Unknown action' };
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
    p = {
      id: newPlayerId(cx), name, avatar: 0, emoji: '', color: AVATAR_COLORS[0],
      age: 'adult', score: 0, connected: false, conn: null, team: null, lobbyQ: null, answers: [],
    };
    room.players.push(p);
  }
  p.name = name;
  // Avatar slot; older clients send an emoji, which maps to its slot.
  const slot = Number.isInteger(data.avatar) ? Number(data.avatar) : AVATAR_GLYPHS.indexOf(String(data.emoji || ''));
  p.avatar = slot >= 0 && slot < AVATAR_GLYPHS.length ? slot : 0;
  p.emoji = AVATAR_GLYPHS[p.avatar];
  p.color = AVATAR_COLORS[p.avatar];
  p.age = data.age === 'kid' || data.age === 'teen' || data.age === 'adult' ? data.age : 'adult';
  p.connected = true;
  p.conn = conn;
  room.lastActive = cx.now;
  placeOnTeam(room, p);
  if (!p.lobbyQ && p.answers.length < MAX_LOBBY_ANSWERS) nextLobbyQ(cx, p);
  ensureLeader(room);
  handlers(cx)?.onPlayerJoin?.(p.id);
  return { ok: true, pid: p.id, code: room.code };
}

function isController(room: RoomState, ev: Extract<RoomEvent, { t: 'control' }>) {
  return ev.by.role === 'host' || room.leaderId === ev.by.pid;
}

/** Things only the TV can do: settings, packs, teams, custom content, restoring saved memory. */
function hostControl(cx: Cx, msg: any): string | null {
  const { room } = cx;
  switch (msg.t) {
    case 'settings': {
      if (room.state === 'game') return 'Change settings between games.';
      const before = room.settings.teams;
      room.settings = applySettings(room.settings, msg.patch);
      if (room.settings.teams !== before) assignTeams(cx);
      return null;
    }
    case 'pack': {
      if (room.state === 'game') return 'Change packs between games.';
      const g = GAMES.find(x => x.key === msg.game);
      const packs = g ? packsOf(g.key, { includeDrafts: room.drafts }) : [];
      if (!g || !packs.includes(msg.pack)) return 'Unknown pack';
      const off = new Set(room.settings.packsOff[g.key] || []);
      if (msg.on) off.delete(msg.pack); else off.add(msg.pack);
      if (packs.every(p => off.has(p))) return 'Keep at least one pack on.';
      room.settings.packsOff[g.key] = [...off];
      return null;
    }
    case 'shuffleTeams': {
      if (room.state === 'game') return 'Change teams between games.';
      if (room.settings.teams !== 'random') return 'Teams are not random.';
      assignTeams(cx);
      return null;
    }
    case 'setTeam': {
      if (room.state === 'game') return 'Change teams between games.';
      const p = findPlayer(room, msg.pid);
      if (!p || room.settings.teams === 'off' || (msg.team !== 0 && msg.team !== 1)) return 'Cannot move that player.';
      p.team = msg.team;
      return null;
    }
    case 'custom': {
      if (msg.remove) { room.custom = room.custom.filter(c => c.id !== msg.remove); return null; }
      return addCustom(cx, msg.kind, msg.text, 'host');
    }
    case 'restore': restore(cx, msg); return null;
  }
  return 'Unknown control';
}
const HOST_CONTROLS = ['settings', 'pack', 'shuffleTeams', 'setTeam', 'custom', 'restore'];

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
      else if (HOST_CONTROLS.includes(msg.t)) error = ev.by.role === 'host' ? hostControl(cx, msg) : 'Only the TV can do that.';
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
    case 'lobby': {
      const p = findPlayer(room, ev.pid);
      if (!p || !ev.msg) { broadcast = false; persist = 'none'; reply = { error: 'Not in this room' }; break; }
      room.lastActive = ev.now;
      reply = lobbyAction(cx, p, ev.msg);
      if ((reply as { error?: string }).error) { broadcast = false; persist = 'none'; }
      break;
    }
    case 'react': {
      broadcast = false; persist = 'none';
      const p = findPlayer(room, ev.pid);
      const e = REACTIONS[Number(ev.msg?.e)];
      if (!p || !p.connected || !e || ev.now - (room.reactAt[p.id] || 0) < REACT_GAP_MS) break;
      room.reactAt[p.id] = ev.now;
      cx.effects.push({ t: 'toHost', evt: 'reaction', data: { e, player: sub(p) } });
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
    case 'hostfast': {
      broadcast = false; persist = 'none';
      const h = handlers(cx);
      if (h?.onHostFast && ev.msg) h.onHostFast(ev.msg);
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
  // Settings, custom content and seen lists changed: the TV saves them on its device.
  if ((ev.t === 'control' || ev.t === 'lobby') && memory(room) !== memory(state)) {
    cx.effects.push({ t: 'toHost', evt: 'memory', data: { settings: room.settings, custom: room.custom.map(({ pid: _pid, ...c }) => c), seen: room.seen } }); // who wrote what stays in the room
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
  const base = {
    code: r.code, state: r.state, gameKey: r.gameKey, players: playersList(r), leaderId: r.leaderId, serverNow: now,
    settings: r.settings, teams: teamScores(r),
  };
  const h = handlers(cx);
  let hostView;
  if (r.state === 'game' && h) hostView = h.hostView();
  else if (r.state === 'final' && r.final) hostView = { type: 'final', ...r.final };
  else hostView = { type: 'lobby', totals: r.totals, answered: Object.fromEntries(r.players.map(p => [p.id, p.answers.length])) };
  const players: Views['players'] = [];
  for (const p of r.players) {
    if (!p.conn) continue;
    let pv;
    if (r.state === 'game' && h) pv = h.playerView(p.id) || { type: 'wait', msg: 'Look at the big screen!' };
    else if (r.state === 'final' && r.final) {
      const rank = r.final.board.findIndex(b => b.id === p.id) + 1;
      pv = {
        type: 'final', rank, score: p.score, total: r.final.board.length, game: r.final.game, key: r.final.key, category: r.final.category,
        titles: r.final.yearbook?.find(y => y.player.id === p.id)?.titles ?? null,
        awards: r.final.awards.filter(a => a.player.id === p.id).map(a => ({ title: a.title, desc: a.desc })),
      };
    } else {
      const q = p.lobbyQ ? lobbyQuestions(r.drafts).find(x => x.id === p.lobbyQ) : undefined;
      pv = { type: 'lobby', question: q ? { id: q.id, q: q.payload, num: q.num || null } : null, answered: p.answers.length, maxAnswers: MAX_LOBBY_ANSWERS };
    }
    const me = { ...sub(p), age: p.age, score: p.score, team: p.team, isLeader: r.leaderId === p.id };
    players.push({ pid: p.id, conn: p.conn, msg: { ...base, me, view: pv } });
  }
  return { host: { ...base, custom: r.custom, view: hostView }, players };
}

export type { Player };
