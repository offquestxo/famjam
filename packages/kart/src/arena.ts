// PartyKart Battle (owner approved, Phase 8b). Free roam in a round arena: every kart starts with
// 3 balloons and an item hit pops one. The last balloon out means watching from the stands; the last
// kart standing wins, or after 3 minutes the most balloons left. One arena per track theme, same layout.
// Pure and deterministic like the race: no clock, no Math.random, no I/O. The TV steps it at 60 Hz.
import type { TrackId } from './track.ts';
import type { ItemKind } from './items.ts';
import { bodyOf, bodyStats } from './bodies.ts';
import { COUNTDOWN, DT, VMAX, type Input, type RacerIn } from './race.ts';

export const ARENA_R = 56, BALLOONS = 3, BATTLE_T = 180;
/** Pillars (x, z, radius) and item boxes (x, z): the same layout in every theme. */
export const PILLARS: [number, number, number][] = [[0, 0, 7], [26, 26, 4], [-26, 26, 4], [26, -26, 4], [-26, -26, 4]];
export const ARENA_BOXES: [number, number][] = [[0, 18], [0, -18], [18, 0], [-18, 0], [38, 0], [-38, 0], [0, 38], [0, -38]];
/** Items in Battle: the ones that work without a road. */
export const ARENA_ITEMS: ItemKind[] = ['boost', 'banana', 'bonk', 'shield', 'honk', 'bumper'];
const ACC = 17, BRAKE = 22, TURN = 2.4, STEER_RATE = 7, KART_R = 1.5;
const SPIN_T = 1.2, INVULN_T = 2, SHIELD_T = 8, BOOST_T = 1.3, BOOST_X = 1.45, ROLL_T = 1, BOX_RESPAWN = 3;
const BONK_SPEED = VMAX * 1.4, BONK_LIFE = 5, TRAP_LIFE = 40, MAX_TRAPS = 12, HONK_R = 10, BUMPER_KICK = 14;
const SHOVE_V = 9, SHOVE_T = 0.35, SHOVE_CD = 2;

export interface ArenaKart {
  id: string; name: string; color: string; cpu: boolean; body: number;
  x: number; z: number; yaw: number; v: number; steer: number; kx: number; kz: number;
  balloons: number; out: number | null; place: number;
  item: ItemKind | null; roll: number; usedSeq: number; shoveSeq: number;
  boost: number; shield: number; spin: number; invuln: number; shoveT: number; shoveCd: number; bumpCd: number;
  input: Input; lastInput: number; vmax: number; acc: number; turn: number;
  /** CPU: when it next thinks, where it is heading. */ think: number; tx: number; tz: number;
  pops: number; taken: number;
}
export interface ArenaTrap { id: number; kind: 'banana' | 'bumper'; x: number; z: number; owner: string; age: number }
export interface ArenaBonk { id: number; x: number; z: number; vx: number; vz: number; owner: string; target: string | null; age: number }
export type ArenaEvent =
  | { t: 'go' }
  | { t: 'box'; id: string }
  | { t: 'item'; id: string; item: ItemKind }
  | { t: 'use'; id: string; item: ItemKind }
  | { t: 'pop'; id: string; by: string | null; left: number }
  | { t: 'out'; id: string; by: string | null }
  | { t: 'blocked'; id: string }
  | { t: 'incoming'; id: string }
  | { t: 'honked'; id: string; by: string }
  | { t: 'bump'; id: string; with?: string; power?: number }
  | { t: 'shove'; id: string; dir: number }
  | { t: 'firstPop' }
  | { t: 'lastStanding'; id: string }
  | { t: 'timeLeft'; s: number }
  | { t: 'end' };

export interface ArenaState {
  theme: TrackId; autopilot: boolean;
  t: number; phase: 'countdown' | 'battle' | 'done';
  karts: ArenaKart[]; traps: ArenaTrap[]; bonks: ArenaBonk[]; boxes: number[];
  seed: number; nextId: number; popped: boolean; events: ArenaEvent[];
}
export interface ArenaOpts { theme: TrackId; racers: RacerIn[]; cpuFill?: number; seed: number; autopilot?: boolean }

const CPU_NAMES = ['Zippy', 'Bolt', 'Pip', 'Turbo', 'Dash', 'Nova', 'Rocket'];
const CPU_COLORS = ['#ff8c42', '#9b5de5', '#2ec4b6', '#ffb627', '#4d96ff', '#ff4d6d', '#06d6a0'];
const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);
const wrap = (a: number) => { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; };
function rand(st: ArenaState): number {
  st.seed = (st.seed + 0x6d2b79f5) | 0;
  let t = st.seed;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const noInput = (): Input => ({ steer: 0, gas: false, brake: false, use: 0 });

export function createArena(o: ArenaOpts): ArenaState {
  const st: ArenaState = { theme: o.theme, autopilot: !!o.autopilot, t: -COUNTDOWN, phase: 'countdown', karts: [], traps: [], bonks: [],
    boxes: ARENA_BOXES.map(() => 0), seed: o.seed | 0, nextId: 1, popped: false, events: [] };
  const humans = o.racers.slice(0, 8);
  const used = new Set(humans.map(r => r.color.toLowerCase()));
  const fill = Math.max(0, Math.min(8, o.cpuFill ?? 4) - humans.length);
  const cpus: RacerIn[] = [];
  for (let i = 0; i < fill; i++) cpus.push({ id: `cpu-${i + 1}`, name: CPU_NAMES[i], color: CPU_COLORS.find(c => !used.has(c) && !cpus.some(x => x.color === c)) || CPU_COLORS[i] });
  const all = [...humans, ...cpus], n = all.length;
  all.forEach((r, i) => {
    const cpu = cpus.includes(r), body = cpu ? 1 + (i % 4) : bodyOf(r.body).id, bs = bodyStats(body);
    // A ring around the middle, everyone facing in.
    const ang = (i / n) * Math.PI * 2, rr = ARENA_R - 10;
    st.karts.push({
      id: r.id, name: r.name, color: r.color, cpu, body,
      x: Math.cos(ang) * rr, z: Math.sin(ang) * rr, yaw: ang + Math.PI, v: 0, steer: 0, kx: 0, kz: 0,
      balloons: BALLOONS, out: null, place: 1,
      item: null, roll: 0, usedSeq: 0, shoveSeq: 0,
      boost: 0, shield: 0, spin: 0, invuln: 0, shoveT: 0, shoveCd: 0, bumpCd: 0,
      input: noInput(), lastInput: -99, vmax: VMAX * 0.85 * bs.vmax, acc: ACC * bs.acc, turn: TURN * bs.turn,
      think: 0, tx: 0, tz: 0, pops: 0, taken: 0,
    });
  });
  return st;
}

export function setArenaInput(st: ArenaState, id: string, inp: Partial<Input>) {
  const k = st.karts.find(x => x.id === id);
  if (!k || k.cpu) return;
  k.input = {
    steer: clamp(Number(inp.steer) || 0, -1, 1), gas: !!inp.gas, brake: !!inp.brake,
    use: Math.max(k.input.use, Math.floor(Number(inp.use) || 0)),
    shove: Math.max(k.input.shove || 0, Math.floor(Number(inp.shove) || 0)), shoveDir: Number(inp.shoveDir) < 0 ? -1 : 1,
  };
  if (k.input.steer || k.input.gas || k.input.brake) k.lastInput = st.t;
}

/** Still in, by balloons; then those out, the last one out first. */
export function arenaStandings(st: ArenaState): ArenaKart[] {
  return st.karts.slice().sort((a, b) =>
    a.out === null && b.out === null ? b.balloons - a.balloons || b.pops - a.pops
      : a.out === null ? -1 : b.out === null ? 1 : b.out - a.out || b.pops - a.pops);
}

export function arenaStep(st: ArenaState, dt = DT) {
  if (st.phase === 'done') return;
  const prevT = st.t;
  st.t += dt;
  if (st.phase === 'countdown') {
    if (st.t < 0) return;
    st.phase = 'battle'; st.events.push({ t: 'go' });
    if (prevT < 0) dt = st.t;
  }
  for (const k of st.karts) drive(st, k, dt);
  collide(st);
  traps(st, dt);
  bonks(st, dt);
  boxes(st, dt);
  arenaStandings(st).forEach((k, i) => { k.place = i + 1; });
  if (prevT < BATTLE_T - 30 && st.t >= BATTLE_T - 30) st.events.push({ t: 'timeLeft', s: 30 });
  const alive = st.karts.filter(k => k.out === null);
  if ((st.karts.length > 1 && alive.length <= 1) || st.t >= BATTLE_T) {
    st.phase = 'done';
    if (alive.length === 1) st.events.push({ t: 'lastStanding', id: alive[0].id });
    st.events.push({ t: 'end' });
  }
}

export function runArenaToEnd(st: ArenaState, maxSteps = 60 * 200) {
  for (let i = 0; i < maxSteps && st.phase !== 'done'; i++) arenaStep(st);
  return st;
}

function drive(st: ArenaState, k: ArenaKart, dt: number) {
  for (const key of ['boost', 'shield', 'spin', 'invuln', 'shoveT', 'shoveCd', 'bumpCd'] as const) if (k[key] > 0) k[key] = Math.max(0, k[key] - dt);
  if (k.out !== null) return;
  if (k.roll > 0) {
    k.roll -= dt;
    if (k.roll <= 0) {
      k.roll = 0;
      k.item = ARENA_ITEMS[Math.floor(rand(st) * ARENA_ITEMS.length)];
      st.events.push({ t: 'item', id: k.id, item: k.item });
    }
  }
  const auto = k.cpu || (st.autopilot && st.t - k.lastInput > 2);
  const inp = auto ? cpu(st, k) : k.input;
  if (st.phase !== 'battle') return;
  if (k.item && (auto ? cpuWantsUse(st, k) : inp.use > k.usedSeq)) useItem(st, k);
  if (!k.cpu) k.usedSeq = Math.max(k.usedSeq, k.input.use);
  // Side-shove on a double tap.
  let dir = 0;
  if (!auto && (k.input.shove || 0) > k.shoveSeq) { k.shoveSeq = k.input.shove || 0; dir = k.input.shoveDir || 1; }
  if (auto && k.shoveCd <= 0 && rand(st) < dt * 0.6 && st.karts.some(o => o !== k && o.out === null && Math.hypot(o.x - k.x, o.z - k.z) < 4)) dir = rand(st) < 0.5 ? -1 : 1;
  if (dir && k.shoveCd <= 0 && k.spin <= 0) {
    // Right of heading (yaw measured from +x toward +z) is (-sin, cos).
    k.kx += -Math.sin(k.yaw) * dir * SHOVE_V; k.kz += Math.cos(k.yaw) * dir * SHOVE_V;
    k.shoveT = SHOVE_T; k.shoveCd = SHOVE_CD; st.events.push({ t: 'shove', id: k.id, dir });
  }
  const spinning = k.spin > 0;
  k.steer += clamp((spinning ? 0 : inp.steer) - k.steer, -STEER_RATE * dt, STEER_RATE * dt);
  const max = k.vmax * (k.boost > 0 ? BOOST_X : 1);
  if (spinning) k.v *= Math.exp(-2.2 * dt);
  else if (k.boost > 0) k.v += k.acc * 1.6 * dt;
  else if (inp.brake) k.v -= BRAKE * dt;
  else if (inp.gas) k.v += k.acc * (1 - k.v / max) * dt;
  else k.v -= 5 * dt;
  if (k.v > max) k.v -= (k.v - max) * Math.min(1, 3 * dt);
  // Brake held while stopped: reverse a little, so nobody gets stuck nose-in against a pillar.
  k.v = Math.max(inp.brake && !spinning && k.v <= 0.5 ? -6 : 0, k.v);
  if (inp.brake && k.v < 0) k.v = Math.max(-6, k.v - BRAKE * 0.3 * dt);
  if (!spinning) k.yaw = wrap(k.yaw + k.steer * k.turn * Math.min(1, Math.abs(k.v) / 6) * Math.sign(k.v || 1) * dt);
  else k.yaw = wrap(k.yaw + 9 * dt);
  k.x += (Math.cos(k.yaw) * k.v + k.kx) * dt; k.z += (Math.sin(k.yaw) * k.v + k.kz) * dt;
  const kd = Math.exp(-5 * dt); k.kx *= kd; k.kz *= kd;
  // Arena wall and pillars: pushed back out, nose turned along the wall, a little speed lost.
  const r = Math.hypot(k.x, k.z), lim = ARENA_R - KART_R;
  if (r > lim) { bounce(k, k.x / r, k.z / r, -1); k.x *= lim / r; k.z *= lim / r; }
  for (const [px, pz, pr] of PILLARS) {
    const dx = k.x - px, dz = k.z - pz, dd = Math.hypot(dx, dz), m = pr + KART_R;
    if (dd < m && dd > 0) { bounce(k, dx / dd, dz / dd, 1); k.x = px + (dx / dd) * m; k.z = pz + (dz / dd) * m; }
  }
}
/** Hit a surface with outward normal (nx, nz) * sign: keep the sliding part of the motion. */
function bounce(k: ArenaKart, nx: number, nz: number, sign: number) {
  nx *= sign; nz *= sign; // now pointing away from the obstacle, into free space
  const vx = Math.cos(k.yaw) * k.v, vz = Math.sin(k.yaw) * k.v, into = vx * nx + vz * nz;
  if (into < 0) {
    const sx = vx - into * nx, sz = vz - into * nz, sv = Math.hypot(sx, sz);
    if (sv > 1) { k.yaw = Math.atan2(sz, sx); k.v = sv * 0.95; } else k.v *= 0.5;
  }
  const kin = k.kx * nx + k.kz * nz; if (kin < 0) { k.kx -= 1.3 * kin * nx; k.kz -= 1.3 * kin * nz; }
}

function useItem(st: ArenaState, k: ArenaKart) {
  const item = k.item!; k.item = null;
  st.events.push({ t: 'use', id: k.id, item });
  const fx = Math.cos(k.yaw), fz = Math.sin(k.yaw);
  const drop = (kind: ArenaTrap['kind']) => { st.traps.push({ id: st.nextId++, kind, x: k.x - fx * 3.2, z: k.z - fz * 3.2, owner: k.id, age: 0 }); if (st.traps.length > MAX_TRAPS) st.traps.shift(); };
  if (item === 'boost') k.boost = BOOST_T;
  else if (item === 'shield') k.shield = SHIELD_T;
  else if (item === 'banana') drop('banana');
  else if (item === 'bumper') drop('bumper');
  else if (item === 'honk') {
    for (const o of st.karts) {
      if (o === k || o.out !== null) continue;
      const dx = o.x - k.x, dz = o.z - k.z, d = Math.hypot(dx, dz);
      if (d > HONK_R) continue;
      if (o.shield > 0) { st.events.push({ t: 'blocked', id: o.id }); continue; }
      o.kx += (dx / (d || 1)) * 12; o.kz += (dz / (d || 1)) * 12; o.v *= 0.85;
      st.events.push({ t: 'honked', id: o.id, by: k.id });
    }
  } else if (item === 'bonk') {
    // Homes in on the nearest kart in front (within a wide cone), else flies straight.
    let target: ArenaKart | null = null, best = 1e9;
    for (const o of st.karts) {
      if (o === k || o.out !== null) continue;
      const dx = o.x - k.x, dz = o.z - k.z, d = Math.hypot(dx, dz);
      if ((dx * fx + dz * fz) / (d || 1) > 0.3 && d < best) { best = d; target = o; }
    }
    st.bonks.push({ id: st.nextId++, x: k.x + fx * 2.5, z: k.z + fz * 2.5, vx: fx * BONK_SPEED, vz: fz * BONK_SPEED, owner: k.id, target: target?.id ?? null, age: 0 });
    if (target) st.events.push({ t: 'incoming', id: target.id });
  }
}

/** An item hit pops one balloon; the last one puts the kart out. */
function hit(st: ArenaState, k: ArenaKart, by: string | null) {
  if (k.out !== null || k.invuln > 0) return false;
  if (k.shield > 0) { k.shield = 0; k.invuln = 0.5; st.events.push({ t: 'blocked', id: k.id }); return true; }
  k.balloons--; k.spin = SPIN_T; k.invuln = INVULN_T; k.taken++;
  const owner = by ? st.karts.find(x => x.id === by) : null;
  if (owner && owner !== k) owner.pops++;
  if (!st.popped) { st.popped = true; st.events.push({ t: 'firstPop' }); }
  st.events.push({ t: 'pop', id: k.id, by, left: k.balloons });
  if (k.balloons <= 0) { k.out = st.t; k.v = 0; k.item = null; k.roll = 0; st.events.push({ t: 'out', id: k.id, by }); }
  return true;
}

function collide(st: ArenaState) {
  const ks = st.karts.filter(k => k.out === null);
  const mass = (k: ArenaKart) => 1 + (k.boost > 0 ? 1.5 : 0) + (k.shoveT > 0 ? 1.5 : 0) + (k.shield > 0 ? 0.5 : 0) + (Math.abs(k.v) / VMAX) * 0.5;
  for (let i = 0; i < ks.length; i++) for (let j = i + 1; j < ks.length; j++) {
    const a = ks[i], b = ks[j], dx = b.x - a.x, dz = b.z - a.z, d = Math.hypot(dx, dz);
    if (d >= KART_R * 2 || d === 0) continue;
    const nx = dx / d, nz = dz / d, ma = mass(a), mb = mass(b), wa = mb / (ma + mb), wb = ma / (ma + mb);
    const push = KART_R * 2 - d + 0.05;
    a.x -= nx * push * wa; a.z -= nz * push * wa; b.x += nx * push * wb; b.z += nz * push * wb;
    const rel = (Math.cos(a.yaw) * a.v + a.kx - Math.cos(b.yaw) * b.v - b.kx) * nx + (Math.sin(a.yaw) * a.v + a.kz - Math.sin(b.yaw) * b.v - b.kz) * nz;
    const power = 3 + Math.max(0, rel) * 0.5 + (a.shoveT > 0 || b.shoveT > 0 ? 6 : 0);
    a.kx -= nx * power * wa * 2; a.kz -= nz * power * wa * 2; b.kx += nx * power * wb * 2; b.kz += nz * power * wb * 2;
    if (a.bumpCd <= 0 && b.bumpCd <= 0) { a.bumpCd = b.bumpCd = 0.3; st.events.push({ t: 'bump', id: a.id, with: b.id, power: Math.round(power * 10) / 10 }); }
  }
}

function traps(st: ArenaState, dt: number) {
  st.traps = st.traps.filter(tp => {
    tp.age += dt;
    if (tp.age > TRAP_LIFE) return false;
    const r = tp.kind === 'bumper' ? 2.6 : 1.8;
    for (const k of st.karts) {
      if (k.out !== null || (k.id === tp.owner && tp.age < 1)) continue;
      const dx = k.x - tp.x, dz = k.z - tp.z, d = Math.hypot(dx, dz);
      if (d >= r + 0.6) continue;
      if (tp.kind === 'bumper') {
        if (k.bumpCd > 0) continue;
        k.kx += (dx / (d || 1)) * BUMPER_KICK; k.kz += (dz / (d || 1)) * BUMPER_KICK; k.v *= 0.8; k.bumpCd = 0.4;
        st.events.push({ t: 'bump', id: k.id, with: 'bumper', power: BUMPER_KICK });
        continue;
      }
      hit(st, k, tp.owner);
      return false;
    }
    return true;
  });
}

function bonks(st: ArenaState, dt: number) {
  st.bonks = st.bonks.filter(b => {
    b.age += dt;
    if (b.age > BONK_LIFE) return false;
    const tg = b.target ? st.karts.find(k => k.id === b.target && k.out === null) : null;
    if (tg) {
      // Turn toward the target, at most so fast (it can be dodged).
      const want = Math.atan2(tg.z - b.z, tg.x - b.x), cur = Math.atan2(b.vz, b.vx);
      const a = cur + clamp(wrap(want - cur), -2.2 * dt, 2.2 * dt);
      b.vx = Math.cos(a) * BONK_SPEED; b.vz = Math.sin(a) * BONK_SPEED;
    }
    b.x += b.vx * dt; b.z += b.vz * dt;
    if (Math.hypot(b.x, b.z) > ARENA_R) return false;
    if (PILLARS.some(([px, pz, pr]) => Math.hypot(b.x - px, b.z - pz) < pr)) return false;
    for (const k of st.karts) {
      if (k.out !== null || (k.id === b.owner && b.age < 0.6)) continue;
      if (Math.hypot(k.x - b.x, k.z - b.z) < 2.1) { hit(st, k, b.owner); return false; }
    }
    const ti = st.traps.findIndex(tp => Math.hypot(tp.x - b.x, tp.z - b.z) < 1.6);
    if (ti >= 0) { st.traps.splice(ti, 1); return false; }
    return true;
  });
}

function boxes(st: ArenaState, dt: number) {
  st.boxes.forEach((w, i) => {
    if (w > 0) { st.boxes[i] = Math.max(0, w - dt); return; }
    const [bx, bz] = ARENA_BOXES[i];
    for (const k of st.karts) {
      if (k.out !== null || Math.hypot(k.x - bx, k.z - bz) > 2.4) continue;
      st.boxes[i] = BOX_RESPAWN;
      if (!k.item && k.roll <= 0) { k.roll = ROLL_T; st.events.push({ t: 'box', id: k.id }); }
      break;
    }
  });
}

// ---------- CPU drivers ----------
function cpu(st: ArenaState, k: ArenaKart): Input {
  if (st.phase !== 'battle') return noInput();
  if (st.t >= k.think) {
    k.think = st.t + 0.4 + rand(st) * 0.4;
    // No item: the nearest box that is there. An item: the nearest kart still in.
    let best = 1e9; k.tx = 0; k.tz = 0;
    if (!k.item && k.roll <= 0) {
      ARENA_BOXES.forEach(([x, z], i) => { const d = Math.hypot(x - k.x, z - k.z); if (st.boxes[i] <= 0 && d < best) { best = d; k.tx = x; k.tz = z; } });
    } else {
      for (const o of st.karts) { if (o === k || o.out !== null) continue; const d = Math.hypot(o.x - k.x, o.z - k.z); if (d < best) { best = d; k.tx = o.x; k.tz = o.z; } }
    }
  }
  let want = Math.atan2(k.tz - k.z, k.tx - k.x);
  // Steer round a pillar in the way, and away from the wall.
  for (const [px, pz, pr] of PILLARS) {
    const dx = px - k.x, dz = pz - k.z, d = Math.hypot(dx, dz);
    if (d < pr + 12) { const off = wrap(Math.atan2(dz, dx) - k.yaw); if (Math.abs(off) < 0.7) want = k.yaw - Math.sign(off || 1) * 1.2; }
  }
  if (Math.hypot(k.x, k.z) > ARENA_R - 8) want = Math.atan2(-k.z, -k.x);
  const err = wrap(want - k.yaw);
  return { steer: clamp(err * 2.2, -1, 1), gas: Math.abs(err) < 2.2 || k.v < 4, brake: false, use: 0 };
}
function cpuWantsUse(st: ArenaState, k: ArenaKart): boolean {
  if (k.roll > 0 || rand(st) > DT * 2) return false;
  const fx = Math.cos(k.yaw), fz = Math.sin(k.yaw);
  const near = st.karts.filter(o => o !== k && o.out === null).map(o => { const dx = o.x - k.x, dz = o.z - k.z, d = Math.hypot(dx, dz); return { d, front: (dx * fx + dz * fz) / (d || 1) }; });
  if (k.item === 'bonk') return near.some(n => n.d < 35 && n.front > 0.6);
  if (k.item === 'honk') return near.some(n => n.d < HONK_R - 2);
  if (k.item === 'banana' || k.item === 'bumper') return near.some(n => n.d < 15 && n.front < -0.3);
  return true;
}
