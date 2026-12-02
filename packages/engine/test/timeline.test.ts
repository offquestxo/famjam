// Bible Timeline (owner spec, Phase 7e).
import { describe, it, expect } from 'vitest';
import { LIBRARY, ERAS, timelineNarration } from '@famjam/content';
import { nextAlarm } from '../src/index.ts';
import { TL_COUNT, TL_LAYOUT, TL_POINTS, TL_TIME, pairsRight, spread } from '../src/games/timeline.ts';
import { Sim, type Bot } from './sim.ts';

function setup() {
  const sim = new Sim(11);
  const [kid, teen, adult] = [sim.join('Ava', 'kid'), sim.join('Ben', 'teen'), sim.join('Cal', 'adult')];
  return { sim, kid, teen, adult };
}
const view = (sim: Sim) => sim.hostView() as any;
const pv = (b: Bot) => (b.view as any).view;
const g = (sim: Sim) => sim.state.game as any;
function until(sim: Sim, round: number, phase: string, max = 200) {
  const at = () => view(sim).round === round && view(sim).phase === phase;
  for (let i = 0; i < max && !at() && sim.state.state === 'game'; i++) { sim.now = Math.max(sim.now, nextAlarm(sim.state)); sim.send({ t: 'tick', now: sim.now }); }
  expect([view(sim).round, view(sim).phase]).toEqual([round, phase]);
}
const act = (sim: Sim, b: Bot, msg: any) => sim.send({ t: 'act', now: sim.now, pid: b.pid, msg });
const score = (sim: Sim, b: Bot) => sim.state.players.find(p => p.id === b.pid)!.score;
const sorted = (b: Bot) => pv(b).items.map((x: any) => x.id).sort((a: string, c: string) => +a.slice(1) - +c.slice(1));

describe('Bible Timeline content', () => {
  const all = LIBRARY.bibleTimeline;
  it('DRAFT sets in three book packs; every kind for the layout; 5 events (Grand Timeline 8)', () => {
    expect(new Set(all.map(x => x.pack))).toEqual(new Set(['old-testament', 'new-testament', 'whole-bible']));
    for (const k of ['story', 'life', 'bible', 'books', 'grand']) expect(all.some(x => x.payload.kind === k)).toBe(true);
    for (const x of all) {
      expect(x.status).toBe('draft');
      expect(x.payload.events).toHaveLength(x.payload.kind === 'grand' ? 8 : 5);
      expect(new Set(x.payload.events.map(e => e.text)).size).toBe(x.payload.events.length);
      for (const e of x.payload.events) {
        expect(e.e).toBeTruthy();
        if (x.payload.kind === 'books') expect(e.era).toBeNull();
        else { expect(e.ref).toBeTruthy(); expect(ERAS.map(([k]) => k)).toContain(e.era); }
      }
    }
  });
  it('events along the whole Bible go forward through the eras', () => {
    const order = ERAS.map(([k]) => k as string);
    for (const x of all.filter(x => x.payload.kind === 'bible' || x.payload.kind === 'grand')) {
      const at = x.payload.events.map(e => order.indexOf(e.era!));
      expect(at).toEqual(at.slice().sort((a, b) => a - b));
    }
  });
  it('no dates anywhere players can see', () => {
    for (const x of all) for (const e of x.payload.events) expect(e.text).not.toMatch(/\b\d{4}\b|\bB\.?C\.?E?\b|\bA\.?D\.?\b/);
  });
  it('Ette narrates the events in order', () => {
    expect(timelineNarration(['A', 'B', 'C'])).toBe('First: A. Then: B. And last: C.');
  });
});

describe('Bible Timeline', () => {
  it('6 rounds of 45 s in the approved layout; Kids 3, Teens 4, Adults 5; Grand Timeline 4, 6, 8', () => {
    const { sim, kid, teen, adult } = setup();
    sim.start('bible-timeline');
    expect(TL_LAYOUT.join(' ')).toBe('story life bible books story grand');
    until(sim, 1, 'order');
    expect(view(sim).rounds).toBe(6);
    expect(view(sim).duration).toBe(sim.state.speed * TL_TIME.order);
    expect([pv(kid).items.length, pv(teen).items.length, pv(adult).items.length]).toEqual([3, 4, 5]);
    for (let r = 1; r <= 6; r++) {
      until(sim, r, 'order');
      const set = g(sim).sets[r - 1];
      expect(set.kind).toBe(TL_LAYOUT[r - 1]);
    }
    expect([pv(kid).items.length, pv(teen).items.length, pv(adult).items.length]).toEqual([TL_COUNT.grand.easy, TL_COUNT.grand.medium, TL_COUNT.grand.hard]);
    expect(view(sim).grand).toBe(true);
  });

  it('Kids and Teens get events spread through the set: first and last always', () => {
    expect(spread(5, 3)).toEqual([0, 2, 4]);
    expect(spread(5, 4)).toEqual([0, 1, 3, 4]);
    expect(spread(8, 4)).toEqual([0, 2, 5, 7]);
    expect(spread(8, 6)).toEqual([0, 1, 3, 4, 6, 7]);
    expect(spread(5, 5)).toEqual([0, 1, 2, 3, 4]);
  });

  it('cards never arrive already in order', () => {
    const { sim, kid, teen, adult } = setup();
    sim.start('bible-timeline');
    for (let r = 1; r <= 6; r++) {
      until(sim, r, 'order');
      for (const b of [kid, teen, adult]) expect(pv(b).items.map((x: any) => x.id)).not.toEqual(sorted(b));
    }
  });

  it('1000 shared across neighbouring pairs; a perfect order adds up to 500 for speed', () => {
    expect(pairsRight(['e0', 'e1', 'e2', 'e3', 'e4'])).toBe(4);
    expect(pairsRight(['e1', 'e0', 'e2', 'e3', 'e4'])).toBe(3);
    expect(pairsRight(['e4', 'e3', 'e2', 'e1', 'e0'])).toBe(0);
    const { sim, kid, teen, adult } = setup();
    sim.start('bible-timeline');
    until(sim, 1, 'order');
    act(sim, kid, { t: 'order', ids: sorted(kid) }); // perfect, at once
    const t = sorted(teen); act(sim, teen, { t: 'order', ids: [t[1], t[0], t[2], t[3]] }); // 2 of 3 pairs
    sim.now += view(sim).duration / 2;
    act(sim, adult, { t: 'order', ids: sorted(adult) }); // perfect, halfway
    expect(view(sim).phase).toBe('reveal');
    expect(score(sim, kid)).toBe(TL_POINTS.pairs + TL_POINTS.speed);
    expect(score(sim, teen)).toBe(Math.round(TL_POINTS.pairs * 2 / 3));
    expect(score(sim, adult)).toBe(TL_POINTS.pairs + TL_POINTS.speed / 2);
  });

  it('Lock it in: +500 for a perfect order, −500 otherwise, never below 0', () => {
    const { sim, kid, teen, adult } = setup();
    sim.start('bible-timeline');
    until(sim, 1, 'order');
    act(sim, kid, { t: 'order', ids: sorted(kid), lock: true });
    const t = sorted(teen); act(sim, teen, { t: 'order', ids: [t[1], t[0], t[2], t[3]], lock: true });
    act(sim, adult, { t: 'order', ids: sorted(adult).reverse(), lock: true });
    expect(score(sim, kid)).toBe(TL_POINTS.pairs + TL_POINTS.speed + TL_POINTS.lock);
    expect(score(sim, teen)).toBe(Math.round(TL_POINTS.pairs * 2 / 3) - TL_POINTS.lock);
    expect(score(sim, adult)).toBe(0); // 0 pairs and −500: stays at 0
    expect(g(sim).results[kid.pid].lockPts).toBe(TL_POINTS.lock);
    expect(view(sim).results.find((r: any) => r.id === teen.pid).lock).toBe(true);
  });

  it('Grand Timeline: everything ×2, Lock it in too', () => {
    const { sim, kid, teen, adult } = setup();
    sim.start('bible-timeline');
    until(sim, 6, 'order');
    const before = [score(sim, kid), score(sim, teen), score(sim, adult)];
    act(sim, kid, { t: 'order', ids: sorted(kid), lock: true });
    act(sim, teen, { t: 'order', ids: sorted(teen) });
    const a = sorted(adult); act(sim, adult, { t: 'order', ids: [a[1], a[0], ...a.slice(2)], lock: true }); // 6 of 7 pairs, not perfect
    expect(score(sim, kid) - before[0]).toBe(2 * (TL_POINTS.pairs + TL_POINTS.speed) + 2 * TL_POINTS.lock);
    expect(score(sim, teen) - before[1]).toBe(2 * (TL_POINTS.pairs + TL_POINTS.speed));
    expect(score(sim, adult)).toBe(Math.max(0, before[2] + 2 * Math.round(TL_POINTS.pairs * 6 / 7) - 2 * TL_POINTS.lock));
  });

  it('only whole orders of this player\'s own cards count', () => {
    const { sim, kid } = setup();
    sim.start('bible-timeline');
    until(sim, 1, 'order');
    act(sim, kid, { t: 'order', ids: sorted(kid).slice(1) });
    act(sim, kid, { t: 'order', ids: ['e0', 'e1', 'e3'] }); // e3 is not a Kids card (Kids get 0, 2, 4)
    expect(pv(kid).submitted).toBe(false);
  });

  it('the reveal shows the true order with references; the big picture grows (not the order of books)', () => {
    const { sim } = setup();
    sim.start('bible-timeline');
    until(sim, 1, 'reveal');
    const v = view(sim);
    expect(v.correct.length).toBe(g(sim).sets[0].events.length);
    expect(v.correct.every((c: any) => c.ref)).toBe(true);
    const count = () => view(sim).big.reduce((n: number, e: any) => n + e.events.length, 0);
    const n1 = count();
    expect(n1).toBeGreaterThan(0);
    until(sim, 4, 'reveal');
    const n4 = count();
    until(sim, 5, 'order');
    expect(count()).toBe(n4); // books added nothing
    expect(view(sim).big.map((e: any) => e.label)).toEqual(ERAS.map(([, l]) => l));
  });

  it('Ette narrates the order only when a Kids player is in the room', () => {
    const a = setup();
    a.sim.start('bible-timeline');
    until(a.sim, 1, 'reveal');
    expect(view(a.sim).narrate.text).toMatch(/^First: /);
    const sim = new Sim(3); sim.join('Ben', 'teen'); sim.join('Cal', 'adult');
    sim.start('bible-timeline');
    until(sim, 1, 'reveal');
    expect(view(sim).narrate).toBeNull();
  });

  it('plays to the final screen with awards', () => {
    const { sim } = setup();
    sim.start('bible-timeline');
    expect(sim.playUntilFinal()).toBe(true);
  });
});
