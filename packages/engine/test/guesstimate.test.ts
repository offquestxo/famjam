// Guesstimate (owner spec, Phase 7b): 8 rounds of 25 s, percent-off scoring, a range round, a don't-go-over
// round, exact +500, a final Confidence Round, a halfway range hint, units and a question about the room.
import { describe, it, expect } from 'vitest';
import { nextAlarm } from '../src/index.ts';
import { GS_HELP, GS_LAYOUT, GS_POINTS, GS_TIME, hintRange, pctScore, rangeScore, toMetric, yearHint } from '../src/games/guesstimate.ts';
import { Sim, type Bot } from './sim.ts';

function setup(ages: ('kid' | 'teen' | 'adult')[] = ['adult', 'adult', 'kid']) {
  const sim = new Sim(11);
  const bots = ages.map((age, i) => sim.join(['Ava', 'Ben', 'Cal', 'Dee'][i], age));
  return { sim, bots };
}
const view = (sim: Sim) => sim.hostView() as any;
const pv = (b: Bot) => (b.view as any).view;
/** Jump alarm by alarm to `round` in `phase`. */
function until(sim: Sim, round: number, phase: string, max = 80) {
  for (let i = 0; i < max && !(view(sim).round === round && view(sim).phase === phase) && sim.state.state === 'game'; i++) {
    sim.now = Math.max(sim.now, nextAlarm(sim.state));
    sim.send({ t: 'tick', now: sim.now });
  }
  expect([view(sim).round, view(sim).phase]).toEqual([round, phase]);
}
const act = (sim: Sim, b: Bot, msg: any) => sim.send({ t: 'act', now: sim.now, pid: b.pid, msg });
const score = (sim: Sim, b: Bot) => sim.state.players.find(p => p.id === b.pid)!.score;
const answer = (sim: Sim) => (sim.state.game as any).qs[view(sim).round - 1].a as number;

describe('Guesstimate scoring', () => {
  it('percent off: 1000 × (1 − percent off), never below 0', () => {
    expect(pctScore(100, 100)).toBe(1000);
    expect(pctScore(90, 100)).toBe(900);
    expect(pctScore(150, 100)).toBe(500);
    expect(pctScore(300, 100)).toBe(0);
  });
  it('range round: 1000 × answer ÷ (answer + width), at least 100; outside scores 0', () => {
    expect(rangeScore(80, 100, 88)).toBe(815);
    expect(rangeScore(50, 150, 88)).toBe(468);
    expect(rangeScore(0, 1000, 88)).toBe(100);
    expect(rangeScore(90, 100, 88)).toBe(0);
    expect(rangeScore(88, 88, 88)).toBe(1000);
  });
  it('halfway hint: a round-number range from half to double the answer', () => {
    expect(hintRange(88)).toEqual({ lo: 40, hi: 200 });
    expect(hintRange(1083)).toEqual({ lo: 500, hi: 3000 });
  });
  it('year questions: a 100-year window on a decade that holds the answer, not always centred', () => {
    const spots = new Set<number>();
    for (const r of [0, 0.25, 0.5, 0.75, 0.999]) {
      const h = yearHint(1492, r);
      expect(h.hi - h.lo).toBe(100);
      expect(h.lo % 10).toBe(0);
      expect(1492).toBeGreaterThanOrEqual(h.lo + 10); expect(1492).toBeLessThanOrEqual(h.hi);
      spots.add(1492 - h.lo);
    }
    expect(spots.size).toBeGreaterThan(3);
  });
  it('metric: the question and answer convert; unknown units stay', () => {
    expect(toMetric({ q: 'How tall is the Eiffel Tower, in feet?', a: 1083, u: 'feet' })).toEqual({ q: 'How tall is the Eiffel Tower, in meters?', a: 330, u: 'meters' });
    expect(toMetric({ q: 'At what temperature (°F) does water boil at sea level?', a: 212, u: '°F' })).toMatchObject({ a: 100, u: '°C' });
    expect(toMetric({ q: 'How many minutes are in one week?', a: 10080, u: 'minutes' })).toBeNull();
  });
});

describe('Guesstimate', () => {
  it('8 rounds of 25 s in the approved layout, with the range hint at halfway', () => {
    const { sim } = setup();
    sim.start('guesstimate');
    until(sim, 1, 'guess');
    const v = view(sim);
    expect(v.rounds).toBe(8);
    expect(v.duration).toBe(sim.state.speed * GS_TIME.guess);
    expect(v.hint).toBeNull();
    sim.now += v.duration / 2; sim.send({ t: 'tick', now: sim.now });
    expect(view(sim).hint).toEqual((sim.state.game as any).qs[0].hint);
    expect((sim.state.game as any).qs.map((q: any) => q.kind)).toEqual(GS_LAYOUT);
    expect(GS_LAYOUT).toEqual(['normal', 'normal', 'normal', 'range', 'normal', 'normal', 'over', 'confidence']);
  });

  it('kids get a slider scaled to the answer with a random top (1.5–3×); Teens and Adults a wider slider and the keypad', () => {
    const { sim, bots: [a, , kid] } = setup();
    sim.start('guesstimate');
    until(sim, 1, 'guess');
    const ans = answer(sim);
    const top = pv(kid).slider.max / ans;
    expect(top).toBeGreaterThanOrEqual(GS_HELP.kidTop[0] - 0.01); expect(top).toBeLessThanOrEqual(GS_HELP.kidTop[1] + 0.01);
    expect(pv(kid).keypad).toBe(false);
    // The top changes from round to round, so the slider's middle is not the answer.
    const tops = new Set((sim.state.game as any).qs.map((q: any) => q.kidTop.toFixed(3)));
    expect(tops.size).toBeGreaterThan(4);
    expect(pv(a).slider.max).toBe(Math.max(10, ans * 10)); expect(pv(a).keypad).toBe(true);
  });

  it('a normal round scores percent off; exact adds +500', () => {
    const { sim, bots: [a, b, c] } = setup();
    sim.start('guesstimate');
    until(sim, 1, 'guess');
    const ans = answer(sim);
    act(sim, a, { t: 'guess', n: String(ans) });
    act(sim, b, { t: 'guess', n: String(Math.round(ans * 1.5)) });
    act(sim, c, { t: 'guess', n: String(ans * 10) });
    expect(view(sim).phase).toBe('reveal');
    expect(score(sim, a)).toBe(GS_POINTS.max + GS_POINTS.exact);
    expect(score(sim, b)).toBe(pctScore(Math.round(ans * 1.5), ans));
    expect(score(sim, c)).toBe(0);
    expect(view(sim).exact).toBe(true);
    expect(view(sim).wild).toBe(true); // 10× the answer: Ette reacts
  });

  it('range round: a narrower correct range scores more, a miss scores 0', () => {
    const { sim, bots: [a, b, c] } = setup();
    sim.start('guesstimate');
    until(sim, 4, 'guess');
    expect(view(sim).kind).toBe('range');
    const ans = answer(sim);
    act(sim, a, { t: 'guess', n: String(ans - 1), hi: String(ans + 1) });
    act(sim, b, { t: 'guess', n: String(ans * 2), hi: '0' }); // given backwards: low and high swap
    act(sim, c, { t: 'guess', n: String(ans + 1), hi: String(ans + 50) });
    expect(score(sim, a) - 0).toBeGreaterThan(0);
    const r = (sim.state.game as any).results;
    expect(r[a.pid].pts).toBe(rangeScore(ans - 1, ans + 1, ans));
    expect(r[b.pid].pts).toBe(rangeScore(0, ans * 2, ans));
    expect(r[a.pid].pts).toBeGreaterThan(r[b.pid].pts);
    expect(r[c.pid].pts).toBe(0);
  });

  it("don't go over: over scores 0, the closest not over gets 1000, other guesses under score as normal", () => {
    const { sim, bots: [a, b, c] } = setup();
    sim.start('guesstimate');
    until(sim, 7, 'guess');
    expect(view(sim).kind).toBe('over');
    const ans = answer(sim);
    const r0 = (sim.state.game as any).results;
    act(sim, a, { t: 'guess', n: String(ans + 1) });
    act(sim, b, { t: 'guess', n: String(Math.floor(ans * 0.9)) });
    act(sim, c, { t: 'guess', n: String(Math.floor(ans * 0.5)) });
    const r = (sim.state.game as any).results;
    expect(r0).toEqual({});
    expect(r[a.pid].pts).toBe(0);
    expect(r[b.pid].pts).toBe(GS_POINTS.max);
    expect(r[c.pid].pts).toBe(pctScore(Math.floor(ans * 0.5), ans));
  });

  it('Confidence Round: stake up to your score (at least 500); within 10% wins it, otherwise you lose it', () => {
    const { sim, bots: [a, b, c] } = setup();
    sim.start('guesstimate');
    until(sim, 8, 'stake');
    expect(view(sim).final).toBe(true);
    expect(view(sim).duration).toBe(sim.state.speed * GS_TIME.stake);
    const before = [score(sim, a), score(sim, b), score(sim, c)];
    expect(pv(a).max).toBe(Math.max(before[0], GS_POINTS.stakeFloor));
    act(sim, a, { t: 'stake', n: 400 }); act(sim, b, { t: 'stake', n: 999999 }); act(sim, c, { t: 'stake', n: 0 });
    expect(view(sim).phase).toBe('guess');
    const ans = answer(sim);
    const bStake = Math.max(before[1], GS_POINTS.stakeFloor);
    act(sim, a, { t: 'guess', n: String(Math.round(ans * 1.08)) }); // within 10%
    act(sim, b, { t: 'guess', n: String(Math.round(ans * 1.5)) }); // 50% off
    act(sim, c, { t: 'guess', n: String(ans) });
    expect(score(sim, a)).toBe(before[0] + pctScore(Math.round(ans * 1.08), ans) + 400);
    expect(score(sim, b)).toBe(before[1] + pctScore(Math.round(ans * 1.5), ans) - bStake);
    expect(score(sim, c)).toBe(before[2] + GS_POINTS.max + GS_POINTS.exact);
    expect(sim.playUntilFinal()).toBe(true);
  });

  it('the lobby asks a number question first; round 5 becomes a question about the room (only the total shows)', () => {
    const { sim, bots } = setup();
    // The first lobby question is a number question, and it only takes numbers.
    const q0 = (pv(bots[0]) as any).question;
    expect(q0.num).toBeGreaterThan(0);
    const bad = sim.send({ t: 'lobby', now: sim.now, pid: bots[0].pid, msg: { t: 'answer', text: 'lots' } });
    expect((bad.reply as any).error).toMatch(/number/);
    // Everyone answers "How old are you?".
    const ages = [41, 38, 9];
    sim.state.players.forEach((p, i) => p.answers.push({ id: 'lobby/numbers/all/0', q: 'How old are you?', a: String(ages[i]), n: ages[i] }));
    sim.start('guesstimate');
    until(sim, 5, 'guess');
    const v = view(sim);
    expect(v.q).toMatch(/ages of everyone/);
    expect(answer(sim)).toBe(88);
    expect(v.room).toBe(3);
    until(sim, 5, 'reveal');
    const tv = JSON.stringify(view(sim));
    for (const n of ages) expect(tv).not.toContain(`"a":"${n}"`);
    expect(view(sim).answer).toBe(88);
  });

  it('no room question when too few players answered', () => {
    const { sim } = setup();
    sim.state.players[0].answers.push({ id: 'lobby/numbers/all/0', q: 'How old are you?', a: '41', n: 41 });
    sim.start('guesstimate');
    until(sim, 5, 'guess');
    expect(view(sim).room).toBeNull();
  });

  it('metric units: questions in feet ask for meters', () => {
    const { sim } = setup();
    sim.state.settings.units = 'metric';
    sim.start('guesstimate');
    const qs = (sim.state.game as any).qs as any[];
    for (const q of qs) expect(q.u).not.toMatch(/^(feet|miles|°F)$/);
  });
});
