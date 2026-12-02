// Phase 8a (owner approved): rails, unstick, bumping, side-shove, drift, and the new items.
import { describe, expect, it } from 'vitest';
import { createRace, step, setInput, itemWeights, rollItem, ITEM_SKINS, ITEM_KINDS, TRACK_IDS, CURB, WALL, SHOVE_CD, DRIFT_L2, MINI_2, SPRING_T, ROCKET_T, VMAX,
  type RaceState, type RaceEvent, type Kart } from '../src/index.ts';

const drain = (st: RaceState) => { const e = st.events; st.events = []; return e; };
function race(n = 2) {
  const st = createRace({ track: 'meadow', racers: Array.from({ length: n }, (_, i) => ({ id: `p${i}`, name: `P${i}`, color: '#123456' })), cpuFill: n, seed: 4 });
  for (let i = 0; i < 200; i++) step(st);
  drain(st);
  return st;
}
const kart = (st: RaceState, id: string) => st.karts.find(k => k.id === id)!;
/** Park every kart except these far away so they can't interfere. */
function only(st: RaceState, ...keep: Kart[]) { st.karts.forEach((k, i) => { if (!keep.includes(k)) { k.s = 500 + i * 30; k.d = 0; k.v = 0; } }); }
const run = (st: RaceState, secs: number, each?: () => void) => { const ev: RaceEvent[] = []; for (let i = 0; i < secs * 60; i++) { each?.(); step(st); ev.push(...drain(st)); } return ev; };

describe('rails', () => {
  it('sit about 1 m past the curb', () => expect(WALL - CURB).toBeCloseTo(1, 5));
  it('a kart steered into the rail slides along it and keeps most of its speed', () => {
    const st = race(1), a = kart(st, 'p0'); only(st, a);
    a.s = 40; a.d = 0; a.v = 24; a.a = 0;
    const ev = run(st, 2, () => setInput(st, 'p0', { gas: true, steer: 1 }));
    expect(Math.abs(a.d)).toBeLessThanOrEqual(WALL + 1e-9);
    expect(a.v).toBeGreaterThan(VMAX * 0.5); // only a 1 m strip of grass to slow you
    expect(ev.filter(e => e.t === 'bump' && e.id === 'p0').length).toBeLessThanOrEqual(2);
  });
  it('a kart crawling with gas held gets put back on the road', () => {
    const st = race(1), a = kart(st, 'p0'); only(st, a);
    a.s = 40; a.d = WALL; a.a = 1.15; a.v = 0;
    const ev = run(st, 4, () => { setInput(st, 'p0', { gas: true, steer: 1 }); a.v = Math.min(a.v, 1); });
    expect(ev.some(e => e.t === 'unstick' && e.id === 'p0')).toBe(true);
  });
});

describe('bumping', () => {
  it('karts side by side knock each other apart, and the faster or boosting one wins', () => {
    const st = race(2), [a, b] = [kart(st, 'p0'), kart(st, 'p1')]; only(st, a, b);
    a.s = b.s = 60; a.d = -0.6; b.d = 0.6; a.v = b.v = 20; a.a = b.a = 0; a.boost = 1;
    const ev = run(st, 0.1);
    expect(ev.some(e => e.t === 'bump' && e.with)).toBe(true);
    expect(b.kick).toBeGreaterThan(Math.abs(a.kick) * 1.5); // b, the lighter one, gets the bigger knock
    expect(b.d - a.d).toBeGreaterThan(2.3);
    expect(a.spin + b.spin).toBe(0); // a plain bump never spins you out
  });
  it('the side-shove (double tap) dashes sideways, hits harder, and has a 2 s cooldown', () => {
    const st = race(2), [a, b] = [kart(st, 'p0'), kart(st, 'p1')]; only(st, a, b);
    a.s = b.s = 60; a.d = 0; b.d = 3; a.v = b.v = 15; a.a = b.a = 0;
    setInput(st, 'p0', { shove: 1, shoveDir: 1, gas: true });
    const ev = run(st, 0.6);
    expect(ev.filter(e => e.t === 'shove').length).toBe(1);
    const bump = ev.find(e => e.t === 'bump' && e.with) as { power: number } | undefined;
    expect(bump && bump.power).toBeGreaterThan(8);
    expect(b.d).toBeGreaterThan(4.5);
    setInput(st, 'p0', { shove: 2, shoveDir: 1 }); step(st);
    expect(drain(st).some(e => e.t === 'shove')).toBe(false); // still cooling down
    expect(a.shoveCd).toBeGreaterThan(0); expect(a.shoveCd).toBeLessThanOrEqual(SHOVE_CD);
  });
});

describe('drift', () => {
  it('brake + steer at speed charges sparks; letting go gives a mini-boost', () => {
    const st = race(1), a = kart(st, 'p0'); only(st, a);
    a.s = 40; a.d = 0; a.v = 24; a.a = 0;
    run(st, DRIFT_L2 + 0.2, () => { setInput(st, 'p0', { gas: true, brake: true, steer: a.d > 3 ? -1 : 1 }); });
    expect(a.drift).toBeGreaterThan(DRIFT_L2);
    expect(a.v).toBeGreaterThan(18); // a drift keeps your speed, unlike a plain brake
    setInput(st, 'p0', { gas: true, brake: false, steer: 0 }); step(st);
    const ev = drain(st);
    expect(ev.some(e => e.t === 'miniBoost' && e.level === 2)).toBe(true);
    expect(a.boost).toBeGreaterThan(MINI_2 - 0.05);
  });
});

describe('new items', () => {
  const use = (st: RaceState, id: string, n: number) => { setInput(st, id, { use: n }); step(st); return drain(st); };
  it('Honk shoves nearby karts aside and clears traps around you', () => {
    const st = race(2), [a, b] = [kart(st, 'p0'), kart(st, 'p1')]; only(st, a, b);
    a.s = 60; b.s = 64; a.d = 0; b.d = 2; a.v = b.v = 0;
    st.traps.push({ id: 99, kind: 'banana', s: 70, d: 0, owner: 'cpu-1', age: 5, path: 0 });
    a.item = 'honk'; a.charges = 1;
    const ev = use(st, 'p0', 1);
    expect(ev.some(e => e.t === 'honked' && e.id === 'p1')).toBe(true);
    expect(b.kick).toBeGreaterThan(5);
    expect(st.traps.length).toBe(0);
  });
  it('Bubble floats a kart for a moment, with no crash', () => {
    const st = race(2), [a, b] = [kart(st, 'p0'), kart(st, 'p1')]; only(st, a, b);
    a.s = 60; b.s = 90; a.d = b.d = 0; a.v = b.v = 0; a.item = 'bubble'; a.charges = 1;
    use(st, 'p0', 1);
    b.s = 80; b.v = 10;
    const ev = run(st, 0.5);
    expect(ev.some(e => e.t === 'bubbled' && e.id === 'p1')).toBe(true);
    expect(b.spin).toBe(0);
  });
  it('Bumper stays on the road and knocks every kart that touches it', () => {
    const st = race(2), [a, b] = [kart(st, 'p0'), kart(st, 'p1')]; only(st, a, b);
    a.s = 60; a.d = 0; a.v = 0; a.item = 'bumper'; a.charges = 1;
    use(st, 'p0', 1);
    a.s = 300;
    b.s = 50; b.d = 0.3; b.v = 15; b.a = 0;
    const ev = run(st, 1);
    expect(ev.some(e => e.t === 'bump' && e.id === 'p1' && e.with === 'bumper')).toBe(true);
    expect(st.traps.some(t => t.kind === 'bumper')).toBe(true);
  });
  it('Spring hops over traps', () => {
    const st = race(1), a = kart(st, 'p0'); only(st, a);
    a.s = 60; a.d = 0; a.v = 20; a.a = 0; a.item = 'spring'; a.charges = 1;
    st.traps.push({ id: 98, kind: 'banana', s: 72, d: 0, owner: 'cpu-1', age: 5, path: 0 });
    use(st, 'p0', 1);
    expect(a.air).toBeGreaterThan(SPRING_T - 0.05);
    const ev = run(st, 1);
    expect(ev.some(e => e.t === 'hit')).toBe(false);
  });
  it('Rocket ride drives itself fast for 3 s and nothing stops it', () => {
    const st = race(1), a = kart(st, 'p0'); only(st, a);
    a.s = 60; a.d = 0; a.v = 10; a.item = 'rocket'; a.charges = 1;
    use(st, 'p0', 1);
    expect(a.rocket).toBeGreaterThan(ROCKET_T - 0.05);
    st.traps.push({ id: 97, kind: 'banana', s: a.s + 30, d: a.d, owner: 'cpu-1', age: 5, path: 0 });
    run(st, 2, () => setInput(st, 'p0', { gas: false, use: 1 }));
    expect(a.v).toBeGreaterThan(VMAX * 1.2);
    expect(a.spin).toBe(0);
  });
  it('Triple boost fires three times', () => {
    const st = race(1), a = kart(st, 'p0'); only(st, a);
    a.item = 'boost3'; a.charges = 3;
    let boosts = 0;
    for (let n = 1; n <= 4; n++) { boosts += use(st, 'p0', n).filter(e => e.t === 'boost').length; }
    expect(boosts).toBe(3);
    expect(a.item).toBeNull();
  });
  it('a shield pops traps you drive into and stays up', () => {
    const st = race(1), a = kart(st, 'p0'); only(st, a);
    a.s = 60; a.d = 0; a.v = 15; a.a = 0; a.shield = 5;
    st.traps.push({ id: 96, kind: 'banana', s: 66, d: 0, owner: 'cpu-1', age: 5, path: 0 });
    const ev = run(st, 1);
    expect(ev.some(e => e.t === 'popped')).toBe(true);
    expect(a.shield).toBeGreaterThan(3);
    expect(a.spin).toBe(0);
  });
  it('comeback odds: the Rocket ride only reaches the back third; triple boost is for the back', () => {
    expect(itemWeights(1, 8).rocket).toBe(0);
    expect(itemWeights(4, 8).rocket).toBe(0);
    expect(itemWeights(8, 8).rocket).toBeGreaterThan(0);
    expect(itemWeights(1, 8).boost3).toBe(0);
    expect(itemWeights(8, 8).boost3).toBeGreaterThan(itemWeights(2, 8).boost3);
    expect(rollItem(1, 1, 0)).toBe('boost');
  });
  it('every item has a name on every track', () => {
    for (const t of TRACK_IDS) for (const k of ITEM_KINDS) expect(ITEM_SKINS[t][k]?.name).toBeTruthy();
  });
});
