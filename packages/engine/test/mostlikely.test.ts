// Most Likely To (owner spec, Phase 7a): 10 rounds, 15 s votes, self-votes allowed, counts only,
// majority + prediction + picked scoring, 10 s runoff on a tie, 20 s defend countdown, the family's own
// prompts, a bonus Who wrote this? round and a yearbook end screen.
import { describe, it, expect } from 'vitest';
import { nextAlarm } from '../src/index.ts';
import { ML_POINTS, ML_TIME } from '../src/games/mostlikely.ts';
import { Sim, type Bot } from './sim.ts';

function setup(n = 3) {
  const sim = new Sim(7);
  const bots = ['Ava', 'Ben', 'Cal', 'Dee', 'Eli'].slice(0, n).map(name => sim.join(name, 'adult'));
  return { sim, bots };
}
const view = (sim: Sim) => sim.hostView() as any;
/** Jump the clock alarm by alarm until the TV shows `phase` (or the game ends). */
function until(sim: Sim, phase: string, max = 60) {
  for (let i = 0; i < max && view(sim).phase !== phase && sim.state.state === 'game'; i++) {
    sim.now = Math.max(sim.now, nextAlarm(sim.state));
    sim.send({ t: 'tick', now: sim.now });
  }
  expect(view(sim).phase).toBe(phase);
}
const vote = (sim: Sim, by: Bot, target: Bot, predict?: number) =>
  sim.send({ t: 'act', now: sim.now, pid: by.pid, msg: { t: 'vote', pid: target.pid, predict } });
const score = (sim: Sim, b: Bot) => sim.state.players.find(p => p.id === b.pid)!.score;

describe('Most Likely To', () => {
  it('10 rounds, 15 s votes, then a 7 s reveal and a 20 s defend countdown for the picked player', () => {
    const { sim, bots: [a, b, c] } = setup();
    sim.start('most-likely');
    until(sim, 'vote');
    const v = view(sim);
    expect(v.rounds).toBe(10);
    expect(v.duration).toBe(sim.state.speed * ML_TIME.vote);
    vote(sim, a, b, 0); vote(sim, b, b, 2); vote(sim, c, b, 0); // everyone in: the vote closes at once
    expect(view(sim).phase).toBe('reveal');
    expect(view(sim).duration).toBe(sim.state.speed * ML_TIME.reveal);
    until(sim, 'defend');
    expect(view(sim).duration).toBe(sim.state.speed * ML_TIME.defend);
    expect(view(sim).top.map((p: any) => p.name)).toEqual(['Ben']);
  });

  it('scores the majority, the prediction and being picked (self-votes allowed)', () => {
    const { sim, bots: [a, b, c] } = setup();
    sim.start('most-likely');
    until(sim, 'vote');
    vote(sim, a, b, 0); // Ava gets 1 vote (from Cal): off by one
    vote(sim, b, b, 2); // Ben votes for himself and predicts his 2 votes exactly
    vote(sim, c, a, 1); // Cal gets none: off by one; Cal missed the majority
    expect(score(sim, a)).toBe(ML_POINTS.match + ML_POINTS.predictNear + 1 * ML_POINTS.perVote);
    expect(score(sim, b)).toBe(ML_POINTS.match + ML_POINTS.predictExact + 2 * ML_POINTS.perVote);
    expect(score(sim, c)).toBe(ML_POINTS.predictNear);
    const me = (sim.bots.find(x => x === b)!.view as any).view;
    expect(me.parts).toMatchObject({ match: 500, predict: 300, picked: 100 });
    expect(me.myVotes).toBe(2);
  });

  it('shows counts only: no view says who voted for whom', () => {
    const { sim, bots: [a, b, c] } = setup();
    sim.start('most-likely');
    until(sim, 'vote');
    vote(sim, a, c, 1); vote(sim, b, c, 1); vote(sim, c, a, 1);
    const tv = JSON.stringify(view(sim));
    expect(view(sim).tally.find((t: any) => t.name === 'Cal').votes).toBe(2);
    expect(tv).not.toMatch(/voter|votedBy|from/);
    for (const bot of [a, b, c]) {
      const pv = (bot.view as any).view;
      expect(Object.keys(pv)).not.toContain('votes');
      expect(JSON.stringify(pv)).not.toContain(a.pid === bot.pid ? b.pid : a.pid + '"voted'); // only your own vote
    }
  });

  it('a tie at the top goes to a 10 s runoff between the tied players; matching follows the runoff', () => {
    const { sim, bots: [a, b, c, d] } = setup(4);
    sim.start('most-likely');
    until(sim, 'vote');
    vote(sim, a, b, 0); vote(sim, b, a, 0); vote(sim, c, b, 0); vote(sim, d, a, 0); // Ava 2, Ben 2
    const v = view(sim);
    expect(v.phase).toBe('runoff');
    expect(v.duration).toBe(sim.state.speed * ML_TIME.runoff);
    expect(v.among.map((p: any) => p.name).sort()).toEqual(['Ava', 'Ben']);
    // Only the tied players can be picked in the runoff.
    const before = sim.state.game;
    vote(sim, a, c); expect(sim.state.game).toEqual(before);
    vote(sim, a, b); vote(sim, b, b); vote(sim, c, a); vote(sim, d, b); // Ben wins 3–1
    expect(view(sim).phase).toBe('reveal');
    expect(view(sim).top.map((p: any) => p.name)).toEqual(['Ben']);
    expect(view(sim).runoff).toBe(true);
    // Cal voted Ben first but Ava in the runoff: no majority points (only his exact 0-vote prediction).
    expect(score(sim, c)).toBe(ML_POINTS.predictExact);
    expect(score(sim, b)).toBe(ML_POINTS.match + 2 * ML_POINTS.perVote);
  });

  it('the family\'s own prompts play; a player\'s prompt becomes the Who wrote this? bonus round', () => {
    const { sim, bots: [a, b, c] } = setup();
    const r = sim.send({ t: 'lobby', now: sim.now, pid: b.pid, msg: { t: 'custom', kind: 'prompt', text: 'Most likely to bring a ukulele to dinner' } });
    expect((r.reply as any).ok).toBe(true);
    // Who wrote it stays in the room: the TV's saved memory never gets it.
    const mem = sim.hostEvents.filter(e => e.evt === 'memory').pop()!;
    expect(mem.data.custom[0]).not.toHaveProperty('pid');
    expect(sim.state.custom[0].pid).toBe(b.pid);

    sim.start('most-likely');
    const seen: string[] = [];
    for (let i = 0; i < 400 && view(sim).phase !== 'wrote'; i++) {
      if (view(sim).phase === 'vote') seen.push(view(sim).prompt);
      sim.now = Math.max(sim.now, nextAlarm(sim.state)); sim.send({ t: 'tick', now: sim.now });
    }
    expect(view(sim).phase).toBe('wrote');
    expect(view(sim).prompt).toBe('Most likely to bring a ukulele to dinner');
    expect(seen).not.toContain('Most likely to bring a ukulele to dinner'); // held back for the bonus
    expect((b.view as any).view.author).toBe(true);
    // The writer can't vote; the others can't pick themselves.
    const st = sim.state.game;
    sim.send({ t: 'act', now: sim.now, pid: b.pid, msg: { t: 'wrote', pid: a.pid } }); expect(sim.state.game).toEqual(st);
    sim.send({ t: 'act', now: sim.now, pid: a.pid, msg: { t: 'wrote', pid: a.pid } }); expect(sim.state.game).toEqual(st);
    const s0 = score(sim, a);
    sim.send({ t: 'act', now: sim.now, pid: a.pid, msg: { t: 'wrote', pid: b.pid } });
    sim.send({ t: 'act', now: sim.now, pid: c.pid, msg: { t: 'wrote', pid: a.pid } });
    expect(view(sim).phase).toBe('wroteReveal');
    expect(view(sim).author.name).toBe('Ben');
    expect(score(sim, a)).toBe(s0 + ML_POINTS.wrote);
  });

  it('no bonus round without a player\'s own prompt; the end screen is a yearbook of titles', () => {
    const { sim, bots } = setup();
    sim.start('most-likely');
    expect(sim.playUntilFinal()).toBe(true);
    expect([...sim.seen].some(k => k.startsWith('mostlikely:wrote'))).toBe(false);
    const f = sim.state.final!;
    expect(f.yearbook).toHaveLength(3);
    const titles = f.yearbook!.flatMap(y => y.titles);
    expect(titles.length).toBeGreaterThanOrEqual(10); // every round crowns at least one player (bots always vote)
    for (const t of titles) expect(t).not.toMatch(/…$/);
    // Each phone gets its own titles.
    const mine = (bots[0].view as any).view;
    expect(mine.type).toBe('final');
    expect(mine.titles).toEqual(f.yearbook!.find(y => y.player.id === bots[0].pid)!.titles);
  });
});
