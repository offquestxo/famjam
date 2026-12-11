// PartyKart in the room (Phase 8b): mode and track settings, the garage, scoring and awards per mode.
import { describe, it, expect } from 'vitest';
import { nextAlarm } from '../src/index.ts';
import { GARAGE_MS, PLACE_POINTS } from '../src/games/kart.ts';
import { Sim } from './sim.ts';

function setup(patch: Record<string, unknown> = {}) {
  const sim = new Sim(5);
  const bots = [sim.join('Ann', 'kid'), sim.join('Ben', 'teen'), sim.join('Cal', 'adult')];
  sim.send({ t: 'control', now: sim.now, by: { role: 'host' }, msg: { t: 'settings', patch } });
  return { sim, bots };
}
const hv = (sim: Sim) => sim.hostView() as any;
const pv = (b: any) => b.view.view;
const act = (sim: Sim, b: any, msg: any) => sim.send({ t: 'act', now: sim.now, pid: b.pid, msg });
const done = (sim: Sim, order: string[], stats: Record<string, unknown>) => sim.send({ t: 'hostact', now: sim.now, msg: { t: 'kartDone', order, stats } });

describe('PartyKart settings and garage', () => {
  it('Race on a random track by default', () => {
    const { sim } = setup();
    expect(sim.state.settings.kartMode).toBe('race');
    expect(sim.state.settings.kartTrack).toBe('random');
    sim.start('party-kart');
    expect(hv(sim).mode).toBe('race');
    expect(['meadow', 'beach', 'snow', 'candy', 'desert', 'space']).toContain(hv(sim).track);
  });
  it('the host picks the mode and the track; nonsense is ignored', () => {
    const { sim } = setup({ kartMode: 'balloon', kartTrack: 'snow' });
    sim.send({ t: 'control', now: sim.now, by: { role: 'host' }, msg: { t: 'settings', patch: { kartMode: 'drag', kartTrack: 'moon' } } });
    sim.start('party-kart');
    expect([hv(sim).mode, hv(sim).modeName, hv(sim).track]).toEqual(['balloon', 'Balloon Pop', 'snow']);
  });
  it('garage: phones pick a body; the race starts when everyone is ready', () => {
    const { sim, bots } = setup();
    sim.start('party-kart');
    expect(hv(sim).phase).toBe('garage');
    expect(pv(bots[0]).body).toBe(1);
    act(sim, bots[0], { t: 'body', body: 3 });
    act(sim, bots[0], { t: 'body', body: 9, ready: true }); // not a body: keeps 3
    act(sim, bots[1], { t: 'body', body: 2, ready: true });
    expect(hv(sim).phase).toBe('garage');
    act(sim, bots[2], { t: 'body', body: 4, ready: true });
    expect(hv(sim).phase).toBe('race');
    expect(hv(sim).racers.map((r: any) => r.body)).toEqual([3, 2, 4]);
    act(sim, bots[2], { t: 'body', body: 1 }); // too late
    expect(hv(sim).racers[2].body).toBe(4);
  });
  it('garage: the race starts anyway after the time', () => {
    const { sim } = setup();
    sim.start('party-kart');
    expect(hv(sim).duration).toBe(sim.state.speed * GARAGE_MS);
    sim.now = nextAlarm(sim.state); sim.send({ t: 'tick', now: sim.now });
    expect(hv(sim).phase).toBe('race');
  });
});

describe('PartyKart scoring and awards', () => {
  const play = (mode: string, stats: (ids: string[]) => Record<string, unknown>) => {
    const { sim, bots } = setup({ kartMode: mode });
    sim.start('party-kart');
    for (const b of bots) act(sim, b, { t: 'body', body: 1, ready: true });
    const ids = bots.map(b => b.pid);
    done(sim, [ids[2], 'cpu-1', ids[0], ids[1]], stats(ids));
    expect(sim.state.state).not.toBe('game');
    return { sim, ids };
  };
  it('places score with the Race table in every mode (CPUs take places too)', () => {
    for (const mode of ['race', 'balloon', 'coins']) {
      const { sim, ids } = play(mode, () => ({}));
      const score = (id: string) => sim.state.players.find(p => p.id === id)!.score;
      expect([score(ids[2]), score(ids[0]), score(ids[1])]).toEqual([PLACE_POINTS[0], PLACE_POINTS[2], PLACE_POINTS[3]]);
    }
  });
  const awards = (sim: Sim) => (sim.state.final?.awards || []).map((a: any) => [a.title, a.player.name]);
  it('Balloon Pop: Balloon Buster', () => {
    const { sim } = play('balloon', ids => ({ [ids[0]]: { pops: 4, hits: 4 }, [ids[1]]: { pops: 1 } }));
    expect(awards(sim)).toContainEqual(['Balloon Buster', 'Ann']);
    expect(awards(sim).map(a => a[0])).not.toContain('Coin Collector');
  });
  it('Coin rush: Coin Collector', () => {
    const { sim } = play('coins', ids => ({ [ids[1]]: { coins: 30 }, [ids[2]]: { coins: 12 } }));
    expect(awards(sim)).toContainEqual(['Coin Collector', 'Ben']);
  });
  it('Race: no Comeback Kart (awards go to top performers only)', () => {
    const { sim } = play('race', ids => ({ [ids[1]]: { climb: 4 } }));
    expect(awards(sim).map(a => a[0])).not.toContain('Comeback Kart');
  });
});
