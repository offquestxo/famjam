// The PartyKart race simulation. Pure and deterministic: no clock, no Math.random,
// no I/O. The TV calls step() at a fixed 60 Hz with the latest phone inputs and
// renders the result; tests run whole races headless.
//
// Karts live in track coordinates: s = metres driven along the centre line (negative
// on the starting grid), d = metres right of the centre line, a = heading relative to
// the road (radians, + = pointing right). Corners pull the heading away from the road
// (a' = yaw - curvature * speed), so players have to steer through them.
//
// step() mutates the state it is given (it runs 60 times a second on the TV) and
// appends what happened to state.events; the caller drains them.
import { getTrack, gap, pose, BOX_LANES, CURB, PAD_HALF, WALL, type Track, type TrackId } from './track.ts';
import { rollItem, type ItemKind } from './items.ts';

export const DT = 1 / 60;
export const COUNTDOWN = 3;
/** Top speed on the road, m/s. About 30 s a lap on Meadow. */
export const VMAX = 27;
const ACC = 17, COAST = 5, BRAKE = 24, TURN = 2.1, STEER_RATE = 7, ASSIST = 0.7, MAX_A = 1.15;
const GRASS = 0.55, BOOST_X = 1.45, BOOST_T = 1.3, PAD_T = 1.1;
export const AIR_T = 0.75;
const SPIN_T = 1.2, INVULN_T = 1.6, SHIELD_T = 8, INK_T = 4, ROLL_T = 1.0, BOX_RESPAWN = 2.5;
const TRAP_LIFE = 45, MAX_TRAPS = 14, SHOT_SPEED = VMAX * 1.55, SHOT_LIFE = 6;
const FINISH_GRACE = 15, MAX_RACE = 240, KART_LEN = 2.8, KART_W = 2.3;

export interface RacerIn { id: string; name: string; color: string }
export interface RaceOpts {
  track: TrackId;
  laps?: number;
  racers: RacerIn[];
  /** CPU karts are added until the grid has this many (HANDOFF: fill to 4). */
  cpuFill?: number;
  seed: number;
  /** Demo mode (?autopilot=1): human karts with no input drive themselves. */
  autopilot?: boolean;
}

export interface Input { steer: number; gas: boolean; brake: boolean; /** Press counter: an item is used when it goes up. */ use: number }

export interface Kart {
  id: string; name: string; color: string; cpu: boolean;
  s: number; d: number; a: number; v: number; steer: number;
  lap: number; place: number; done: number | null;
  item: ItemKind | null; roll: number; usedSeq: number;
  boost: number; shield: number; spin: number; ink: number; air: number; invuln: number; offroad: boolean;
  input: Input; lastInput: number;
  /** CPU: speed factor, target lane, when to use its item. */
  skill: number; laneT: number; useAt: number;
  hits: number; taken: number; lowPlace: number;
}

export interface Trap { id: number; kind: 'banana'; s: number; d: number; owner: string; age: number }
export interface Shot { id: number; s: number; d: number; owner: string; target: string | null; age: number }

export type RaceEvent =
  | { t: 'go' }
  | { t: 'lap'; id: string; lap: number }
  | { t: 'finalLap'; id: string }
  | { t: 'finish'; id: string; place: number }
  | { t: 'lead'; id: string }
  | { t: 'box'; id: string }
  | { t: 'item'; id: string; item: ItemKind }
  | { t: 'use'; id: string; item: ItemKind }
  | { t: 'hit'; id: string; by: string | null; item: 'banana' | 'shot' }
  | { t: 'blocked'; id: string }
  | { t: 'incoming'; id: string }
  | { t: 'inked'; id: string; by: string }
  | { t: 'boost'; id: string; pad: boolean }
  | { t: 'jump'; id: string }
  | { t: 'bump'; id: string }
  | { t: 'end' };

export interface RaceState {
  track: TrackId; laps: number; autopilot: boolean;
  /** Race clock, seconds: negative during the countdown. */
  t: number;
  phase: 'countdown' | 'race' | 'done';
  karts: Kart[];
  traps: Trap[];
  shots: Shot[];
  /** Per item box: seconds until it is back (0 = there). Row-major over track.boxes x BOX_LANES. */
  boxes: number[];
  seed: number; nextId: number;
  firstDone: number | null; leader: string | null;
  events: RaceEvent[];
}

const CPU_NAMES = ['Zippy', 'Bolt', 'Pip', 'Turbo', 'Dash', 'Nova', 'Rocket'];
const CPU_COLORS = ['#ff8c42', '#9b5de5', '#2ec4b6', '#ffb627', '#4d96ff', '#ff4d6d', '#06d6a0'];

// mulberry32, state kept in RaceState.seed
function rand(st: RaceState): number {
  st.seed = (st.seed + 0x6d2b79f5) | 0;
  let t = st.seed;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

const noInput = (): Input => ({ steer: 0, gas: false, brake: false, use: 0 });
const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);

export function createRace(o: RaceOpts): RaceState {
  const st: RaceState = {
    track: o.track, laps: o.laps ?? 3, autopilot: !!o.autopilot, t: -COUNTDOWN, phase: 'countdown',
    karts: [], traps: [], shots: [], boxes: [], seed: o.seed | 0, nextId: 1, firstDone: null, leader: null, events: [],
  };
  const tr = getTrack(o.track);
  st.boxes = new Array(tr.boxes.length * BOX_LANES.length).fill(0);
  const humans = o.racers.slice(0, 8);
  const used = new Set(humans.map(r => r.color.toLowerCase()));
  const fill = Math.max(0, Math.min(8, o.cpuFill ?? 4) - humans.length);
  const cpus: RacerIn[] = [];
  for (let i = 0; i < fill; i++) {
    const color = CPU_COLORS.find(c => !used.has(c) && !cpus.some(x => x.color === c)) || CPU_COLORS[i];
    cpus.push({ id: `cpu-${i + 1}`, name: CPU_NAMES[i], color });
  }
  // Grid: humans in random order, CPUs at the back. Two columns, 7 m between rows.
  const order = humans.slice();
  for (let i = order.length - 1; i > 0; i--) { const j = Math.floor(rand(st) * (i + 1)); [order[i], order[j]] = [order[j], order[i]]; }
  [...order, ...cpus].forEach((r, i) => {
    const cpu = cpus.includes(r);
    st.karts.push({
      id: r.id, name: r.name, color: r.color, cpu,
      s: -4 - Math.floor(i / 2) * 7, d: i % 2 ? 3.2 : -3.2, a: 0, v: 0, steer: 0,
      lap: 1, place: i + 1, done: null,
      item: null, roll: 0, usedSeq: 0,
      boost: 0, shield: 0, spin: 0, ink: 0, air: 0, invuln: 0, offroad: false,
      input: noInput(), lastInput: -99,
      skill: cpu ? 0.86 + rand(st) * 0.08 : 1, laneT: i % 2 ? 3.2 : -3.2, useAt: 0,
      hits: 0, taken: 0, lowPlace: i + 1,
    });
  });
  return st;
}

/** Latest gamepad state from a phone. `use` is a press counter, so a lost packet never double-fires. */
export function setInput(st: RaceState, id: string, inp: Partial<Input>) {
  const k = st.karts.find(x => x.id === id);
  if (!k || k.cpu) return;
  k.input = {
    steer: clamp(Number(inp.steer) || 0, -1, 1),
    gas: !!inp.gas, brake: !!inp.brake,
    use: Math.max(k.input.use, Math.floor(Number(inp.use) || 0)),
  };
  if (k.input.steer || k.input.gas || k.input.brake) k.lastInput = st.t;
}

/** Karts in race order: finishers by time, then by distance driven. */
export function standings(st: RaceState): Kart[] {
  return st.karts.slice().sort((a, b) =>
    a.done !== null && b.done !== null ? a.done - b.done : a.done !== null ? -1 : b.done !== null ? 1 : b.s - a.s);
}

export function step(st: RaceState, dt = DT) {
  if (st.phase === 'done') return;
  const tr = getTrack(st.track);
  const prevT = st.t;
  st.t += dt;
  if (st.phase === 'countdown') {
    if (st.t < 0) return;
    st.phase = 'race';
    st.events.push({ t: 'go' });
    if (prevT < 0) dt = st.t; // only the part of the step after GO
  }
  for (const k of st.karts) driveKart(st, tr, k, dt);
  collideKarts(st, tr);
  updateTraps(st, tr, dt);
  updateShots(st, tr, dt);
  updateBoxes(st, tr, dt);
  updatePlaces(st);
  // Finish: everyone home, or a grace period after the winner, or a hard cap.
  const allDone = st.karts.every(k => k.done !== null);
  const humansDone = st.karts.some(k => !k.cpu) && st.karts.every(k => k.cpu || k.done !== null);
  if (allDone || (st.firstDone !== null && (st.t - st.firstDone > FINISH_GRACE || (humansDone && st.t - st.firstDone > 3))) || st.t > MAX_RACE) {
    st.phase = 'done';
    st.events.push({ t: 'end' });
  }
}

/** Run until the race ends (tests, server-side previews). */
export function runToEnd(st: RaceState, maxSteps = 60 * 400) {
  for (let i = 0; i < maxSteps && st.phase !== 'done'; i++) step(st);
  return st;
}

function controls(st: RaceState, tr: Track, k: Kart): Input {
  const idle = st.autopilot && !k.cpu && st.t - k.lastInput > 2;
  return k.cpu || idle ? cpuInput(st, tr, k) : k.input;
}

function driveKart(st: RaceState, tr: Track, k: Kart, dt: number) {
  for (const key of ['boost', 'shield', 'spin', 'ink', 'air', 'invuln'] as const) if (k[key] > 0) k[key] = Math.max(0, k[key] - dt);
  if (k.roll > 0) {
    k.roll -= dt;
    if (k.roll <= 0) {
      k.roll = 0;
      k.item = rollItem(k.place, st.karts.length, rand(st));
      if (k.cpu || st.autopilot) k.useAt = st.t + 1 + rand(st) * 4;
      st.events.push({ t: 'item', id: k.id, item: k.item });
    }
  }
  const finished = k.done !== null;
  const inp = finished ? { steer: 0, gas: true, brake: false, use: k.input.use } : controls(st, tr, k);
  // Use item on a new press (humans) or when the CPU decides to.
  if (k.item && !finished && st.phase === 'race') {
    const auto = k.cpu || (st.autopilot && st.t - k.lastInput > 2);
    if (auto ? st.t >= k.useAt && cpuWantsUse(st, tr, k) : inp.use > k.usedSeq) useItem(st, tr, k);
  }
  if (!k.cpu) k.usedSeq = Math.max(k.usedSeq, k.input.use);

  const p = pose(tr, k.s, k.d);
  const spinning = k.spin > 0;
  const want = spinning ? 0 : clamp(inp.steer, -1, 1);
  k.steer += clamp(want - k.steer, -STEER_RATE * dt, STEER_RATE * dt);
  const ink = k.cpu && k.ink > 0 ? 0.9 : 1;
  const max = VMAX * (finished ? 0.6 : 1) * (k.offroad && k.air <= 0 ? GRASS : 1) * (k.boost > 0 ? BOOST_X : 1) * ink;
  if (spinning) k.v *= Math.exp(-2.2 * dt);
  else if (k.boost > 0) k.v += ACC * 1.6 * dt;
  else if (inp.brake) k.v -= BRAKE * dt;
  else if (inp.gas) k.v += ACC * (1 - k.v / max) * dt;
  else k.v -= COAST * dt;
  if (k.v > max) k.v -= (k.v - max) * Math.min(1, 3 * dt);
  k.v = Math.max(0, k.v);

  const steerable = k.air <= 0 && !spinning;
  const yaw = steerable ? k.steer * TURN * Math.min(1, k.v / 8) : 0;
  const denom = Math.max(0.35, 1 - p.k * k.d);
  const ds = (k.v * Math.cos(k.a)) / denom;
  k.a += (yaw - p.k * ds - (steerable ? k.a * ASSIST : 0)) * dt;
  if (spinning) k.a *= Math.exp(-3 * dt);
  k.a = clamp(k.a, -MAX_A, MAX_A);
  const s0 = k.s;
  k.s += ds * dt;
  k.d += k.v * Math.sin(k.a) * dt;
  if (Math.abs(k.d) > WALL) {
    k.d = Math.sign(k.d) * WALL;
    if (Math.sign(k.a) === Math.sign(k.d)) k.a *= -0.3;
    if (k.v > 6) { k.v *= 0.8; st.events.push({ t: 'bump', id: k.id }); }
  }
  k.offroad = Math.abs(k.d) > CURB;

  if (st.phase !== 'race') return;
  // Pads and ramps: crossed this step, near the middle of the road.
  for (const u of tr.pads) if (crossed(tr, s0, k.s, u * tr.L) && Math.abs(k.d) < PAD_HALF + 0.6) {
    k.boost = Math.max(k.boost, PAD_T); st.events.push({ t: 'boost', id: k.id, pad: true });
  }
  for (const u of tr.ramps) if (crossed(tr, s0, k.s, u * tr.L) && Math.abs(k.d) < 3.6 && k.v > 8) {
    k.air = AIR_T; st.events.push({ t: 'jump', id: k.id });
  }
  // Laps.
  if (!finished && Math.floor(k.s / tr.L) > Math.floor(s0 / tr.L) && k.s > 0) {
    const lapsDone = Math.floor(k.s / tr.L);
    if (lapsDone >= st.laps) {
      k.done = st.t;
      if (st.firstDone === null) st.firstDone = st.t;
      const place = st.karts.filter(x => x.done !== null).length;
      k.place = place;
      st.events.push({ t: 'finish', id: k.id, place });
    } else {
      k.lap = lapsDone + 1;
      st.events.push({ t: 'lap', id: k.id, lap: k.lap });
      if (k.lap === st.laps) st.events.push({ t: 'finalLap', id: k.id });
    }
  }
}

/** Did a kart going from s0 to s1 pass the point at distance `at` on the loop? */
function crossed(tr: Track, s0: number, s1: number, at: number) {
  if (s1 <= s0) return false;
  const n0 = Math.floor((s0 - at) / tr.L), n1 = Math.floor((s1 - at) / tr.L);
  return n1 > n0;
}

function useItem(st: RaceState, tr: Track, k: Kart) {
  const item = k.item!;
  k.item = null;
  st.events.push({ t: 'use', id: k.id, item });
  if (item === 'boost') { k.boost = Math.max(k.boost, BOOST_T); st.events.push({ t: 'boost', id: k.id, pad: false }); }
  else if (item === 'shield') k.shield = SHIELD_T;
  else if (item === 'banana') {
    st.traps.push({ id: st.nextId++, kind: 'banana', s: k.s - 3.2, d: k.d, owner: k.id, age: 0 });
    if (st.traps.length > MAX_TRAPS) st.traps.shift();
  } else if (item === 'shot') {
    const ahead = standings(st).filter(x => x.done === null);
    const i = ahead.indexOf(k);
    const target = i > 0 ? ahead[i - 1] : null;
    st.shots.push({ id: st.nextId++, s: k.s + KART_LEN, d: k.d, owner: k.id, target: target?.id ?? null, age: 0 });
    if (target) st.events.push({ t: 'incoming', id: target.id });
  } else if (item === 'ink') {
    for (const o of st.karts) if (o !== k && o.done === null && o.s > k.s) {
      if (o.shield > 0) { o.shield = 0; st.events.push({ t: 'blocked', id: o.id }); continue; }
      o.ink = INK_T;
      st.events.push({ t: 'inked', id: o.id, by: k.id });
    }
  }
}

/** A kart runs into a trap or a shot. Shields and the short safety window after a hit block it. */
function hitKart(st: RaceState, k: Kart, by: string | null, item: 'banana' | 'shot') {
  if (k.invuln > 0 || k.done !== null) return false;
  if (k.shield > 0) { k.shield = 0; k.invuln = 0.5; st.events.push({ t: 'blocked', id: k.id }); return true; }
  k.spin = SPIN_T; k.invuln = INVULN_T; k.taken++;
  const owner = by ? st.karts.find(x => x.id === by) : null;
  if (owner && owner !== k) owner.hits++;
  st.events.push({ t: 'hit', id: k.id, by, item });
  return true;
}

function collideKarts(st: RaceState, tr: Track) {
  const ks = st.karts;
  for (let i = 0; i < ks.length; i++) for (let j = i + 1; j < ks.length; j++) {
    const a = ks[i], b = ks[j];
    if (a.air > 0 || b.air > 0) continue;
    const g = gap(tr, a.s, b.s), dd = b.d - a.d;
    if (Math.abs(g) > KART_LEN || Math.abs(dd) > KART_W) continue;
    // Push apart sideways; the kart behind loses a little speed.
    const push = (KART_W - Math.abs(dd)) / 2 + 0.05, dir = dd >= 0 ? 1 : -1;
    const wa = a.boost > 0 || a.shield > 0 ? 0.3 : 1, wb = b.boost > 0 || b.shield > 0 ? 0.3 : 1;
    a.d -= dir * push * wa; b.d += dir * push * wb;
    const back = g > 0 ? a : b;
    back.v *= 0.97;
  }
}

function updateTraps(st: RaceState, tr: Track, dt: number) {
  st.traps = st.traps.filter(tp => {
    tp.age += dt;
    if (tp.age > TRAP_LIFE) return false;
    for (const k of st.karts) {
      if (k.air > 0 || (k.id === tp.owner && tp.age < 1)) continue;
      if (Math.abs(gap(tr, k.s, tp.s)) < 1.6 && Math.abs(k.d - tp.d) < 1.7) {
        hitKart(st, k, tp.owner, 'banana');
        return false; // a trap is used up even when a shield blocks it
      }
    }
    return true;
  });
}

function updateShots(st: RaceState, tr: Track, dt: number) {
  st.shots = st.shots.filter(sh => {
    sh.age += dt;
    if (sh.age > SHOT_LIFE) return false;
    const tg = sh.target ? st.karts.find(k => k.id === sh.target) : null;
    if (tg && tg.done === null) {
      const g = gap(tr, sh.s, tg.s);
      sh.s += Math.min(SHOT_SPEED * dt, Math.max(0, g) + SHOT_SPEED * dt * 0.2);
      // Home in sideways once it is close.
      const reach = clamp(1 - Math.abs(g) / 40, 0.05, 1);
      sh.d += clamp(tg.d - sh.d, -14 * dt * reach, 14 * dt * reach);
    } else {
      sh.s += SHOT_SPEED * dt;
    }
    for (const k of st.karts) {
      if (k.id === sh.owner && sh.age < 0.6) continue;
      if (k.air > 0) continue;
      if (Math.abs(gap(tr, k.s, sh.s)) < 1.9 && Math.abs(k.d - sh.d) < 1.9) { hitKart(st, k, sh.owner, 'shot'); return false; }
    }
    // Shots knock out traps they run into.
    const ti = st.traps.findIndex(tp => Math.abs(gap(tr, tp.s, sh.s)) < 1.4 && Math.abs(tp.d - sh.d) < 1.4);
    if (ti >= 0) { st.traps.splice(ti, 1); return false; }
    return true;
  });
}

function updateBoxes(st: RaceState, tr: Track, dt: number) {
  for (let i = 0; i < st.boxes.length; i++) {
    if (st.boxes[i] > 0) { st.boxes[i] = Math.max(0, st.boxes[i] - dt); continue; }
    const at = tr.boxes[Math.floor(i / BOX_LANES.length)] * tr.L, lane = BOX_LANES[i % BOX_LANES.length];
    for (const k of st.karts) {
      if (k.done !== null || k.air > 0) continue;
      if (Math.abs(gap(tr, k.s, at)) < 1.8 && Math.abs(k.d - lane) < 2) {
        st.boxes[i] = BOX_RESPAWN;
        if (!k.item && k.roll <= 0) { k.roll = ROLL_T; st.events.push({ t: 'box', id: k.id }); }
        break;
      }
    }
  }
}

function updatePlaces(st: RaceState) {
  const order = standings(st);
  order.forEach((k, i) => {
    if (k.done === null) k.place = i + 1;
    if (st.phase === 'race' && st.t > 5) k.lowPlace = Math.max(k.lowPlace, k.place);
  });
  const lead = order[0];
  if (st.phase === 'race' && lead && lead.id !== st.leader) {
    if (st.leader !== null && st.t > 3) st.events.push({ t: 'lead', id: lead.id });
    st.leader = lead.id;
  }
}

// ---------- CPU drivers ----------

function cpuInput(st: RaceState, tr: Track, k: Kart): Input {
  if (st.phase !== 'race') return { steer: 0, gas: false, brake: false, use: 0 };
  // Pick a lane every so often: the inside of the next corner, a box, or away from a trap.
  const look = 14 + k.v * 0.7;
  const ahead = pose(tr, k.s + look);
  if (rand(st) < DT * 0.8) k.laneT = clamp(-Math.sign(ahead.k) * Math.min(4.5, Math.abs(ahead.k) * 160) + (rand(st) - 0.5) * 5, -5, 5);
  if (!k.item && k.roll <= 0) {
    for (const u of tr.boxes) { const g = gap(tr, k.s, u * tr.L); if (g > 0 && g < 40) { k.laneT = BOX_LANES.reduce((b, l) => Math.abs(l - k.d) < Math.abs(b - k.d) ? l : b, 0); break; } }
  }
  for (const tp of st.traps) { const g = gap(tr, k.s, tp.s); if (g > 0 && g < 25 && Math.abs(tp.d - k.laneT) < 2.4) k.laneT = clamp(tp.d + (tp.d > 0 ? -4 : 4), -5.5, 5.5); }
  for (const pd of tr.pads) { const g = gap(tr, k.s, pd * tr.L); if (g > 0 && g < 30 && k.skill > 0.9) k.laneT = 0; }
  // Steer: feed-forward for the bend plus a correction toward the target lane.
  const here = pose(tr, k.s + 4);
  const wantA = Math.atan2(k.laneT - k.d, look);
  const ff = (here.k * k.v) / TURN;
  const steer = clamp(ff + 2.6 * (wantA - k.a) + (k.ink > 0 ? Math.sin(st.t * 5) * 0.4 : 0), -1, 1);
  // Speed: a CPU drives at its skill, and a little faster when it is behind the humans.
  const humans = st.karts.filter(x => !x.cpu);
  const bestHuman = humans.length ? Math.max(...humans.map(x => x.s)) : k.s;
  const rubber = clamp((bestHuman - k.s) / 120, -0.08, 0.06);
  const gas = k.v < VMAX * clamp(k.skill + rubber, 0.75, 1);
  return { steer, gas, brake: false, use: 0 };
}

function cpuWantsUse(st: RaceState, tr: Track, k: Kart): boolean {
  if (k.item === 'shot') return st.karts.some(o => o !== k && o.done === null && o.s > k.s && o.s - k.s < 80);
  if (k.item === 'boost') return Math.abs(pose(tr, k.s + 20).k) < 0.012;
  return true;
}

// ---------- Views ----------

/** World position and heading of a kart (for the 3D view and the mini-map). */
export function kartPose(st: RaceState, k: Kart) {
  const tr = getTrack(st.track);
  const p = pose(tr, k.s, k.d);
  return { x: p.x, z: p.z, yaw: Math.atan2(p.tz, p.tx) + k.a };
}
