// Finish the Verse (owner spec, Phase 7c), and the Bible version rules: Family Edition by default
// (placeholder filled by the divine-name setting), ASV, WEB and KJV exactly as published.
import { describe, it, expect } from 'vitest';
import { LIBRARY, TRANSLATION_LABEL, TRANSLATIONS, loadContent } from '@famjam/content';
import { nextAlarm } from '../src/index.ts';
import { FV_LAYOUT, FV_POINTS, FV_TIME, SPEED_VERSES, splitVerse } from '../src/games/verse.ts';
import { fillDivine } from '../src/util.ts';
import { Sim, type Bot } from './sim.ts';

function setup() {
  const sim = new Sim(5);
  const [kid, teen, adult] = [sim.join('Ava', 'kid'), sim.join('Ben', 'teen'), sim.join('Cal', 'adult')];
  return { sim, kid, teen, adult };
}
const view = (sim: Sim) => sim.hostView() as any;
const pv = (b: Bot) => (b.view as any).view;
const g = (sim: Sim) => sim.state.game as any;
function until(sim: Sim, round: number, phase: string, step = 0, max = 120) {
  const at = () => view(sim).round === round && view(sim).phase === phase && (!step || view(sim).step === step);
  for (let i = 0; i < max && !at() && sim.state.state === 'game'; i++) { sim.now = Math.max(sim.now, nextAlarm(sim.state)); sim.send({ t: 'tick', now: sim.now }); }
  expect([view(sim).round, view(sim).phase]).toEqual([round, phase]);
}
const act = (sim: Sim, b: Bot, msg: any) => sim.send({ t: 'act', now: sim.now, pid: b.pid, msg });
const score = (sim: Sim, b: Bot) => sim.state.players.find(p => p.id === b.pid)!.score;
const cardOf = (sim: Sim, tier: string) => g(sim).cards[tier];
/** Answer right (or wrong) for a bot from its own view. */
function answer(sim: Sim, b: Bot, tier: string, right = true) {
  const c = cardOf(sim, tier);
  if (c.tiles.length) {
    const want = c.tileEnd.split(/\s+/);
    const order: number[] = []; const used = new Set<number>();
    for (const w of want) { const i = c.tiles.findIndex((t: string, j: number) => t === w && !used.has(j)); used.add(i); order.push(i); }
    return act(sim, b, { t: 'tiles', order: right ? order : order.slice().reverse() });
  }
  return act(sim, b, { t: 'answer', choice: right ? c.answer : (c.answer + 1) % c.options.length });
}

describe('Finish the Verse content and Bible versions', () => {
  const all = [...LIBRARY.verses];
  it('45 DRAFT sample verses, 15 per age group, in all four versions', () => {
    expect(all).toHaveLength(45);
    for (const t of ['easy', 'medium', 'hard']) expect(all.filter(x => x.ageTier === t)).toHaveLength(15);
    for (const x of all) {
      expect(x.status).toBe('draft');
      for (const v of TRANSLATIONS) expect(x.payload.text[v]?.split(' | ')).toHaveLength(2);
    }
  });
  it('published text (ASV, WEB, KJV) never holds the placeholder; the Family Edition is WEB with the name restored', () => {
    for (const x of all) {
      for (const v of ['ASV', 'WEB', 'KJV'] as const) expect(x.payload.text[v]).not.toContain('{DIVINE_NAME}');
      expect(x.payload.text.FE).toBe(x.payload.text.WEB!.replace(/\bYahweh\b/g, '{DIVINE_NAME}'));
    }
    expect(all.some(x => x.payload.text.FE!.includes('{DIVINE_NAME}'))).toBe(true);
  });
  it('the divine-name setting fills the Family Edition only, never published text', () => {
    const item = { quote: { FE: '{DIVINE_NAME} is my shepherd', KJV: 'The LORD is my shepherd' }, text: { FE: '{DIVINE_NAME} is', WEB: 'Yahweh is' } };
    expect(fillDivine(item, 'Jehovah')).toEqual({ quote: { FE: 'Jehovah is my shepherd', KJV: 'The LORD is my shepherd' }, text: { FE: 'Jehovah is', WEB: 'Yahweh is' } });
  });
  it('Kids verses blank a word that is in every version', () => {
    for (const x of all.filter(x => x.ageTier === 'easy')) {
      expect(x.payload.blank).toBeTruthy();
      for (const v of TRANSLATIONS) expect(x.payload.text[v]).toMatch(new RegExp(`\\b${x.payload.blank![0]}\\b`, 'i'));
    }
  });
  it("the Family Edition's label never says WEB", () => {
    expect(TRANSLATION_LABEL.FE).toBe('Family Edition');
    expect(TRANSLATION_LABEL.FE).not.toMatch(/WEB/);
  });
});

describe('Finish the Verse', () => {
  it('10 rounds in the approved layout; 30 s, 45 s for tiles, a 5-verse speed round of 10 s each', () => {
    const { sim } = setup();
    sim.start('finish-verse');
    expect(FV_LAYOUT.map(r => r.kind + ':' + r.mode).join(' ')).toBe('normal:choice normal:tiles normal:start normal:tiles normal:choice speed:choice normal:tiles normal:choice review:choice confidence:choice');
    until(sim, 1, 'question');
    expect(view(sim).rounds).toBe(10);
    expect(view(sim).duration).toBe(sim.state.speed * FV_TIME.question);
    until(sim, 2, 'question');
    expect(view(sim).duration).toBe(sim.state.speed * FV_TIME.tiles);
    for (let st = 1; st <= SPEED_VERSES; st++) { until(sim, 6, 'question', st); expect(view(sim).duration).toBe(sim.state.speed * FV_TIME.speed); }
  });

  it('each age group gets its own verse; Kids get one missing word with 4 picture options; nothing gives the answer away', () => {
    const { sim, kid, teen } = setup();
    sim.start('finish-verse');
    until(sim, 1, 'question');
    expect(view(sim).cards.map((c: any) => c.label)).toEqual(['Kids', 'Teens', 'Adults']);
    const k = pv(kid);
    expect(k.mode).toBe('blank');
    expect(k.prompt).toContain('____');
    expect(k.pics).toHaveLength(4);
    expect(pv(teen).options).toHaveLength(4);
    expect(view(sim).cards[0].ref).toBeNull(); // the reference waits for the hint
    expect(JSON.stringify(view(sim))).not.toMatch(/"answer"|"full"|"book"/);
    expect(JSON.stringify(pv(teen))).not.toMatch(/"answer"|"full"|"end"/);
  });

  it('wrong options are real phrases from other verses in the same version', () => {
    const { sim } = setup();
    sim.start('finish-verse');
    until(sim, 1, 'question');
    const c = cardOf(sim, 'medium');
    const ends = loadContent({ includeDrafts: true }).bible.verses.medium.map(x => splitVerse(fillDivine(x.payload.text.FE!, 'Jehovah'))[1]);
    for (const o of c.options) expect(ends).toContain(o);
  });

  it('right: 500 + up to 500 for speed; wrong: 0; book +250 only before the hint', () => {
    const { sim, kid, teen, adult } = setup();
    sim.start('finish-verse');
    until(sim, 1, 'question');
    answer(sim, kid, 'easy', true);
    answer(sim, teen, 'medium', false);
    expect(pv(kid).books).toHaveLength(4); // book step opens after answering
    act(sim, kid, { t: 'book', choice: cardOf(sim, 'easy').bookAnswer });
    act(sim, teen, { t: 'book', choice: (cardOf(sim, 'medium').bookAnswer + 1) % 4 });
    // Adults answer after the hint: no book step.
    sim.now += view(sim).duration / 2; sim.send({ t: 'tick', now: sim.now });
    expect(view(sim).cards[2].ref).toBeTruthy();
    answer(sim, adult, 'hard', true);
    expect(pv(adult).books).toBeNull();
    expect(view(sim).phase).toBe('reveal');
    expect(score(sim, kid)).toBe(FV_POINTS.correct + FV_POINTS.speed + FV_POINTS.book); // answered at once
    expect(score(sim, teen)).toBe(0);
    expect(score(sim, adult)).toBe(FV_POINTS.correct + FV_POINTS.speed / 2);
  });

  it('tiles are all or nothing', () => {
    const { sim, kid, teen, adult } = setup();
    sim.start('finish-verse');
    until(sim, 2, 'question');
    const c = cardOf(sim, 'medium');
    expect(c.tiles.length).toBeGreaterThan(1);
    // Adults' long endings still get tiles: at most 9, the first words join the start.
    const h = cardOf(sim, 'hard');
    expect(h.tiles.length).toBeGreaterThan(1); expect(h.tiles.length).toBeLessThanOrEqual(9);
    expect(`${h.prompt} ${h.tileEnd}`).toBe(h.full);
    answer(sim, teen, 'medium', false);
    answer(sim, adult, 'hard', true);
    answer(sim, kid, 'easy', true);
    for (const b of [kid, teen, adult]) if (pv(b).books) act(sim, b, { t: 'book', choice: 0 });
    expect(g(sim).answers[teen.pid].correct).toBe(false);
    expect(g(sim).answers[teen.pid].gained).toBe(0);
    expect(g(sim).answers[adult.pid].correct).toBe(true);
  });

  it('speed round: 250 + up to 250 per verse, no book step', () => {
    const { sim, teen } = setup();
    sim.start('finish-verse');
    until(sim, 6, 'question', 1);
    const s0 = score(sim, teen);
    answer(sim, teen, 'medium', true);
    expect(pv(teen).books).toBeNull();
    expect(g(sim).answers[teen.pid].gained).toBe(FV_POINTS.speedRoundCorrect + FV_POINTS.speedRoundSpeed);
    until(sim, 6, 'reveal', 1);
    expect(score(sim, teen)).toBe(s0 + FV_POINTS.speedRoundCorrect + FV_POINTS.speedRoundSpeed);
  });

  it('the host\'s Skip moves through every speed-round verse', () => {
    const { sim } = setup();
    sim.start('finish-verse');
    until(sim, 6, 'question', 1);
    const steps: number[] = [];
    for (let i = 0; i < 12 && view(sim).round === 6; i++) { if (view(sim).phase === 'question') steps.push(view(sim).step); sim.send({ t: 'control', now: sim.now, by: { role: 'host' }, msg: { t: 'next' } }); }
    expect(steps).toEqual([1, 2, 3, 4, 5]);
  });

  it('review round asks the verse most players missed again', () => {
    const { sim, teen } = setup();
    sim.start('finish-verse');
    until(sim, 1, 'question');
    const missed = cardOf(sim, 'medium').id;
    answer(sim, teen, 'medium', false);
    until(sim, 9, 'question');
    expect(cardOf(sim, 'medium').id).toBe(missed);
  });

  it('Confidence finale: choose up to your score (or 500 if lower); right adds it, wrong takes it away', () => {
    const { sim, kid, teen, adult } = setup();
    sim.start('finish-verse');
    until(sim, 10, 'stake');
    expect(pv(teen).max).toBe(Math.max(score(sim, teen), FV_POINTS.stakeFloor));
    act(sim, kid, { t: 'stake', n: 100 }); act(sim, teen, { t: 'stake', n: 10 ** 9 }); act(sim, adult, { t: 'stake', n: 300 });
    expect(view(sim).phase).toBe('question');
    const before = [score(sim, kid), score(sim, teen), score(sim, adult)];
    const tMax = Math.max(before[1], FV_POINTS.stakeFloor);
    answer(sim, kid, 'easy', true); answer(sim, teen, 'medium', false); answer(sim, adult, 'hard', true);
    expect(view(sim).phase).toBe('reveal');
    expect([score(sim, kid), score(sim, teen), score(sim, adult)]).toEqual([before[0] + 100, before[1] - tMax, before[2] + 300]);
  });

  it('plays in the chosen version: ASV text, and Family Edition with the divine name filled', () => {
    const { sim, teen } = setup();
    sim.state.settings.translation = 'ASV';
    sim.start('finish-verse');
    until(sim, 1, 'question');
    expect(view(sim).version).toBe('ASV');
    const c = cardOf(sim, 'medium');
    const asv = loadContent({ includeDrafts: true }).bible.verses.medium.map(x => x.payload.text.ASV!);
    expect(asv.some(t => t.replace(' | ', ' ') === c.full)).toBe(true);
    void teen;

    const b = setup();
    b.sim.state.settings.divineName = 'Yahweh';
    expect(b.sim.state.settings.translation).toBe('FE'); // the default
    b.sim.start('finish-verse');
    const texts = JSON.stringify(g(b.sim).pools);
    expect(texts).not.toContain('{DIVINE_NAME}');
    expect(view(b.sim).version).toBe('Family Edition');
  });

  it('plays to the final screen with awards', () => {
    const { sim } = setup();
    sim.start('finish-verse');
    expect(sim.playUntilFinal()).toBe(true);
  });
});
