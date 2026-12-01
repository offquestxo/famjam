import { describe, expect, it } from 'vitest';
import { createRace, getTrack, runToEnd, setInput, standings, step, TRACK_IDS, outline, rollItem, itemWeights, type RaceState, type RaceEvent } from '../src/index.ts';

const humans = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `p${i}`, name: `P${i}`, color: '#123456' }));
const drain = (st: RaceState) => { const e = st.events; st.events = []; return e; };

describe('tracks', () => {
  for (const id of TRACK_IDS) it(`${id} is a sensible closed loop`, () => {
    const tr = getTrack(id);
    expect(tr.L).toBeGreaterThan(600);
    expect(tr.L).toBeLessThan(1000);
    // Evenly spaced samples.
    for (let i = 0; i < tr.N; i++) {
      const j = (i + 1) % tr.N, d = Math.hypot(tr.x[j] - tr.x[i], tr.z[j] - tr.z[i]);
      expect(Math.abs(d - tr.L / tr.N)).toBeLessThan(0.2);
    }
    // No corner tighter than a 12 m radius.
    expect(Math.max(...tr.k.map(Math.abs))).toBeLessThan(1 / 12);
    expect(outline(tr).length).toBe(120);
  });
});

describe('items', () => {
  it('leaders get defensive items, the back gets catch-up ones', () => {
    const front = itemWeights(1, 8), back = itemWeights(8, 8);
    expect(front.ink).toBe(0);
    expect(back.boost + back.shot + back.ink).toBeGreaterThan(front.boost + front.shot + front.ink);
    expect(rollItem(1, 1, 0)).toBe('boost');
  });
});

describe('race', () => {
  it('fills the grid with CPU karts to 4', () => {
    expect(createRace({ track: 'meadow', racers: humans(1), seed: 1 }).karts.length).toBe(4);
    expect(createRace({ track: 'meadow', racers: humans(6), seed: 1 }).karts.length).toBe(6);
    expect(createRace({ track: 'meadow', racers: humans(10), seed: 1 }).karts.length).toBe(8);
  });

  for (const track of TRACK_IDS) it(`CPU-only race on ${track} finishes in about 90 s`, () => {
    const st = createRace({ track, racers: [], cpuFill: 8, seed: 7 });
    const events: RaceEvent[] = [];
    for (let i = 0; i < 60 * 300 && st.phase !== 'done'; i++) { step(st); events.push(...drain(st)); }
    expect(st.phase).toBe('done');
    const done = st.karts.filter(k => k.done !== null);
    expect(done.length).toBeGreaterThanOrEqual(6);
    const win = Math.min(...done.map(k => k.done!));
    expect(win).toBeGreaterThan(70);
    expect(win).toBeLessThan(110);
    // Items get picked up and used, and karts get hit.
    expect(events.filter(e => e.t === 'item').length).toBeGreaterThan(10);
    expect(events.filter(e => e.t === 'use').length).toBeGreaterThan(5);
    expect(events.some(e => e.t === 'hit' || e.t === 'blocked')).toBe(true);
    expect(events.filter(e => e.t === 'finalLap').length).toBeGreaterThan(0);
    // Nobody leaves the road for long.
    for (const k of st.karts) expect(Math.abs(k.d)).toBeLessThan(12);
  });

  it('is deterministic for a seed', () => {
    const a = runToEnd(createRace({ track: 'beach', racers: [], cpuFill: 6, seed: 42 }));
    const b = runToEnd(createRace({ track: 'beach', racers: [], cpuFill: 6, seed: 42 }));
    expect(standings(a).map(k => [k.id, k.done])).toEqual(standings(b).map(k => [k.id, k.done]));
  });

  it('a human holding gas and steering by hand gets round', () => {
    const st = createRace({ track: 'meadow', racers: humans(1), cpuFill: 1, seed: 3 });
    const me = st.karts[0];
    for (let i = 0; i < 60 * 200 && st.phase !== 'done'; i++) {
      // Simple driver: steer toward the centre line ahead, like a player on the buttons.
      const tr = getTrack('meadow');
      const want = Math.atan2(-me.d, 15);
      const err = want - me.a + tr.k[Math.floor((((me.s + 6) / tr.L) % 1 + 1) % 1 * tr.N)] * 6;
      setInput(st, me.id, { gas: true, steer: err > 0.05 ? 1 : err < -0.05 ? -1 : 0, use: Math.floor(i / 120) });
      step(st);
    }
    expect(me.done).not.toBeNull();
    expect(me.done!).toBeLessThan(130);
  });

  it('countdown holds karts on the grid, then GO', () => {
    const st = createRace({ track: 'meadow', racers: humans(2), seed: 1 });
    const s0 = st.karts.map(k => k.s);
    setInput(st, 'p0', { gas: true });
    for (let i = 0; i < 60 * 2.9; i++) step(st);
    expect(st.phase).toBe('countdown');
    expect(st.karts.map(k => k.s)).toEqual(s0);
    for (let i = 0; i < 20; i++) step(st);
    expect(drain(st).some(e => e.t === 'go')).toBe(true);
    expect(st.karts.find(k => k.id === 'p0')!.v).toBeGreaterThan(0);
  });

  it('item use fires once per press; shots warn the target; shields block', () => {
    const st = createRace({ track: 'meadow', racers: humans(2), cpuFill: 2, seed: 5 });
    for (let i = 0; i < 200; i++) step(st);
    drain(st);
    const [a, b] = [st.karts.find(k => k.id === 'p0')!, st.karts.find(k => k.id === 'p1')!];
    a.s = 100; a.d = 0; b.s = 130; b.d = 0; a.v = b.v = 0;
    a.item = 'shot';
    setInput(st, 'p0', { use: 1 }); step(st);
    setInput(st, 'p0', { use: 1 }); step(st);
    const ev = drain(st);
    expect(ev.filter(e => e.t === 'use').length).toBe(1);
    expect(ev.some(e => e.t === 'incoming' && e.id === 'p1')).toBe(true);
    b.shield = 5;
    for (let i = 0; i < 120; i++) { a.v = b.v = 0; step(st); }
    const ev2 = drain(st);
    expect(ev2.some(e => e.t === 'blocked' && e.id === 'p1')).toBe(true);
    expect(b.spin).toBe(0);
  });

  it('ink reaches everyone ahead', () => {
    const st = createRace({ track: 'meadow', racers: humans(3), cpuFill: 3, seed: 9 });
    for (let i = 0; i < 200; i++) step(st);
    drain(st);
    const [a, b, c] = ['p0', 'p1', 'p2'].map(id => st.karts.find(k => k.id === id)!);
    a.s = 50; b.s = 80; c.s = 20; a.item = 'ink';
    setInput(st, 'p0', { use: 1 }); step(st);
    const ink = drain(st).filter(e => e.t === 'inked').map(e => (e as { id: string }).id);
    expect(ink).toContain('p1');
    expect(ink).not.toContain('p2');
    expect(b.ink).toBeGreaterThan(0);
  });
});
