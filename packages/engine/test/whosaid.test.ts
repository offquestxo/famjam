// Who Said It? (owner-approved plan, Phase 7d).
import { describe, it, expect } from 'vitest';
import { LIBRARY, SPEAKERS, TRANSLATIONS } from '@famjam/content';
import { nextAlarm } from '../src/index.ts';
import { CLUES, WS_LAYOUT, WS_POINTS, WS_TIME } from '../src/games/whosaid.ts';
import { Sim, type Bot } from './sim.ts';

function setup() {
  const sim = new Sim(7);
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
const tick = (sim: Sim, ms: number) => { sim.now += ms; sim.send({ t: 'tick', now: sim.now }); };
const skip = (sim: Sim) => sim.send({ t: 'control', now: sim.now, by: { role: 'host' }, msg: { t: 'next' } } as any);
const act = (sim: Sim, b: Bot, msg: any) => sim.send({ t: 'act', now: sim.now, pid: b.pid, msg });
const score = (sim: Sim, b: Bot) => sim.state.players.find(p => p.id === b.pid)!.score;
const cardOf = (sim: Sim, tier: string) => g(sim).cards[tier];
const answer = (sim: Sim, b: Bot, tier: string, right = true) => {
  const c = cardOf(sim, tier);
  return act(sim, b, { t: 'answer', choice: right ? c.answer : (c.answer + 1) % c.options.length });
};

describe('Who Said It? content', () => {
  const all = [...LIBRARY.whoSaid];
  it('DRAFT sample quotes for every age group, in all four versions; Family Edition is WEB with the name restored', () => {
    expect(all.length).toBeGreaterThanOrEqual(45);
    for (const t of ['easy', 'medium', 'hard']) expect(all.filter(x => x.ageTier === t).length).toBeGreaterThanOrEqual(15);
    for (const x of all) {
      expect(x.status).toBe('draft');
      for (const v of TRANSLATIONS) expect(x.payload.quote[v]).toBeTruthy();
      for (const v of ['ASV', 'WEB', 'KJV'] as const) expect(x.payload.quote[v]).not.toContain('{DIVINE_NAME}');
      expect(x.payload.quote.FE).toBe(x.payload.quote.WEB!.replace(/\bYahweh\b/g, '{DIVINE_NAME}'));
    }
  });
  it('every speaker is known (portrait slot), 3 different wrong speakers, and a listener comes with 3 wrong listeners', () => {
    for (const { payload: q } of all) {
      expect(SPEAKERS[q.speaker]).toBeTruthy();
      expect(new Set([q.speaker, ...q.wrong]).size).toBe(4);
      for (const w of q.wrong) expect(SPEAKERS[w]).toBeTruthy();
      if (q.to) expect(new Set([q.to, ...q.toWrong!]).size).toBe(4);
      expect(q.context).toBeTruthy();
    }
  });
  it('at least 4 speakers have 4 quotes or more (clue round, odd one out)', () => {
    const n: Record<string, number> = {};
    for (const x of all) n[x.payload.speaker] = (n[x.payload.speaker] || 0) + 1;
    expect(Object.values(n).filter(c => c >= CLUES).length).toBeGreaterThanOrEqual(4);
  });
  it("God's card shows the divine-name setting", () => {
    expect(SPEAKERS.god).toBe('{DIVINE_NAME}');
  });
});

describe('Who Said It?', () => {
  it('10 quotes in the approved layout, 20 s each, the clue round 4 × 6 s', () => {
    const { sim } = setup();
    sim.start('who-said-it');
    expect(WS_LAYOUT.join(' ')).toBe('who who quote who tf odd whom clue who who');
    until(sim, 1, 'question');
    expect(view(sim).rounds).toBe(10);
    expect(view(sim).duration).toBe(sim.state.speed * WS_TIME.question);
    until(sim, 8, 'question');
    expect(view(sim).duration).toBe(sim.state.speed * WS_TIME.clueStep * CLUES);
  });

  it('each age group gets its own quote with 4 speakers to pick from', () => {
    const { sim } = setup();
    sim.start('who-said-it');
    until(sim, 1, 'question');
    const ids = ['easy', 'medium', 'hard'].map(t => cardOf(sim, t).id);
    expect(new Set(ids).size).toBe(3);
    expect(ids[0]).toContain('/easy/'); expect(ids[2]).toContain('/hard/');
    for (const t of ['easy', 'medium', 'hard']) {
      const c = cardOf(sim, t);
      expect(c.options).toHaveLength(4);
      expect(c.options[c.answer].sid).toBe(c.speaker);
    }
  });

  it('right: 500 + up to 500 for speed, streak +100 per answer in a row; wrong loses nothing', () => {
    const { sim, kid, teen, adult } = setup();
    sim.start('who-said-it');
    until(sim, 1, 'question');
    answer(sim, kid, 'easy'); answer(sim, teen, 'medium', false); answer(sim, adult, 'hard');
    for (const b of [kid, adult]) if (pv(b).whom) act(sim, b, { t: 'whom', choice: (cardOf(sim, b === kid ? 'easy' : 'hard').whomAnswer + 1) % 4 }); // wrong listener: no bonus
    expect(view(sim).phase).toBe('reveal');
    expect(score(sim, kid)).toBe(WS_POINTS.correct + WS_POINTS.speed);
    expect(score(sim, teen)).toBe(0);
    until(sim, 2, 'question');
    answer(sim, kid, 'easy'); answer(sim, teen, 'medium'); answer(sim, adult, 'hard');
    for (const b of [kid, adult, teen]) if (pv(b).whom) act(sim, b, { t: 'whom', choice: (cardOf(sim, b === kid ? 'easy' : b === teen ? 'medium' : 'hard').whomAnswer + 1) % 4 });
    expect(view(sim).phase).toBe('reveal');
    expect(score(sim, kid)).toBe(2 * (WS_POINTS.correct + WS_POINTS.speed) + WS_POINTS.streakStep);
    expect(score(sim, teen)).toBe(WS_POINTS.correct + WS_POINTS.speed); // streak starts over after a miss
  });

  it('"to whom" bonus +250 after a right answer, only before halfway', () => {
    const { sim, kid, teen, adult } = setup();
    sim.start('who-said-it');
    // Find a who-said-it round where the Kids quote has a listener.
    let r = 1;
    for (; r <= 9; r++) { until(sim, r, 'question'); if (WS_LAYOUT[r - 1] === 'who' && cardOf(sim, 'easy').whom) break; skip(sim); }
    const c = cardOf(sim, 'easy');
    answer(sim, kid, 'easy');
    expect(pv(kid).whom).toHaveLength(4);
    const before = score(sim, kid);
    act(sim, kid, { t: 'whom', choice: c.whomAnswer });
    answer(sim, teen, 'medium', false);
    tick(sim, view(sim).duration / 2 + 1); // halfway: the bonus closes
    answer(sim, adult, 'hard');
    expect(pv(adult).whom).toBeNull();
    expect(view(sim).phase).toBe('reveal');
    expect(score(sim, kid) - before).toBe(WS_POINTS.correct + WS_POINTS.speed + WS_POINTS.whom); // earlier rounds were skipped: no streak
    expect(g(sim).results[kid.pid].whomOk).toBe(true);
  });

  it('speaker → quote, true or false (2 options), odd one out and said to whom', () => {
    const { sim } = setup();
    sim.start('who-said-it');
    until(sim, 3, 'question');
    for (const t of ['easy', 'medium', 'hard']) {
      const c = cardOf(sim, t);
      expect(c.mode).toBe('quote');
      expect(c.options).toHaveLength(4);
      expect(c.notes[c.answer].who).toBe(c.prompt);
      expect(c.notes.filter((n: any) => n.who === c.prompt)).toHaveLength(1);
    }
    until(sim, 5, 'question');
    for (const t of ['easy', 'medium', 'hard']) {
      const c = cardOf(sim, t);
      expect(c.options.map((o: any) => o.text)).toEqual(['True', 'False']);
      expect(c.answer).toBe(c.claim.sid === c.speaker ? 0 : 1);
    }
    until(sim, 6, 'question');
    for (const t of ['easy', 'medium', 'hard']) {
      const c = cardOf(sim, t);
      expect(c.mode).toBe('odd');
      expect(c.notes.filter((n: any) => n.who === c.prompt)).toHaveLength(3);
      expect(c.notes[c.answer].who).not.toBe(c.prompt);
    }
    until(sim, 7, 'question');
    for (const t of ['easy', 'medium', 'hard']) {
      const c = cardOf(sim, t);
      expect(c.mode).toBe('whom');
      expect(c.options).toHaveLength(4);
    }
  });

  it('50/50 is not offered on true or false', () => {
    const { sim, kid } = setup();
    sim.start('who-said-it');
    until(sim, 5, 'question');
    expect(pv(kid).powers).not.toContain('fifty');
    act(sim, kid, { t: 'power', kind: 'fifty' });
    expect(g(sim).armed[kid.pid]).toBeUndefined();
  });

  it('clue round: a new quote every 6 s; 1000 on the first clue, then 750, 500, 250; wrong ends your round', () => {
    const { sim, kid, teen, adult } = setup();
    sim.start('who-said-it');
    until(sim, 8, 'question');
    expect(view(sim).cards[0].clues).toHaveLength(1);
    const before = [score(sim, kid), score(sim, teen), score(sim, adult)];
    answer(sim, kid, 'easy');
    tick(sim, sim.state.speed * WS_TIME.clueStep);
    expect(pv(teen).clues).toHaveLength(2);
    answer(sim, teen, 'medium');
    answer(sim, adult, 'hard', false);
    expect(view(sim).phase).toBe('reveal');
    expect(cardOf(sim, 'easy').clues).toHaveLength(CLUES);
    expect(new Set(cardOf(sim, 'easy').notes.map((n: any) => n.who)).size).toBe(1);
    expect([score(sim, kid) - before[0], score(sim, teen) - before[1], score(sim, adult) - before[2]]).toEqual([WS_POINTS.clue[0], WS_POINTS.clue[1], 0]);
  });

  it('Confidence finale: choose up to your score (or 500 if lower); right adds it, wrong takes it away', () => {
    const { sim, kid, teen, adult } = setup();
    sim.start('who-said-it');
    until(sim, 10, 'stake');
    expect(pv(teen).max).toBe(Math.max(score(sim, teen), WS_POINTS.stakeFloor));
    act(sim, kid, { t: 'stake', n: 100 }); act(sim, teen, { t: 'stake', n: 10 ** 9 }); act(sim, adult, { t: 'stake', n: 300 });
    expect(view(sim).phase).toBe('question');
    expect(pv(kid).whom).toBeNull();
    const before = [score(sim, kid), score(sim, teen), score(sim, adult)];
    const tMax = Math.max(before[1], WS_POINTS.stakeFloor);
    answer(sim, kid, 'easy'); answer(sim, teen, 'medium', false); answer(sim, adult, 'hard');
    expect(view(sim).phase).toBe('reveal');
    expect([score(sim, kid), score(sim, teen), score(sim, adult)]).toEqual([before[0] + 100, Math.max(0, before[1] - tMax), before[2] + 300]);
  });

  it("God's name follows the setting; Kids quotes get a voice slot, narrator for God and Jesus", () => {
    const { sim } = setup();
    sim.state.settings.divineName = 'Yahweh';
    sim.start('who-said-it');
    for (let r = 1; r <= 9; r++) {
      until(sim, r, 'question');
      const s = JSON.stringify(view(sim)) + JSON.stringify(g(sim).cards);
      expect(s).not.toContain('{DIVINE_NAME}');
      const kids = view(sim).cards.find((c: any) => c.tier === 'easy');
      if (['who', 'tf', 'whom'].includes(kids.mode)) expect(kids.voice).toMatch(/^who-said-it\/sample\/easy\/\d+\/FE/);
      expect(view(sim).cards.find((c: any) => c.tier === 'hard').voice).toBeNull();
      skip(sim);
    }
  });

  it('plays to the final screen with awards', () => {
    const { sim } = setup();
    sim.start('who-said-it');
    expect(sim.playUntilFinal()).toBe(true);
  });
});
