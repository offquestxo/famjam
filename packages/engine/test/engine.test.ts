import { describe, it, expect } from 'vitest';
import { GAMES, reduce, createRoom, views, nextAlarm } from '../src/index.ts';
import { Sim } from './sim.ts';

function party(seed = 42, opts = {}) {
  const sim = new Sim(seed, opts);
  sim.join('Ann', 'kid'); sim.join('Ben', 'teen'); sim.join('Cal', 'adult');
  return sim;
}

function playGame(sim: Sim, key: string) {
  sim.sketchWord = null;
  const r = sim.start(key);
  expect((r.reply as any).error).toBeNull();
  if (key === 'party-kart') {
    for (const b of sim.bots) sim.act(b); // garage: pick a body, ready
    for (const b of sim.bots) sim.act(b); // race: gamepad input
    sim.send({ t: 'hostact', now: sim.now, msg: { t: 'kartDone', order: sim.bots.map(b => b.pid).reverse() } });
  }
  expect(sim.playUntilFinal()).toBe(true);
  // Every phone is on the final screen too.
  for (const b of sim.bots) expect(b.view.view.type).toBe('final');
  const board = sim.hostView().board;
  sim.send({ t: 'control', now: sim.now, by: { role: 'host' }, msg: { t: 'lobby' } });
  return board;
}

describe('all 13 games', () => {
  it('lists the 13 games', () => expect(GAMES.map(g => g.key)).toHaveLength(13));

  for (const g of GAMES) {
    it(`${g.key} plays to the end`, () => {
      const sim = party();
      const board = playGame(sim, g.key);
      expect(board).toHaveLength(3);
      expect(board.some((p: any) => p.score > 0)).toBe(true);
    });
  }

  it('the host saw every phase type', () => {
    const sim = party();
    for (const g of GAMES) playGame(sim, g.key);
    for (const k of ['whosaid:question', 'whosaid:reveal', 'decoy:write', 'decoy:vote', 'decoy:reveal', 'doodle:draw', 'doodle:vote',
      'sketch:draw', 'sketch:reveal', 'timeline:order', 'mostlikely:vote', 'guesstimate:guess', 'kart:garage', 'kart:race', 'final:',
      'kartIn', 'sketch', 'sketchSync', 'doodles']) expect(sim.seen, k).toContain(k);
  });
});

describe('pure and serializable', () => {
  it('same seed + same events = same result', () => {
    const a = party(7), b = party(7);
    expect(playGame(a, 'family-trivia')).toEqual(playGame(b, 'family-trivia'));
    expect(playGame(a, 'mystery-box')).toEqual(playGame(b, 'mystery-box'));
  });

  it('every game survives a JSON save/restore after every single event', () => {
    const sim = party(3, { roundTrip: true });
    for (const g of GAMES) playGame(sim, g.key);
  });

  it('never mutates the state it is given', () => {
    // Sim deep-freezes the input of every reduce() call; reaching here means no writes happened.
    const sim = party();
    playGame(sim, 'sketch-guess');
    expect(sim.steps).toBeGreaterThan(10);
  });

  it('timers are deadlines in state, not callbacks', () => {
    const sim = party();
    sim.start('family-trivia');
    expect(sim.state.timers).toEqual([{ at: expect.any(Number), key: 'next' }]);
    const before = JSON.stringify(sim.state);
    // A tick before the deadline changes nothing.
    sim.send({ t: 'tick', now: sim.now + 1 });
    expect(JSON.stringify(sim.state)).toBe(before);
  });
});

describe('room rules', () => {
  const mk = () => createRoom({ code: 'ABCD', hostToken: 't', seed: 1, drafts: true, now: 0 });
  const join = (s: any, conn: string, data: any) => reduce(s, { t: 'join', now: 0, conn, data });

  it('rejects duplicate names, empty names and a 17th player', () => {
    let s = join(mk(), 'c1', { name: 'Ann' }).state;
    expect((join(s, 'c2', { name: 'ann' }).reply as any).error).toMatch(/already/);
    expect((join(s, 'c2', { name: '  ' }).reply as any).error).toMatch(/name/);
    for (let i = 0; i < 15; i++) s = join(s, 'x' + i, { name: 'P' + i }).state;
    expect((join(s, 'c99', { name: 'Late' }).reply as any).error).toMatch(/full/);
  });

  it('rejoin keeps the same player, score and leader; first player leads', () => {
    let r = join(mk(), 'c1', { name: 'Ann' });
    const pid = (r.reply as any).pid;
    r = join(r.state, 'c2', { name: 'Bob' });
    expect(r.state.leaderId).toBe(pid);
    r = reduce(r.state, { t: 'control', now: 0, by: { role: 'player', pid }, msg: { t: 'start', game: 'mystery-box' } });
    expect(r.state.state).toBe('game');
    r = reduce(r.state, { t: 'leave', now: 0, conn: 'c1', pid });
    expect(r.state.players.find(p => p.id === pid)!.connected).toBe(false);
    r = join(r.state, 'c3', { name: 'Ann', pid });
    expect((r.reply as any).pid).toBe(pid);
    expect(r.state.players).toHaveLength(2);
  });

  it('a stale connection closing does not disconnect the player', () => {
    let r = join(mk(), 'c1', { name: 'Ann' });
    const pid = (r.reply as any).pid;
    r = join(r.state, 'c2', { name: 'Ann', pid });
    r = reduce(r.state, { t: 'leave', now: 0, conn: 'c1', pid });
    expect(r.state.players[0].connected).toBe(true);
  });

  it('only the host or the party leader controls the game', () => {
    let r = join(mk(), 'c1', { name: 'Ann' });
    r = join(r.state, 'c2', { name: 'Bob' });
    const bob = (r.reply as any).pid;
    r = reduce(r.state, { t: 'control', now: 0, by: { role: 'player', pid: bob }, msg: { t: 'start', game: 'family-trivia' } });
    expect(r.state.state).toBe('lobby');
  });

  it('typing the real answer in a decoy round counts as knowing it, then asks for a decoy', () => {
    const sim = party();
    sim.start('mystery-box');
    sim.now = sim.state.timers[0].at; sim.send({ t: 'tick', now: sim.now });
    const truth = sim.state.game.prompts[0].a;
    sim.send({ t: 'act', now: sim.now, pid: sim.bots[0].pid, msg: { t: 'write', text: '  ' + truth.toUpperCase() + '!' } });
    expect(sim.bots[0].view.view.knew).toBe(true);
    expect(sim.bots[0].view.view.submitted).toBeNull();
  });

  it('private info stays private: only the drawer sees the word', () => {
    const sim = party();
    sim.start('sketch-guess');
    sim.now = sim.state.timers[0].at; sim.send({ t: 'tick', now: sim.now });
    // Choosing: only the drawer sees the three offers.
    let v = views(sim.state, sim.now);
    const withOffers = v.players.filter(p => p.msg.view.offers);
    expect(withOffers).toHaveLength(1);
    expect(withOffers[0].msg.view.offers).toHaveLength(3);
    expect(v.host.view.offers).toBeUndefined();
    sim.send({ t: 'act', now: sim.now, pid: withOffers[0].pid, msg: { t: 'pick', i: 2 } });
    v = views(sim.state, sim.now);
    const withWord = v.players.filter(p => p.msg.view.word);
    expect(withWord).toHaveLength(1);
    expect(withWord[0].msg.view.role).toBe('drawer');
    expect(v.host.view.word).toBeUndefined();
  });

  it('production rooms serve approved content only', () => {
    let s = createRoom({ code: 'PROD', hostToken: 't', seed: 1, drafts: false, now: 0 });
    s = join(s, 'c1', { name: 'Ann' }).state;
    const r = reduce(s, { t: 'control', now: 0, by: { role: 'host' }, msg: { t: 'start', game: 'bible-trivia' } });
    expect((r.reply as any).error).toMatch(/no approved content/);
    expect(r.state.state).toBe('lobby');
  });

  it('an idle room asks to be destroyed', () => {
    const s = mk();
    const r = reduce(s, { t: 'tick', now: 31 * 60e3 });
    expect(r.effects).toContainEqual({ t: 'destroy' });
  });
});

describe('no tells in multiple choice', () => {
  it('Mystery Box shows the real answer and the decoys the same way', () => {
    const sim = party(7);
    sim.start('mystery-box');
    // Bots type lowercase decoys; content answers are stored lowercase too.
    for (let i = 0; i < 200 && sim.hostView().phase !== 'vote'; i++) {
      let acted = false; for (const b of sim.bots) acted = sim.act(b) || acted;
      if (!acted) { sim.now = Math.max(sim.now, nextAlarm(sim.state)); sim.send({ t: 'tick', now: sim.now }); }
    }
    const opts: { text: string }[] = sim.bots[0].view.view.options;
    expect(opts.length).toBeGreaterThan(1);
    for (const o of opts) expect(o.text).toMatch(/^[^a-z].*[^.!\s]$/);
  });

  it('quiz answers land evenly on A-D', () => {
    const pos = [0, 0, 0, 0];
    for (let seed = 1; seed <= 20; seed++) {
      const sim = party(seed);
      sim.start('family-trivia');
      let last = -1;
      for (let i = 0; i < 2000 && sim.state.state !== 'final'; i++) {
        const v = sim.hostView();
        if (v.type === 'trivia' && v.phase === 'reveal' && v.qn !== last) { last = v.qn; for (const c of v.cards) if (c.options.length === 4) pos[c.answer]++; }
        let acted = false; for (const b of sim.bots) acted = sim.act(b) || acted;
        if (!acted) { sim.now = Math.max(sim.now, nextAlarm(sim.state)); sim.send({ t: 'tick', now: sim.now }); }
      }
    }
    const n = pos.reduce((a, b) => a + b, 0);
    for (const c of pos) expect(c / n).toBeGreaterThan(0.17);
  });
});
