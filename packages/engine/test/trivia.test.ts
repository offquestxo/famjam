// Family/Bible Trivia rules (HANDOFF.md, owner's Phase 4 decisions), on a test room so
// every number can be checked exactly.
import { describe, it, expect } from 'vitest';
import type { MemoryVerse, QuizItem, Served } from '@famjam/content';
import type { Api, Player } from '../src/types.ts';
import { makeTrivia, type TriviaCfg } from '../src/games/trivia.ts';
import { nextRandom } from '../src/util.ts';

const item = (id: string, cat: string, extra: Partial<QuizItem> = {}): Served<QuizItem> =>
  ({ id, pack: 'p', ageTier: 'all', payload: { q: `Q ${id}?`, a: 'Right', w: ['Wrong 1', 'Wrong 2', 'Wrong 3'], cat, ...extra } });
const pool = (t: string) => Array.from({ length: 24 }, (_, i) => item(`${t}${i}`, i % 2 ? 'b' : 'a'));
const CATS = [{ id: 'a', label: 'Cat A', emoji: 'A' }, { id: 'b', label: 'Cat B', emoji: 'B' }];

function room(n: number, opts: Partial<TriviaCfg> = {}, ages: Player['age'][] = []) {
  const players: Player[] = Array.from({ length: n }, (_, i) => ({
    id: 'p' + i, name: 'P' + i, avatar: i, emoji: '🙂', color: '#000', age: ages[i] || 'adult', score: 0, connected: true,
    conn: 'c' + i, team: null, lobbyQ: null, answers: [],
  }));
  let now = 0, seed = 7, ended = false;
  const timers: { at: number; key: string }[] = [];
  const stats: Record<string, Record<string, number>> = {};
  const api: Api = {
    get now() { return now; }, speed: 1, T: ms => ms,
    rng: () => { const [x, s] = nextRandom(seed); seed = s; return x; },
    players: () => players, connectedPlayers: () => players.filter(p => p.connected), player: id => players.find(p => p.id === id),
    leaderboard: () => [...players].sort((a, b) => b.score - a.score).map(p => ({ id: p.id, name: p.name, avatar: p.avatar, emoji: p.emoji, color: p.color, age: p.age, score: p.score, connected: p.connected, team: p.team })),
    timer: (ms, key) => { timers.push({ at: now + ms, key }); }, clearTimers: () => { timers.length = 0; },
    toHost() {}, toPlayer() {}, end: () => { ended = true; }, blob: () => undefined, setBlob() {},
    settings: { teams: 'off', units: 'metric', translation: 'WEB', divineName: 'Jehovah', doodleTime: 0, kartMode: 'race', kartTrack: 'random', packsOff: {} },
    draw: (items, k) => items.slice(0, k).map(x => x.payload), custom: () => [],
    stat: (pid, key, v, mode = 'add') => { const st = stats[pid] || (stats[pid] = {}); st[key] = mode === 'add' ? (st[key] || 0) + v : st[key] === undefined ? v : Math[mode](st[key], v); },
  };
  const cfg: TriviaCfg = { name: 'T', emoji: 'T', blurb: '', cats: CATS, content: { easy: pool('e'), medium: pool('m'), hard: pool('h') }, ...opts };
  const eng = makeTrivia(cfg);
  const s = eng.init(api);
  const h = eng.bind(s, api);
  h.start();
  const r = {
    players, stats, s, h,
    get ended() { return ended; },
    host: () => h.hostView(),
    view: (i: number) => h.playerView('p' + i),
    act: (i: number, msg: any) => h.onAction('p' + i, msg),
    /** Jump to the next timer. */
    tick() { timers.sort((a, b) => a.at - b.at); const t = timers.shift(); if (!t) return false; now = t.at; h.onTimer(t.key); return true; },
    /** Move the clock forward without firing timers (slower answers score less). */
    wait(ms: number) { now += ms; },
    /** Tick until the phase (and question) is reached. */
    to(phase: string, q?: number) { for (let i = 0; i < 200; i++) { const v = h.hostView(); if (v.phase === phase && (q === undefined || v.qn === q)) return v; if (!r.tick()) break; } throw new Error(`never reached ${phase} ${q}`); },
    right: (i: number) => r.view(i).options.indexOf(r.view(i).kind === 'tf' ? 'True' : 'Right'),
    wrong: (i: number) => r.view(i).options.findIndex((o: string, k: number) => o !== 'Right' && !r.view(i).hidden.includes(k)),
  };
  return r;
}

describe('trivia shape', () => {
  it('3 rounds of 3 with a category vote before each, then the Confidence Round, 10 questions', () => {
    const r = room(2);
    const seen: string[] = [];
    let last = '';
    for (let i = 0; i < 400 && !r.ended; i++) {
      const v = r.host();
      const k = `${v.phase}${v.phase === 'vote' || v.phase === 'confidence' ? '' : v.qn}`;
      if (k !== last && v.phase !== 'reveal') { seen.push(k); last = k; }
      r.tick();
    }
    expect(seen).toEqual(['intro0', 'vote', 'question1', 'question2', 'question3', 'vote', 'question4', 'question5', 'question6', 'vote', 'question7', 'question8', 'question9', 'confidence', 'question10']);
    expect(r.ended).toBe(true);
  });

  it('30 s questions; the vote picks the category', () => {
    const r = room(2);
    const v = r.to('vote');
    expect(v.round).toBe(1);
    expect(v.choices.map((c: any) => c.id)).toEqual(['a', 'b']);
    r.act(0, { t: 'vote', cat: 'b' }); r.act(1, { t: 'vote', cat: 'b' });
    const q = r.host();
    expect(q.phase).toBe('question');
    expect(q.duration).toBe(30000);
    expect(q.cat.id).toBe('b');
    expect(q.cards.every((c: any) => c.q.match(/^Q [emh]\d*[13579]\?$/))).toBe(true); // odd ids are cat b
  });

  it('every age group gets its own question; true/false shows True, False', () => {
    const r = room(3, { content: { easy: [item('e1', 'a', { kind: 'tf', a: 'False', w: ['True'] }), ...pool('e')], medium: pool('m'), hard: pool('h') } }, ['kid', 'teen', 'adult']);
    r.to('vote'); r.act(0, { t: 'vote', cat: 'b' }); r.act(1, { t: 'vote', cat: 'b' }); r.act(2, { t: 'vote', cat: 'a' });
    expect(r.host().cards.map((c: any) => c.label)).toEqual(['Kids', 'Teens', 'Adults']);
    const kid = r.view(0);
    if (kid.kind === 'tf') { expect(kid.options).toEqual(['True', 'False']); }
    expect(r.view(1).q).not.toBe(r.view(2).q);
  });
});

describe('trivia scoring', () => {
  it('correct + speed + streak bonus (+100 per answer in a row, max +300)', () => {
    const r = room(2);
    const got: number[] = [];
    for (let q = 1; q <= 5; q++) {
      r.to('question', q);
      r.act(0, { t: 'answer', choice: r.right(0) }); r.act(1, { t: 'answer', choice: r.wrong(1) });
      got.push(r.view(0).gained);
    }
    expect(got).toEqual([1000, 1100, 1200, 1300, 1300]);
  });

  it('slower answers score less', () => {
    const r = room(2);
    r.to('question', 1); r.wait(15000);
    r.act(0, { t: 'answer', choice: r.right(0) }); r.act(1, { t: 'answer', choice: r.wrong(1) });
    expect(r.view(0).gained).toBe(750);
  });

  it('-100 for a wrong answer in round 3 only; no answer is not penalised; never below 0', () => {
    const r = room(3);
    r.to('question', 1); r.act(0, { t: 'answer', choice: r.wrong(0) }); r.act(1, { t: 'answer', choice: r.right(1) }); r.act(2, { t: 'answer', choice: r.right(2) });
    expect(r.view(0).gained).toBe(0);
    r.to('question', 7);
    r.players[0].score = 50; r.players[1].score = 500;
    r.act(0, { t: 'answer', choice: r.wrong(0) }); r.act(1, { t: 'answer', choice: r.wrong(1) });
    r.to('reveal', 7);
    expect([r.view(0).gained, r.view(1).gained, r.view(2).gained]).toEqual([-50, -100, 0]);
    expect(r.players[0].score).toBe(0);
  });
});

describe('power-ups', () => {
  it('each player has one of each, at most one per question, none in the finale', () => {
    const r = room(2);
    r.to('question', 1);
    expect(r.view(0).powers).toEqual(['fifty', 'double', 'swap']);
    expect(r.act(0, { t: 'power', kind: 'double' })).toBe(true);
    expect(r.act(0, { t: 'power', kind: 'fifty' })).toBe(false);
    r.act(0, { t: 'answer', choice: r.right(0) }); r.act(1, { t: 'answer', choice: r.right(1) });
    r.to('question', 2);
    expect(r.view(0).powers).toEqual(['fifty', 'swap']);
    expect(r.act(0, { t: 'power', kind: 'double' })).toBe(false);
    r.to('confidence'); r.act(0, { t: 'confidence', n: 0 }); r.act(1, { t: 'confidence', n: 0 });
    expect(r.view(0).powers).toEqual([]);
    expect(r.act(0, { t: 'power', kind: 'fifty' })).toBe(false);
  });

  it('Double points doubles the whole score for that question', () => {
    const r = room(2);
    r.to('question', 1);
    r.act(0, { t: 'power', kind: 'double' });
    r.act(0, { t: 'answer', choice: r.right(0) }); r.act(1, { t: 'answer', choice: r.right(1) });
    expect([r.view(0).gained, r.view(1).gained]).toEqual([2000, 1000]);
  });

  it('50/50 hides two wrong answers, only for that player', () => {
    const r = room(2);
    r.to('question', 1);
    r.act(0, { t: 'power', kind: 'fifty' });
    const v = r.view(0);
    expect(v.hidden).toHaveLength(2);
    expect(v.hidden).not.toContain(r.right(0));
    expect(r.view(1).hidden).toEqual([]);
    expect(r.act(0, { t: 'answer', choice: v.hidden[0] })).toBe(false);
  });

  it('Swap: your score on the question and the leader\'s trade places; nobody takes points', () => {
    const r = room(3);
    r.to('question', 1);
    r.players[1].score = 5000; // leader
    r.act(0, { t: 'answer', choice: r.wrong(0) }); r.act(1, { t: 'answer', choice: r.wrong(1) }); r.act(2, { t: 'answer', choice: r.wrong(2) });
    r.to('question', 2); // leader is chosen at question start
    expect(r.view(1).canSwap).toBe(false);
    expect(r.act(1, { t: 'power', kind: 'swap' })).toBe(false); // the leader can't swap
    expect(r.view(0).canSwap).toBe(true);
    expect(r.act(0, { t: 'power', kind: 'swap' })).toBe(true);
    r.act(0, { t: 'answer', choice: r.wrong(0) }); r.act(1, { t: 'answer', choice: r.right(1) }); r.act(2, { t: 'answer', choice: r.right(2) });
    expect(r.view(0).gained).toBe(1000); // got the leader's 1000
    expect(r.view(1).gained).toBe(0);    // the leader got the swapper's 0
    expect(r.view(0).swap).toEqual({ name: 'P1', before: 0 });
    expect(r.view(1).swap).toEqual({ name: 'P0', before: 1000 });
    expect(r.view(2).gained).toBe(1000);
    expect(r.host().results.find((x: any) => x.id === 'p0').swapWith.name).toBe('P1');
  });

  it('Swap is off when you are tied for the lead, and can backfire when you beat the leader', () => {
    const r = room(3);
    r.to('question', 1);
    r.players[0].score = 3000; r.players[1].score = 3000; r.players[2].score = 100;
    r.act(0, { t: 'answer', choice: r.wrong(0) }); r.act(1, { t: 'answer', choice: r.wrong(1) }); r.act(2, { t: 'answer', choice: r.wrong(2) });
    r.to('question', 2);
    expect(r.view(0).canSwap).toBe(false);
    expect(r.view(1).canSwap).toBe(false);
    r.act(2, { t: 'power', kind: 'swap' });
    const leader = r.s.leader!, li = Number(leader.slice(1));
    r.act(2, { t: 'answer', choice: r.right(2) }); r.act(li, { t: 'answer', choice: r.wrong(li) }); r.act(1 - li, { t: 'answer', choice: r.wrong(1 - li) });
    expect(r.view(2).gained).toBe(0);
    expect(r.view(li).gained).toBe(1000);
  });
});

describe('Confidence Round', () => {
  it('put up to your score (500 if lower) on it; right adds it, wrong takes it away', () => {
    const r = room(3);
    r.to('confidence');
    r.players[0].score = 2000; r.players[1].score = 100; r.players[2].score = 3000;
    expect(r.view(0).max).toBe(2000);
    expect(r.view(1).max).toBe(500);
    r.act(0, { t: 'confidence', n: 99999 }); r.act(1, { t: 'confidence', n: 400 }); r.act(2, { t: 'confidence', n: 1000 });
    const v = r.host();
    expect(v.phase).toBe('question');
    expect(v.final).toBe(true);
    r.act(0, { t: 'answer', choice: r.right(0) }); r.act(1, { t: 'answer', choice: r.right(1) }); r.act(2, { t: 'answer', choice: r.wrong(2) });
    expect(r.players.map(p => p.score)).toEqual([4000, 500, 2000]);
  });
});

describe('Know Your Family', () => {
  const lobby = (r: ReturnType<typeof room>) => r.players.forEach((p, i) => { p.answers = [{ id: 'l1', q: 'Your worst food?', a: `food${i}` }, { id: 'l2', q: 'Dream pet?', a: `pet${i}` }]; });

  it('offered as a category with 3+ players and lobby answers; the author sits out', () => {
    const r = room(3, { family: true });
    lobby(r);
    const v = r.to('vote');
    expect(v.choices.map((c: any) => c.id)).toEqual(['a', 'b', 'kyf']);
    for (let i = 0; i < 3; i++) r.act(i, { t: 'vote', cat: 'kyf' });
    const h = r.host();
    expect(h.cards).toHaveLength(1);
    expect(h.cards[0].q).toMatch(/^Who answered “(Your worst food\?|Dream pet\?)” with “(food|pet)\d”\?$/);
    const author = h.author.id as string;
    const ai = +author.slice(1);
    expect(r.view(ai).sitOut).toBe(true);
    expect(r.act(ai, { t: 'answer', choice: 0 })).toBe(false);
    expect(h.options).toBeUndefined();
    expect(h.cards[0].options).toContain(`P${ai}`);
    expect(h.cards[0].options[r.s.cards.all.answer]).toBe(`P${ai}`);
    // Everyone else answering ends the question.
    for (let i = 0; i < 3; i++) if (i !== ai) r.act(i, { t: 'answer', choice: r.s.cards.all.answer });
    expect(r.host().phase).toBe('reveal');
  });

  it('not offered without enough players or answers, or in Bible Trivia', () => {
    const two = room(2, { family: true }); lobby(two);
    expect(two.to('vote').choices.map((c: any) => c.id)).not.toContain('kyf');
    const bible = room(3); lobby(bible);
    expect(bible.to('vote').choices.map((c: any) => c.id)).not.toContain('kyf');
  });
});

describe('Bible Trivia extras', () => {
  const mv: Served<MemoryVerse> = { id: 'mv1', pack: 'p', ageTier: 'all', payload: { ref: 'John 3:16', text: { KJV: 'For God so loved…', WEB: 'For God so loved the world…' }, bonus: { q: 'Which verse?', a: 'Right', w: ['Wrong 1', 'Wrong 2', 'Wrong 3'] } } };

  it('memory verse at the start (host translation), bonus question after the finale', () => {
    const r = room(2, { memory: [mv] });
    expect(r.host().memory).toEqual({ ref: 'John 3:16', text: 'For God so loved the world…', translation: 'WEB' });
    r.to('question', 11);
    expect(r.host().bonus).toBe(true);
    expect(r.host().cards[0].q).toBe('Which verse?');
    r.act(0, { t: 'answer', choice: r.right(0) }); r.act(1, { t: 'answer', choice: r.right(1) });
    r.to('reveal', 11); r.tick();
    expect(r.ended).toBe(true);
  });

  it('reveal shows the verse quote in the host translation', () => {
    const quote = { KJV: 'In the beginning God created', WEB: 'In the beginning, God created' };
    const p = () => Array.from({ length: 12 }, (_, i) => item(`x${i}`, 'a', { quote, ref: 'Genesis 1:1' }));
    const r = room(2, { content: { easy: p(), medium: p(), hard: p() } });
    r.to('reveal', 1);
    expect(r.host().cards[0].quote).toBe('In the beginning, God created');
    expect(r.view(0).ref).toBe('Genesis 1:1');
  });
});

describe('art and sound slots', () => {
  it('picture and sound questions name their slots; kids picture answers map to slot numbers', () => {
    const c = [item('pq', 'a', { kind: 'pic', picAnswers: true }), item('sq', 'a', { kind: 'snd' })];
    const r = room(1, { content: { easy: c, medium: c, hard: c } });
    r.to('question', 1);
    const v = r.view(0);
    expect(v.img).toBe('pic.question.pq');
    expect(v.voice).toBe('pq');
    // Option showing 'Right' uses slot 1.
    expect(v.pics[v.options.indexOf('Right')]).toBe('pic.answer.pq.1');
    r.act(0, { t: 'answer', choice: 0 });
    r.to('question', 2);
    expect(r.view(0).snd).toBe('snd.question.sq');
  });
});
