// Phase 8b: new tracks, surfaces, obstacles, shortcuts, kart bodies, Coin rush and Balloon Pop.
import { describe, expect, it } from 'vitest';
import {
  BODIES, STAT_TOTAL, POP_T, BALLOONS, COIN_T, TRACK_IDS, ITEM_KINDS, ITEM_SKINS, arenaStandings, arenaStep, bodyStats, createArena, createRace,
  getTrack, moverD, runArenaToEnd, setInput, standings, step, unlockedBodies, type ArenaEvent, type RaceEvent, type RaceState,
} from '../src/index.ts';

const drain = <E>(st: { events: E[] }) => { const e = st.events; st.events = []; return e; };
const run = (st: RaceState, secs: number) => { const ev: RaceEvent[] = []; for (let i = 0; i < secs * 60 && st.phase !== 'done'; i++) { step(st); ev.push(...drain(st)); } return ev; };

describe('tracks (Phase 8b)', () => {
  it('six tracks, each with something of its own; item names for all of them', () => {
    expect(TRACK_IDS).toEqual(['meadow', 'beach', 'snow', 'candy', 'desert', 'space']);
    expect(getTrack('snow').patches!.every(p => p.kind === 'ice')).toBe(true);
    expect(getTrack('desert').patches!.every(p => p.kind === 'sand')).toBe(true);
    expect(getTrack('candy').movers!.map(m => m.kind)).toEqual(['gumdrop', 'gumdrop', 'gumdrop']);
    expect(getTrack('beach').movers![0].kind).toBe('crab');
    expect(getTrack('space').lowGrav).toBe(true);
    for (const id of ['meadow', 'space'] as const) {
      const sc = getTrack(id).sc!;
      expect(sc.L).toBeLessThan((sc.sTo - sc.sFrom) * 0.8); // a real shortcut
      expect(Math.max(...sc.k.map(Math.abs))).toBeLessThan(1 / 12);
    }
    for (const id of TRACK_IDS) for (const k of ITEM_KINDS) expect(ITEM_SKINS[id][k].name).toBeTruthy();
    expect([ITEM_SKINS.snow.banana.name, ITEM_SKINS.candy.bonk.name, ITEM_SKINS.desert.ink.name, ITEM_SKINS.space.bonk.name])
      .toEqual(['Ice slick', 'Gumdrop bonk', 'Sand cloud', 'Meteor bonk']);
  });

  it('CPUs take the shortcut and come back out on the loop', () => {
    const st = createRace({ track: 'meadow', racers: [], cpuFill: 8, seed: 3 });
    const ev = run(st, 200);
    expect(ev.filter(e => e.t === 'shortcut').length).toBeGreaterThan(3);
    expect(st.karts.every(k => k.path === 0 || k.done !== null)).toBe(true);
  });

  it('a kart steered into the shortcut mouth goes down it, then rejoins further on', () => {
    const st = createRace({ track: 'space', racers: [{ id: 'p', name: 'P', color: '#123456' }], cpuFill: 1, seed: 2 });
    run(st, 3.2);
    const tr = getTrack('space'), k = st.karts.find(x => x.id === 'p')!;
    k.s = tr.sc!.sFrom - 3; k.d = 5.5; k.v = 20; k.a = 0;
    setInput(st, 'p', { gas: true });
    const ev = run(st, 1);
    expect(ev.some(e => e.t === 'shortcut' && e.id === 'p')).toBe(true);
    expect(k.path).toBe(1);
    for (let i = 0; i < 60 * 12 && k.path === 1; i++) {
      // keep to the middle of the shortcut
      setInput(st, 'p', { gas: true, steer: Math.max(-1, Math.min(1, -k.d * 0.3 - k.a * 2)) }); step(st); drain(st);
    }
    expect(k.path).toBe(0);
    expect(k.s).toBeGreaterThan(tr.sc!.sTo - 2);
  });

  it('ice: the kart keeps its line; sand: slower', () => {
    const mk = (track: 'snow' | 'desert') => { const st = createRace({ track, racers: [{ id: 'p', name: 'P', color: '#123456' }], cpuFill: 1, seed: 1 }); run(st, 3.1); return st; };
    const snow = mk('snow'), k = snow.karts.find(x => x.id === 'p')!, tr = getTrack('snow'), ice = tr.patches![0];
    k.s = (ice.u0 + 0.01) * tr.L; k.d = 0; k.v = 20; k.a = 0;
    setInput(snow, 'p', { gas: true, steer: 1 }); step(snow);
    expect(k.surface).toBe('ice');
    for (let i = 0; i < 20; i++) step(snow);
    const iceA = k.a;
    const dry = createRace({ track: 'meadow', racers: [{ id: 'p', name: 'P', color: '#123456' }], cpuFill: 1, seed: 1 }); run(dry, 3.1);
    const m = dry.karts.find(x => x.id === 'p')!; m.s = 30; m.d = 0; m.v = 20; m.a = 0;
    setInput(dry, 'p', { gas: true, steer: 1 }); for (let i = 0; i < 21; i++) step(dry);
    expect(Math.abs(iceA)).toBeLessThan(Math.abs(m.a)); // turns less on ice
    const des = mk('desert'), d = des.karts.find(x => x.id === 'p')!, dt = getTrack('desert'), sand = dt.patches![0];
    d.s = (sand.u0 + 0.005) * dt.L; d.d = (sand.d0 + sand.d1) / 2; d.v = 26; d.a = 0;
    setInput(des, 'p', { gas: true }); for (let i = 0; i < 90; i++) { d.d = (sand.d0 + sand.d1) / 2; d.a = 0; step(des); }
    expect(d.v).toBeLessThan(22);
  });

  it('gumdrops roll across and knock karts aside (no spin-out)', () => {
    const st = createRace({ track: 'candy', racers: [{ id: 'p', name: 'P', color: '#123456' }], cpuFill: 1, seed: 1 });
    run(st, 3.1);
    const tr = getTrack('candy'), m = tr.movers![0], k = st.karts.find(x => x.id === 'p')!;
    k.s = m.u * tr.L - 1; k.d = moverD(m, st.t); k.v = 15; k.a = 0;
    const ev = run(st, 0.2);
    expect(ev.some(e => e.t === 'mover' && e.id === 'p')).toBe(true);
    expect(k.spin).toBe(0);
    expect(Math.abs(k.kick)).toBeGreaterThan(3);
  });

  for (const track of ['snow', 'candy', 'desert', 'space'] as const) it(`CPU race on ${track} finishes in 70-110 s, nobody stuck`, () => {
    const st = createRace({ track, racers: [], cpuFill: 8, seed: 11 });
    run(st, 300);
    const done = st.karts.filter(k => k.done !== null);
    expect(done.length).toBeGreaterThanOrEqual(6);
    const win = Math.min(...done.map(k => k.done!));
    expect(win).toBeGreaterThan(70); expect(win).toBeLessThan(110);
  });
});

describe('kart bodies', () => {
  it('four bodies, same stat total; two open, Drifter after 3 races, Rocket after a win', () => {
    expect(BODIES).toHaveLength(4);
    for (const b of BODIES) expect(b.speed + b.handling + b.accel).toBe(STAT_TOTAL);
    expect(unlockedBodies({})).toEqual([1, 2]);
    expect(unlockedBodies({ races: 3 })).toEqual([1, 2, 3]);
    expect(unlockedBodies({ races: 1, wins: 1 })).toEqual([1, 2, 4]);
    expect(bodyStats(4).vmax).toBeGreaterThan(bodyStats(2).vmax);
    expect(bodyStats(2).acc).toBeGreaterThan(bodyStats(4).acc);
    expect(bodyStats(3).turn).toBeGreaterThan(bodyStats(4).turn);
  });
  it('a racer brings its body', () => {
    const st = createRace({ track: 'meadow', racers: [{ id: 'p', name: 'P', color: '#123456', body: 4 }], seed: 1 });
    expect(st.karts.find(k => k.id === 'p')!.body).toBe(4);
    expect(createRace({ track: 'meadow', racers: [{ id: 'p', name: 'P', color: '#123456', body: 99 }], seed: 1 }).karts[0].body).toBe(1);
  });
});

describe('Coin rush', () => {
  it('2 minutes; coins get picked up and come back; standings by coins', () => {
    const st = createRace({ track: 'meadow', mode: 'coins', racers: [], cpuFill: 6, seed: 4 });
    expect(st.coins.length).toBeGreaterThan(15);
    const ev = run(st, COIN_T + 10);
    expect(st.phase).toBe('done');
    expect(st.t).toBeGreaterThanOrEqual(COIN_T); expect(st.t).toBeLessThan(COIN_T + 0.1);
    expect(ev.some(e => e.t === 'timeLeft')).toBe(true);
    expect(ev.filter(e => e.t === 'coin').length).toBeGreaterThan(30);
    expect(st.karts.every(k => k.done === null)).toBe(true);
    const order = standings(st);
    for (let i = 1; i < order.length; i++) expect(order[i - 1].coins).toBeGreaterThanOrEqual(order[i].coins);
  });
  it('a hit drops 3 coins that anyone can grab', () => {
    const st = createRace({ track: 'meadow', mode: 'coins', racers: [{ id: 'p', name: 'P', color: '#123456' }], cpuFill: 2, seed: 4 });
    run(st, 3.1);
    const k = st.karts.find(x => x.id === 'p')!;
    k.coins = 5; k.s = 300; k.d = 0; k.v = 10;
    st.traps.push({ id: 900, kind: 'banana', s: 301, d: 0, owner: 'cpu-1', age: 5, path: 0 });
    const ev = run(st, 0.3);
    expect(ev.some(e => e.t === 'dropCoins' && e.id === 'p' && e.n === 3)).toBe(true);
    expect(k.coins).toBe(2);
    expect(st.coins.filter(c => c.drop).length).toBe(3);
  });
});

describe('Balloon Pop', () => {
  it('3 balloons each; a CPU Balloon Pop game ends with the last kart standing or at 3 minutes', () => {
    const st = createArena({ theme: 'meadow', racers: [], cpuFill: 6, seed: 5 });
    expect(st.karts.every(k => k.balloons === BALLOONS)).toBe(true);
    const ev: ArenaEvent[] = [];
    for (let i = 0; i < 60 * (POP_T + 10) && st.phase !== 'done'; i++) { arenaStep(st); ev.push(...drain(st)); }
    expect(st.phase).toBe('done');
    expect(ev.filter(e => e.t === 'pop').length).toBeGreaterThan(5);
    expect(ev.some(e => e.t === 'firstPop')).toBe(true);
    const alive = st.karts.filter(k => k.out === null);
    if (alive.length === 1) expect(ev.some(e => e.t === 'lastStanding')).toBe(true);
    else expect(st.t).toBeGreaterThanOrEqual(POP_T);
    const order = arenaStandings(st);
    expect(order[0].out).toBeNull();
    // Karts that are out are ordered by who lasted longest.
    const outs = order.filter(k => k.out !== null).map(k => k.out!);
    expect(outs).toEqual(outs.slice().sort((a, b) => b - a));
    for (const k of st.karts) expect(Math.hypot(k.x, k.z)).toBeLessThan(57);
  });
  it('the last balloon puts a kart out; it is out of the way after that', () => {
    const st = createArena({ theme: 'snow', racers: [{ id: 'p', name: 'P', color: '#123456' }], cpuFill: 2, seed: 1 });
    for (let i = 0; i < 200; i++) arenaStep(st);
    drain(st);
    const k = st.karts.find(x => x.id === 'p')!;
    k.balloons = 1; k.x = 40; k.z = 10; k.v = 0;
    st.traps.push({ id: 900, kind: 'banana', x: 40, z: 10, owner: 'cpu-1', age: 5 });
    arenaStep(st);
    const ev = drain(st);
    expect(ev.some(e => e.t === 'out' && e.id === 'p')).toBe(true);
    expect(k.out).not.toBeNull();
    expect(arenaStandings(st).at(-1)!.id).toBe('p');
  });
  it('is deterministic for a seed', () => {
    const a = runArenaToEnd(createArena({ theme: 'candy', racers: [], cpuFill: 5, seed: 9 }));
    const b = runArenaToEnd(createArena({ theme: 'candy', racers: [], cpuFill: 5, seed: 9 }));
    expect(arenaStandings(a).map(k => [k.id, k.out, k.balloons])).toEqual(arenaStandings(b).map(k => [k.id, k.out, k.balloons]));
  });
});
