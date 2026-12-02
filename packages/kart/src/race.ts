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
import { getTrack, gap, pose, surfaceAt, moverD, BOX_LANES, CURB, MOVER_R, PAD_HALF, SC_EDGE, SC_WALL, WALL, type Path, type Surface, type Track, type TrackId } from './track.ts';
import { bodyOf, bodyStats } from './bodies.ts';
import { ITEM_CHARGES, rollItem, type ItemKind } from './items.ts';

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
// Phase 8a (owner approved): rails, unstick, bumping, shove, drift and the new items.
/** Rail scrape keeps this much speed; a kart crawling with gas held this long gets put back on the road. */
const RAIL_KEEP = 0.9, STUCK_V = 3, STUCK_T = 1.5;
/** Side-shove: a quick double tap left or right. Sideways speed, how long it hits harder, cooldown. */
export const SHOVE_V = 9, SHOVE_T = 0.35, SHOVE_CD = 2;
/** Drift: hold brake while steering at speed. Spark levels and their mini-boosts. */
export const DRIFT_V = 14, DRIFT_L1 = 0.8, DRIFT_L2 = 1.6, MINI_1 = 0.5, MINI_2 = 0.9;
const HONK_R = 10, HONK_KICK = 12, BUBBLE_T = 1.0, BUBBLE_LIFE = 25, BUMPER_LIFE = 20, BUMPER_KICK = 14;
export const SPRING_T = 1.3, ROCKET_T = 3, ROCKET_X = 1.6;
// Phase 8b (owner approved): surfaces, moving obstacles, shortcuts, low gravity, Coin rush.
/** Ice keeps this much grip; sand caps speed at this fraction. Low gravity: jumps last this much longer. */
const ICE_GRIP = 0.5, SAND = 0.72, LOW_GRAV = 1.7, MOVER_KICK = 12;
/** Coin rush: 2 minutes; coins every COIN_GAP m in turn across three lanes; dropped coins last a while. */
export const COIN_T = 120, COIN_GAP = 24, COIN_RESPAWN = 8, COIN_DROP = 3, DROP_LIFE = 12;
const COIN_LANES = [-4, 0, 4];
export type KartMode = 'race' | 'coins';

export interface RacerIn { id: string; name: string; color: string; /** Kart body 1..4 (default 1). */ body?: number }
export interface RaceOpts {
  track: TrackId;
  /** Race (default) or Coin rush: 2 minutes, most coins wins. */
  mode?: KartMode;
  laps?: number;
  racers: RacerIn[];
  /** CPU karts are added until the grid has this many (HANDOFF: fill to 4). */
  cpuFill?: number;
  seed: number;
  /** Demo mode (?autopilot=1): human karts with no input drive themselves. */
  autopilot?: boolean;
}

export interface Input {
  steer: number; gas: boolean; brake: boolean;
  /** Press counter: an item is used when it goes up. */ use: number;
  /** Press counter for the side-shove, and its direction (-1 left, 1 right). */ shove?: number; shoveDir?: number;
}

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
  /** Uses left of the held item (Triple boost). */ charges: number;
  /** Sideways speed from bumps, shoves and honks (m/s, decays). */ kick: number;
  shoveT: number; shoveCd: number; shoveSeq: number; bumpCd: number; stuck: number;
  /** Drift charge (s) and direction; 0 when not drifting. */ drift: number; driftDir: number;
  /** Floating in a bubble (s); Rocket ride (s). */ float: number; rocket: number;
  bumps: number;
  /** Kart body and what it does to top speed, acceleration and turning. */
  body: number; vmax: number; acc: number; turn: number;
  /** 0 = main loop, 1 = on the shortcut (ps metres along it; scBase = lap distance where it left). */
  path: 0 | 1; ps: number; scBase: number; scTry: number;
  /** What it is driving on (for the view and phones). */ surface: Surface | null;
  /** Jump length of the current jump (s). */ airMax: number;
  /** Coin rush. */ coins: number; coinsMax: number;
  /** Lap timing (s): when this lap started, the best full lap so far (null until one is done). */ lapStart: number; bestLap: number | null;
}

export interface Trap { id: number; kind: 'banana' | 'bubble' | 'bumper'; s: number; d: number; owner: string; age: number; path: 0 | 1 }
export interface Bonk { id: number; s: number; d: number; owner: string; target: string | null; age: number }
/** Coin rush: a coin spot (back after a while) or a dropped coin (gone after a while). */
export interface Coin { id: number; s: number; d: number; path: 0 | 1; wait: number; drop: boolean; age: number }

export type RaceEvent =
  | { t: 'go' }
  | { t: 'lap'; id: string; lap: number }
  | { t: 'finalLap'; id: string }
  | { t: 'finish'; id: string; place: number }
  | { t: 'lead'; id: string }
  | { t: 'box'; id: string }
  | { t: 'item'; id: string; item: ItemKind }
  | { t: 'use'; id: string; item: ItemKind }
  | { t: 'hit'; id: string; by: string | null; item: 'banana' | 'bonk' }
  | { t: 'blocked'; id: string }
  | { t: 'incoming'; id: string }
  | { t: 'inked'; id: string; by: string }
  | { t: 'boost'; id: string; pad: boolean }
  | { t: 'jump'; id: string }
  | { t: 'bump'; id: string; with?: string; power?: number }
  | { t: 'shove'; id: string; dir: number }
  | { t: 'unstick'; id: string }
  | { t: 'honked'; id: string; by: string }
  | { t: 'bubbled'; id: string; by: string }
  | { t: 'miniBoost'; id: string; level: number }
  | { t: 'popped'; id: string }
  | { t: 'mover'; id: string; kind: 'gumdrop' | 'crab' }
  | { t: 'shortcut'; id: string }
  | { t: 'coin'; id: string; n: number }
  | { t: 'dropCoins'; id: string; n: number }
  | { t: 'timeLeft'; s: number }
  | { t: 'end' };

export interface RaceState {
  track: TrackId; mode: KartMode; laps: number; autopilot: boolean;
  /** Race clock, seconds: negative during the countdown. */
  t: number;
  phase: 'countdown' | 'race' | 'done';
  karts: Kart[];
  traps: Trap[];
  bonks: Bonk[];
  /** Per item box: seconds until it is back (0 = there). Row-major over track.boxes x BOX_LANES. */
  boxes: number[];
  /** Coin rush coins (empty in a race). */
  coins: Coin[];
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
  const mode: KartMode = o.mode === 'coins' ? 'coins' : 'race';
  const st: RaceState = {
    track: o.track, mode, laps: mode === 'coins' ? 999 : o.laps ?? 3, autopilot: !!o.autopilot, t: -COUNTDOWN, phase: 'countdown',
    karts: [], traps: [], bonks: [], boxes: [], coins: [], seed: o.seed | 0, nextId: 1, firstDone: null, leader: null, events: [],
  };
  const tr = getTrack(o.track);
  st.boxes = new Array(tr.boxes.length * BOX_LANES.length).fill(0);
  if (mode === 'coins') {
    // Coin spots along the loop, skipping the start, the boxes, pads and ramps; a few along the shortcut too.
    const busy = [0, ...tr.boxes, ...tr.pads, ...tr.ramps, ...(tr.movers || []).map(m => m.u)].map(u => u * tr.L);
    for (let s = COIN_GAP, i = 0; s < tr.L - 10; s += COIN_GAP, i++) {
      if (busy.some(b => Math.abs(gap(tr, s, b)) < 8)) continue;
      st.coins.push({ id: st.nextId++, s, d: COIN_LANES[i % 3], path: 0, wait: 0, drop: false, age: 0 });
    }
    if (tr.sc) for (let f = 0.25; f < 0.9; f += 0.25) st.coins.push({ id: st.nextId++, s: tr.sc.sFrom + f * (tr.sc.sTo - tr.sc.sFrom), d: 0, path: 1, wait: 0, drop: false, age: 0 });
  }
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
    const body = cpu ? 1 + (i % 4) : bodyOf(r.body).id, bs = bodyStats(body);
    st.karts.push({
      id: r.id, name: r.name, color: r.color, cpu,
      s: -4 - Math.floor(i / 2) * 7, d: i % 2 ? 3.2 : -3.2, a: 0, v: 0, steer: 0,
      lap: 1, place: i + 1, done: null,
      item: null, roll: 0, usedSeq: 0,
      boost: 0, shield: 0, spin: 0, ink: 0, air: 0, invuln: 0, offroad: false,
      input: noInput(), lastInput: -99,
      skill: cpu ? 0.86 + rand(st) * 0.08 : 1, laneT: i % 2 ? 3.2 : -3.2, useAt: 0,
      hits: 0, taken: 0, lowPlace: i + 1,
      charges: 0, kick: 0, shoveT: 0, shoveCd: 0, shoveSeq: 0, bumpCd: 0, stuck: 0, drift: 0, driftDir: 0, float: 0, rocket: 0, bumps: 0,
      body, vmax: VMAX * bs.vmax, acc: ACC * bs.acc, turn: TURN * bs.turn,
      path: 0, ps: 0, scBase: 0, scTry: -99, surface: null, airMax: AIR_T, coins: 0, coinsMax: 0, lapStart: 0, bestLap: null,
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
    shove: Math.max(k.input.shove || 0, Math.floor(Number(inp.shove) || 0)),
    shoveDir: Number(inp.shoveDir) < 0 ? -1 : 1,
  };
  if (k.input.steer || k.input.gas || k.input.brake) k.lastInput = st.t;
}

/** Karts in race order: finishers by time, then by distance driven (Coin rush: most coins, then distance). */
export function standings(st: RaceState): Kart[] {
  if (st.mode === 'coins') return st.karts.slice().sort((a, b) => b.coins - a.coins || b.s - a.s);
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
  updateMovers(st, tr);
  updateTraps(st, tr, dt);
  updateBonks(st, tr, dt);
  updateBoxes(st, tr, dt);
  if (st.mode === 'coins') updateCoins(st, tr, dt);
  updatePlaces(st);
  if (st.mode === 'coins') {
    if (prevT < COIN_T - 30 && st.t >= COIN_T - 30) st.events.push({ t: 'timeLeft', s: 30 });
    if (st.t >= COIN_T) { st.phase = 'done'; st.events.push({ t: 'end' }); }
    return;
  }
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
  if (k.rocket > 0) return { ...cpuInput(st, tr, k), gas: true, brake: false, use: k.input.use, shove: k.input.shove };
  return k.cpu || idle ? cpuInput(st, tr, k) : k.input;
}

function driveKart(st: RaceState, tr: Track, k: Kart, dt: number) {
  for (const key of ['boost', 'shield', 'spin', 'ink', 'air', 'invuln', 'shoveT', 'shoveCd', 'bumpCd', 'float', 'rocket'] as const) if (k[key] > 0) k[key] = Math.max(0, k[key] - dt);
  if (k.roll > 0) {
    k.roll -= dt;
    if (k.roll <= 0) {
      k.roll = 0;
      k.item = rollItem(k.place, st.karts.length, rand(st));
      k.charges = ITEM_CHARGES[k.item] ?? 1;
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
  // Side-shove on a new double tap (humans) or when a CPU has someone right beside it.
  if (!finished && st.phase === 'race') {
    const auto = k.cpu || (st.autopilot && st.t - k.lastInput > 2);
    let dir = 0;
    if (auto) {
      if (k.shoveCd <= 0 && rand(st) < dt * 0.5) {
        const near = st.karts.find(o => o !== k && o.done === null && Math.abs(gap(tr, k.s, o.s)) < KART_LEN && Math.abs(o.d - k.d) < 4.5);
        if (near) dir = near.d >= k.d ? 1 : -1;
      }
    } else if ((k.input.shove || 0) > k.shoveSeq) { k.shoveSeq = k.input.shove || 0; dir = k.input.shoveDir || 1; }
    if (dir && k.shoveCd <= 0 && k.air <= 0 && k.spin <= 0 && k.float <= 0) {
      k.kick = dir * SHOVE_V; k.shoveT = SHOVE_T; k.shoveCd = SHOVE_CD;
      st.events.push({ t: 'shove', id: k.id, dir });
    }
  }

  const sc = k.path === 1 ? tr.sc : null;
  const road: Path = sc || tr;
  const p = pose(road, sc ? k.ps : k.s, k.d);
  k.surface = k.air > 0 ? null : sc ? sc.surface ?? null : surfaceAt(tr, k.s, k.d);
  const ice = k.surface === 'ice' ? ICE_GRIP : 1;
  const spinning = k.spin > 0;
  const want = spinning ? 0 : clamp(inp.steer, -1, 1);
  k.steer += clamp(want - k.steer, -STEER_RATE * dt, STEER_RATE * dt);
  const inkSlow = k.cpu && k.ink > 0 ? 0.9 : 1;
  const ground = k.air > 0 || k.rocket > 0 ? 1 : k.offroad ? GRASS : k.surface === 'sand' ? SAND : 1;
  const max = k.vmax * (finished ? 0.6 : 1) * ground * (k.rocket > 0 ? ROCKET_X : k.boost > 0 ? BOOST_X : 1)
    * (k.float > 0 ? 0.7 : 1) * inkSlow;
  // Drift: brake + steer at speed. It keeps the speed, turns tighter and charges a mini-boost.
  const auto = k.cpu || k.rocket > 0 || (st.autopilot && st.t - k.lastInput > 2);
  const drifting = !auto && !finished && inp.brake && Math.abs(inp.steer) > 0.5 && k.v > DRIFT_V && k.air <= 0 && !spinning && k.float <= 0;
  if (drifting) {
    if (!k.drift) k.driftDir = Math.sign(inp.steer);
    k.drift += dt * (k.turn / TURN);
  } else if (k.drift) {
    const level = k.drift >= DRIFT_L2 ? 2 : k.drift >= DRIFT_L1 ? 1 : 0;
    if (level && st.phase === 'race') { k.boost = Math.max(k.boost, level === 2 ? MINI_2 : MINI_1); st.events.push({ t: 'miniBoost', id: k.id, level }); }
    k.drift = 0; k.driftDir = 0;
  }
  if (spinning) k.v *= Math.exp(-2.2 * dt);
  else if (k.boost > 0 || k.rocket > 0) k.v += k.acc * 1.6 * dt;
  else if (drifting) k.v -= 1.5 * dt;
  else if (inp.brake) k.v -= BRAKE * ice * dt;
  else if (inp.gas) k.v += k.acc * (ice < 1 ? 0.7 : 1) * (1 - k.v / max) * dt;
  else k.v -= COAST * ice * dt;
  if (k.v > max) k.v -= (k.v - max) * Math.min(1, 3 * dt);
  k.v = Math.max(0, k.v);

  const steerable = k.air <= 0 && k.float <= 0 && !spinning;
  const yaw = steerable ? k.steer * k.turn * ice * Math.min(1, k.v / 8) * (drifting ? 1.3 : 1) : 0;
  const denom = Math.max(0.35, 1 - p.k * k.d);
  const ds = (k.v * Math.cos(k.a)) / denom;
  // On ice the road's pull wins: the nose keeps its heading and the kart slides wide.
  k.a += (yaw - p.k * ds - (steerable ? k.a * ASSIST * ice * ice : 0)) * dt;
  if (spinning) k.a *= Math.exp(-3 * dt);
  k.a = clamp(k.a, -MAX_A, MAX_A);
  const s0 = k.s;
  if (sc) {
    k.ps += ds * dt;
    k.s = k.scBase + (Math.min(k.ps, sc.L) / sc.L) * (sc.sTo - sc.sFrom);
  } else k.s += ds * dt;
  k.d += (k.v * Math.sin(k.a) + k.kick) * dt;
  k.kick *= Math.exp(-(ice < 1 ? 2 : 5) * dt);
  if (Math.abs(k.kick) < 0.05) k.kick = 0;
  // Rails: slide along them, nose turned gently back to the road; one small speed loss per impact.
  const wall = sc ? SC_WALL : WALL;
  if (Math.abs(k.d) > wall) {
    const side = Math.sign(k.d);
    k.d = side * wall;
    if (Math.sign(k.kick) === side) k.kick *= -0.3;
    if (Math.sign(k.a) === side) {
      const hard = Math.abs(k.a) > 0.12;
      k.a = -side * 0.06;
      if (hard && k.v > 6) { k.v *= RAIL_KEEP; st.events.push({ t: 'bump', id: k.id }); }
    }
  }
  k.offroad = !sc && Math.abs(k.d) > CURB;
  // Unstick: gas held but crawling for a while: a gentle push back onto the road.
  if (st.phase === 'race' && !finished && inp.gas && k.v < STUCK_V && !spinning && k.air <= 0 && k.float <= 0) {
    k.stuck += dt;
    if (k.stuck > STUCK_T) {
      k.stuck = 0; k.a = Math.abs(k.d) > 2 ? -Math.sign(k.d) * 0.3 : 0; k.v = 8; k.kick = Math.abs(k.d) > 2 ? -Math.sign(k.d) * 4 : 0;
      st.events.push({ t: 'unstick', id: k.id });
    }
  } else k.stuck = 0;

  if (st.phase !== 'race') return;
  const jump = () => { k.air = k.airMax = AIR_T * (tr.lowGrav ? LOW_GRAV : 1); st.events.push({ t: 'jump', id: k.id }); };
  if (sc) {
    // Shortcut ramps, then back onto the loop at the far end.
    for (const u of sc.ramps || []) if (k.ps - ds * dt < u * sc.L && k.ps >= u * sc.L && Math.abs(k.d) < 3.6 && k.v > 8) jump();
    if (k.ps >= sc.L) {
      k.path = 0; k.s = k.scBase + (sc.sTo - sc.sFrom) + (k.ps - sc.L);
      k.d = clamp(sc.side * SC_EDGE + k.d, -WALL + 0.3, WALL - 0.3);
    }
  } else {
    // Pads and ramps: crossed this step, near the middle of the road.
    for (const u of tr.pads) if (crossed(tr, s0, k.s, u * tr.L) && Math.abs(k.d) < PAD_HALF + 0.6) {
      k.boost = Math.max(k.boost, PAD_T); st.events.push({ t: 'boost', id: k.id, pad: true });
    }
    for (const u of tr.ramps) if (crossed(tr, s0, k.s, u * tr.L) && Math.abs(k.d) < 3.6 && k.v > 8) jump();
    // Into the shortcut: across its mouth at the road edge on its side.
    if (tr.sc && k.air <= 0 && crossed(tr, s0, k.s, tr.sc.sFrom) && tr.sc.side * k.d > SC_EDGE - 3.6) {
      const over = gap(tr, tr.sc.sFrom, k.s);
      k.path = 1; k.scBase = k.s - over; k.ps = Math.max(0, over);
      k.d = clamp(k.d - tr.sc.side * SC_EDGE, -SC_WALL, SC_WALL);
      k.s = k.scBase + (k.ps / tr.sc.L) * (tr.sc.sTo - tr.sc.sFrom);
      st.events.push({ t: 'shortcut', id: k.id });
    }
  }
  // Laps (a race only).
  if (st.mode === 'race' && !finished && Math.floor(k.s / tr.L) > Math.floor(s0 / tr.L) && k.s > 0) {
    const lapsDone = Math.floor(k.s / tr.L);
    // The first lap starts at GO from behind the line, so only laps 2 and later count as a best lap.
    if (lapsDone >= 2) { const lt = st.t - k.lapStart; if (k.bestLap === null || lt < k.bestLap) k.bestLap = lt; }
    k.lapStart = st.t;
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
  } else if (st.mode === 'coins' && Math.floor(k.s / tr.L) > Math.floor(s0 / tr.L) && k.s > 0) k.lap = Math.floor(k.s / tr.L) + 1;
}

/** Did a kart going from s0 to s1 pass the point at distance `at` on the loop? */
function crossed(tr: Track, s0: number, s1: number, at: number) {
  if (s1 <= s0) return false;
  const n0 = Math.floor((s0 - at) / tr.L), n1 = Math.floor((s1 - at) / tr.L);
  return n1 > n0;
}

function useItem(st: RaceState, tr: Track, k: Kart) {
  const item = k.item!;
  k.charges = Math.max(0, k.charges - 1);
  if (k.charges > 0) { if (k.cpu || st.autopilot) k.useAt = st.t + 1.2; } else k.item = null;
  st.events.push({ t: 'use', id: k.id, item });
  const drop = (kind: Trap['kind'], s: number) => {
    st.traps.push({ id: st.nextId++, kind, s, d: k.d, owner: k.id, age: 0, path: k.path });
    if (st.traps.length > MAX_TRAPS) st.traps.shift();
  };
  if (item === 'boost' || item === 'boost3') { k.boost = Math.max(k.boost, BOOST_T); st.events.push({ t: 'boost', id: k.id, pad: false }); }
  else if (item === 'shield') k.shield = SHIELD_T;
  else if (item === 'banana') drop('banana', k.s - 3.2);
  else if (item === 'bubble') drop('bubble', k.s + 22);
  else if (item === 'bumper') drop('bumper', k.s - 4);
  else if (item === 'spring') { k.air = SPRING_T; k.boost = Math.max(k.boost, 0.6); st.events.push({ t: 'jump', id: k.id }); }
  else if (item === 'rocket') { k.rocket = ROCKET_T; k.invuln = Math.max(k.invuln, ROCKET_T); k.spin = 0; }
  else if (item === 'honk') {
    for (const o of st.karts) {
      if (o === k || o.done !== null || o.air > 0 || o.path !== k.path) continue;
      const g = gap(tr, k.s, o.s), dd = o.d - k.d;
      if (Math.hypot(g, dd) > HONK_R) continue;
      if (o.shield > 0) { st.events.push({ t: 'blocked', id: o.id }); continue; }
      o.kick = (dd === 0 ? (rand(st) < 0.5 ? -1 : 1) : Math.sign(dd)) * HONK_KICK; o.v *= 0.85; o.drift = 0;
      st.events.push({ t: 'honked', id: o.id, by: k.id });
    }
    st.traps = st.traps.filter(tp => tp.path !== k.path || Math.hypot(gap(tr, k.s, tp.s), tp.d - k.d) > HONK_R + 4);
  } else if (item === 'bonk') {
    const ahead = standings(st).filter(x => x.done === null);
    const i = ahead.indexOf(k);
    const target = i > 0 ? ahead[i - 1] : null;
    st.bonks.push({ id: st.nextId++, s: k.s + KART_LEN, d: k.d, owner: k.id, target: target?.id ?? null, age: 0 });
    if (target) st.events.push({ t: 'incoming', id: target.id });
  } else if (item === 'ink') {
    for (const o of st.karts) if (o !== k && o.done === null && o.s > k.s) {
      if (o.shield > 0) { o.shield = 0; st.events.push({ t: 'blocked', id: o.id }); continue; }
      o.ink = INK_T;
      st.events.push({ t: 'inked', id: o.id, by: k.id });
    }
  }
}

/** A kart runs into a trap or a bonk. Shields and the short safety window after a hit block it. */
function hitKart(st: RaceState, k: Kart, by: string | null, item: 'banana' | 'bonk') {
  if (k.invuln > 0 || k.done !== null) return false;
  if (k.shield > 0) {
    // A shield pops traps you drive into and stays up; a bonk uses it.
    if (item === 'bonk') { k.shield = 0; k.invuln = 0.5; }
    st.events.push({ t: item === 'banana' ? 'popped' : 'blocked', id: k.id }); return true;
  }
  k.spin = SPIN_T; k.invuln = INVULN_T; k.taken++; k.drift = 0;
  const owner = by ? st.karts.find(x => x.id === by) : null;
  if (owner && owner !== k) owner.hits++;
  st.events.push({ t: 'hit', id: k.id, by, item });
  dropCoins(st, k);
  return true;
}

/** Coin rush: a hit drops up to 3 coins around the kart, for anyone to grab. */
function dropCoins(st: RaceState, k: Kart) {
  if (st.mode !== 'coins' || k.coins <= 0) return;
  const n = Math.min(COIN_DROP, k.coins);
  k.coins -= n;
  const wall = k.path ? SC_WALL - 1 : CURB - 1;
  for (let i = 0; i < n; i++) st.coins.push({ id: st.nextId++, s: k.s + 4 + i * 2.5, d: clamp(k.d + (i - 1) * 3, -wall, wall), path: k.path, wait: 0, drop: true, age: 0 });
  st.events.push({ t: 'dropCoins', id: k.id, n });
}

function updateCoins(st: RaceState, tr: Track, dt: number) {
  st.coins = st.coins.filter(c => {
    if (c.drop) { c.age += dt; if (c.age > DROP_LIFE) return false; }
    if (c.wait > 0) { c.wait = Math.max(0, c.wait - dt); return true; }
    if (c.drop && c.age < 0.5) return true;
    for (const k of st.karts) {
      if (k.path !== c.path || k.air > 0 || k.spin > 0) continue;
      if (Math.abs(gap(tr, k.s, c.s)) < 1.8 && Math.abs(k.d - c.d) < 1.8) {
        k.coins++; k.coinsMax = Math.max(k.coinsMax, k.coins);
        st.events.push({ t: 'coin', id: k.id, n: k.coins });
        if (c.drop) return false;
        c.wait = COIN_RESPAWN; return true;
      }
    }
    return true;
  });
}

/** Rolling gumdrops and the crab: they knock karts aside (no spin-out). */
function updateMovers(st: RaceState, tr: Track) {
  if (!tr.movers) return;
  for (const m of tr.movers) {
    const ms = m.u * tr.L, md = moverD(m, st.t);
    for (const k of st.karts) {
      if (k.path !== 0 || k.air > 0 || k.bumpCd > 0 || k.rocket > 0) continue;
      if (Math.abs(gap(tr, k.s, ms)) > MOVER_R + 1.3 || Math.abs(k.d - md) > MOVER_R + 1.1) continue;
      const side = k.d === md ? 1 : Math.sign(k.d - md);
      k.kick = side * MOVER_KICK; k.v *= 0.7; k.bumpCd = 0.5; k.drift = 0;
      st.events.push({ t: 'mover', id: k.id, kind: m.kind });
    }
  }
}

function collideKarts(st: RaceState, tr: Track) {
  const ks = st.karts;
  // Heavier when boosting, shoving, on a Rocket ride or shielded, and a little with speed: the heavier kart wins.
  const mass = (k: Kart) => 1 + (k.boost > 0 ? 1.5 : 0) + (k.shoveT > 0 ? 1.5 : 0) + (k.rocket > 0 ? 3 : 0) + (k.shield > 0 ? 0.5 : 0) + (k.v / VMAX) * 0.5;
  for (let i = 0; i < ks.length; i++) for (let j = i + 1; j < ks.length; j++) {
    const a = ks[i], b = ks[j];
    if (a.air > 0 || b.air > 0 || a.float > 0 || b.float > 0 || a.path !== b.path) continue;
    const g = gap(tr, a.s, b.s), dd = b.d - a.d;
    if (Math.abs(g) > KART_LEN || Math.abs(dd) > KART_W) continue;
    const ma = mass(a), mb = mass(b), wa = mb / (ma + mb), wb = ma / (ma + mb);
    const dir = dd !== 0 ? Math.sign(dd) : (a.id < b.id ? 1 : -1);
    // Push apart so they never overlap.
    const push = (KART_W - Math.abs(dd)) + 0.1;
    a.d -= dir * push * wa; b.d += dir * push * wb;
    // Bounce: the harder the hit (sideways closing speed, shoves, rear-ends), the bigger the knock.
    const side = (a.v * Math.sin(a.a) + a.kick) - (b.v * Math.sin(b.a) + b.kick);
    const rear = Math.abs(a.v * Math.cos(a.a) - b.v * Math.cos(b.a));
    const power = 3 + Math.max(0, side * dir) * 0.6 + rear * 0.25 + (a.shoveT > 0 || b.shoveT > 0 ? 6 : 0);
    const ka = -dir * power * wa * 2, kb = dir * power * wb * 2;
    if (Math.sign(a.kick) !== Math.sign(ka) || Math.abs(a.kick) < Math.abs(ka)) a.kick = ka;
    if (Math.sign(b.kick) !== Math.sign(kb) || Math.abs(b.kick) < Math.abs(kb)) b.kick = kb;
    const back = g > 0 ? a : b;
    back.v *= 0.96;
    if (a.bumpCd <= 0 && b.bumpCd <= 0) {
      a.bumpCd = b.bumpCd = 0.3;
      if (a.shoveT > 0) a.bumps++; if (b.shoveT > 0) b.bumps++;
      st.events.push({ t: 'bump', id: a.id, with: b.id, power: Math.round(power * 10) / 10 });
    }
  }
}

function updateTraps(st: RaceState, tr: Track, dt: number) {
  st.traps = st.traps.filter(tp => {
    tp.age += dt;
    if (tp.age > (tp.kind === 'bubble' ? BUBBLE_LIFE : tp.kind === 'bumper' ? BUMPER_LIFE : TRAP_LIFE)) return false;
    const r = tp.kind === 'bumper' ? 2.4 : tp.kind === 'bubble' ? 1.9 : 1.6;
    for (const k of st.karts) {
      if (k.air > 0 || k.float > 0 || k.done !== null || k.path !== tp.path || (k.id === tp.owner && tp.age < 1)) continue;
      if (Math.abs(gap(tr, k.s, tp.s)) >= r || Math.abs(k.d - tp.d) >= r + 0.1) continue;
      if (tp.kind === 'bumper') {
        // A pinball bumper: knocks karts sideways and stays.
        if (k.bumpCd > 0) continue;
        const side = k.d === tp.d ? (k.d >= 0 ? -1 : 1) : Math.sign(k.d - tp.d);
        k.kick = side * BUMPER_KICK; k.v *= 0.8; k.bumpCd = 0.4; k.drift = 0;
        st.events.push({ t: 'bump', id: k.id, with: 'bumper', power: BUMPER_KICK });
        continue;
      }
      if (tp.kind === 'bubble') {
        if (k.shield > 0) st.events.push({ t: 'popped', id: k.id });
        else if (k.invuln <= 0) { k.float = BUBBLE_T; k.v *= 0.8; k.drift = 0; st.events.push({ t: 'bubbled', id: k.id, by: tp.owner }); }
        return false;
      }
      hitKart(st, k, tp.owner, 'banana');
      return false; // a trap is used up even when a shield pops it
    }
    return true;
  });
}

function updateBonks(st: RaceState, tr: Track, dt: number) {
  st.bonks = st.bonks.filter(sh => {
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
      // On the shortcut only its target can be hit (sideways positions are not comparable there).
      const side = k.path === 0 ? Math.abs(k.d - sh.d) < 1.9 : k.id === sh.target;
      if (Math.abs(gap(tr, k.s, sh.s)) < 1.9 && side) { hitKart(st, k, sh.owner, 'bonk'); return false; }
    }
    // Bonks knock out traps they run into.
    const ti = st.traps.findIndex(tp => tp.path === 0 && Math.abs(gap(tr, tp.s, sh.s)) < 1.4 && Math.abs(tp.d - sh.d) < 1.4);
    if (ti >= 0) { st.traps.splice(ti, 1); return false; }
    return true;
  });
}

function updateBoxes(st: RaceState, tr: Track, dt: number) {
  for (let i = 0; i < st.boxes.length; i++) {
    if (st.boxes[i] > 0) { st.boxes[i] = Math.max(0, st.boxes[i] - dt); continue; }
    const at = tr.boxes[Math.floor(i / BOX_LANES.length)] * tr.L, lane = BOX_LANES[i % BOX_LANES.length];
    for (const k of st.karts) {
      if (k.done !== null || k.air > 0 || k.float > 0 || k.path !== 0) continue;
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
  const sc = k.path === 1 ? tr.sc : null;
  const road: Path = sc || tr;
  const rs = sc ? k.ps : k.s;
  // Pick a lane every so often: the inside of the next corner, a box, or away from a trap.
  const look = 14 + k.v * 0.7;
  const ahead = pose(road, rs + look);
  const lim = sc ? 3 : 5;
  if (rand(st) < DT * 0.8) k.laneT = clamp(-Math.sign(ahead.k) * Math.min(4.5, Math.abs(ahead.k) * 160) + (rand(st) - 0.5) * 5, -lim, lim);
  if (sc) k.laneT = clamp(k.laneT, -2.5, 2.5);
  else {
    if (!k.item && k.roll <= 0) {
      for (const u of tr.boxes) { const g = gap(tr, k.s, u * tr.L); if (g > 0 && g < 40) { k.laneT = BOX_LANES.reduce((b, l) => Math.abs(l - k.d) < Math.abs(b - k.d) ? l : b, 0); break; } }
    }
    for (const pd of tr.pads) { const g = gap(tr, k.s, pd * tr.L); if (g > 0 && g < 30 && k.skill > 0.9) k.laneT = 0; }
    // Coin rush: the nearest coin ahead.
    if (st.mode === 'coins') {
      let best: Coin | null = null, bg = 30;
      for (const c of st.coins) { if (c.path || c.wait > 0) continue; const g = gap(tr, k.s, c.s); if (g > 6 && g < bg) { bg = g; best = c; } }
      if (best) k.laneT = best.d;
    }
    // Sand and ice: keep to the clear side when there is one.
    for (const pt of tr.patches || []) {
      const g = gap(tr, k.s, pt.u0 * tr.L);
      if (g > -((pt.u1 - pt.u0) * tr.L) && g < 35 && k.laneT >= pt.d0 && k.laneT <= pt.d1) {
        if (pt.d0 > -6) k.laneT = clamp(pt.d0 - 2.5, -5.5, 5.5); else if (pt.d1 < 6) k.laneT = clamp(pt.d1 + 2.5, -5.5, 5.5);
      }
    }
    // Gumdrops and crabs: aim for the side they are leaving.
    for (const m of tr.movers || []) {
      const g = gap(tr, k.s, m.u * tr.L);
      if (g > 0 && g < 30) { const md = moverD(m, st.t + g / Math.max(8, k.v)); k.laneT = md > 0 ? -5 : 5; }
    }
    // The shortcut: about half the time (decided once per lap).
    if (tr.sc) {
      const g = gap(tr, k.s, tr.sc.sFrom), lap = Math.floor((k.s - tr.sc.sFrom) / tr.L);
      if (g > 0 && g < 70) {
        if (Math.floor(k.scTry / 2) !== lap) k.scTry = lap * 2 + (rand(st) < 0.5 ? 1 : 0);
        if (k.scTry - lap * 2 === 1 && g < 45) k.laneT = tr.sc.side * 5.5;
      }
    }
  }
  for (const tp of st.traps) { if (tp.path !== k.path) continue; const g = gap(tr, k.s, tp.s); if (g > 0 && g < 25 && Math.abs(tp.d - k.laneT) < 2.4) k.laneT = clamp(tp.d + (tp.d > 0 ? -4 : 4), -lim - 0.5, lim + 0.5); }
  // Steer: feed-forward for the bend plus a correction toward the target lane.
  const here = pose(road, rs + 4);
  const wantA = Math.atan2(k.laneT - k.d, look);
  const grip = k.surface === 'ice' ? ICE_GRIP : 1;
  const ff = (here.k * k.v) / (k.turn * grip);
  const steer = clamp(ff + 2.6 * (wantA - k.a) + (k.ink > 0 ? Math.sin(st.t * 5) * 0.4 : 0), -1, 1);
  // Speed: a CPU drives at its skill, and a little faster when it is behind the humans; it lifts on ice in bends.
  const humans = st.karts.filter(x => !x.cpu);
  const bestHuman = humans.length ? Math.max(...humans.map(x => x.s)) : k.s;
  const rubber = clamp((bestHuman - k.s) / 120, -0.08, 0.06);
  const iceLift = k.surface === 'ice' && Math.abs(here.k) > 0.02 ? 0.8 : 1;
  const gas = k.v < k.vmax * clamp(k.skill + rubber, 0.75, 1) * iceLift;
  return { steer, gas, brake: false, use: 0 };
}

function cpuWantsUse(st: RaceState, tr: Track, k: Kart): boolean {
  if (k.item === 'honk') return st.karts.some(o => o !== k && o.done === null && Math.hypot(gap(tr, k.s, o.s), o.d - k.d) < HONK_R - 2);
  if (k.path === 1) return k.item !== 'boost' && k.item !== 'boost3';
  if (k.item === 'boost3') return Math.abs(pose(tr, k.s + 20).k) < 0.016;
  if (k.item === 'bonk') return st.karts.some(o => o !== k && o.done === null && o.s > k.s && o.s - k.s < 80);
  if (k.item === 'boost') return Math.abs(pose(tr, k.s + 20).k) < 0.012;
  return true;
}

// ---------- Views ----------

/** World position and heading of a kart (for the 3D view and the mini-map). */
export function kartPose(st: RaceState, k: Kart) {
  const tr = getTrack(st.track);
  const p = k.path === 1 && tr.sc ? pose(tr.sc, k.ps, k.d) : pose(tr, k.s, k.d);
  return { x: p.x, z: p.z, yaw: Math.atan2(p.tz, p.tx) + k.a };
}
