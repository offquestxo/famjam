// Sketch & Guess / Bible Sketch rules (HANDOFF.md, owner's Phase 6 decisions), on a test room so
// every number can be checked exactly.
import { describe, it, expect } from 'vitest';
import type { SketchWord, StoryChain, Served } from '@famjam/content';
import type { Age, Api, Player, Settings } from '../src/types.ts';
import { makeSketch, MULT, FIRST_BONUS, type SketchCfg } from '../src/games/sketch.ts';
import { nextRandom, editDistance, typoAllowance } from '../src/util.ts';

const word = (w: string, extra: Partial<SketchWord> = {}, i = 0): Served<SketchWord> => ({ id: `s/p/all/${w}${i}`, pack: 'p', ageTier: 'all', payload: { w, ...extra } });
const POOL = [
  word('cat', { tier: 'easy' }), word('sun', { tier: 'easy' }), word('kite', { tier: 'easy' }),
  word('rocket', { tier: 'medium' }), word('castle', { tier: 'medium' }),
  word('lighthouse', { tier: 'hard', book: 'Acts', ref: 'Acts 27:1', verse: { KJV: 'kjv text', WEB: 'web text' } }), word('volcano', { tier: 'hard' }),
];
const CHAIN: Served<StoryChain> = { id: 'c/p/all/0', pack: 'p', ageTier: 'all', payload: { title: 'Noah and the ark', alt: ['noahs ark'], scenes: ['Building the ark', 'Animals two by two', 'The rainbow'], book: 'Genesis' } };

function room(ages: Age[], opts: Partial<SketchCfg> = {}, set: Partial<Settings> = {}, teams: (number | null)[] = []) {
  let now = 0, seed = 3, ended = false;
  const players: Player[] = ages.map((age, i) => ({
    id: 'p' + i, name: 'P' + i, avatar: i, emoji: '🙂', color: '#000', age, score: 0, connected: true, conn: 'c' + i, team: teams[i] ?? null, lobbyQ: null, answers: [],
  }));
  const timers: { at: number; key: string }[] = [];
  const stats: Record<string, Record<string, number>> = {};
  const blobs: Record<string, unknown> = {};
  const toHost: { evt: string; data: any }[] = [], toPlayer: { pid: string; evt: string; data: any }[] = [];
  const api: Api = {
    get now() { return now; }, speed: 1, T: ms => ms,
    rng: () => { const [x, s] = nextRandom(seed); seed = s; return x; },
    players: () => players, connectedPlayers: () => players.filter(p => p.connected), player: id => players.find(p => p.id === id),
    leaderboard: () => [],
    timer: (ms, key) => { timers.push({ at: now + ms, key }); }, clearTimers: () => { timers.length = 0; },
    toHost: (evt, data: any) => { toHost.push({ evt, data }); }, toPlayer: (pid, evt, data: any) => { toPlayer.push({ pid, evt, data }); },
    end: () => { ended = true; }, blob: <T>(k: string) => blobs[k] as T, setBlob: (k, v) => { if (v === undefined) delete blobs[k]; else blobs[k] = v; },
    settings: { teams: 'off', units: 'metric', translation: 'WEB', divineName: 'Jehovah', doodleTime: 0, kartMode: 'race', kartTrack: 'random', packsOff: {}, ...set },
    // No-repeat like the room: each draw takes the first unseen item.
    draw: (items, k) => { const out = items.filter(x => !seen.has(x.id)).slice(0, k); out.forEach(x => seen.add(x.id)); return out.map(x => x.payload); },
    custom: () => [],
    stat: (pid, key, v, mode = 'add') => { const st = stats[pid] || (stats[pid] = {}); st[key] = mode === 'add' ? (st[key] || 0) + v : st[key] === undefined ? v : Math[mode](st[key], v); },
  };
  const seen = new Set<string>();
  const eng = makeSketch({ name: 'S', emoji: 'S', blurb: '', content: POOL, ...opts });
  const s = eng.init(api);
  const h = eng.bind(s, api);
  h.start();
  const r = {
    players, stats, s, h, blobs, toHost, toPlayer,
    get ended() { return ended; }, get now() { return now; },
    wait(ms: number) { now += ms; },
    host: () => h.hostView(),
    view: (i: number) => h.playerView('p' + i),
    act: (i: number, msg: any) => h.onAction('p' + i, msg),
    fast: (i: number, msg: any) => h.onFast!('p' + i, msg),
    idx: (pid: string) => Number(pid.slice(1)),
    drawerIdx: () => players.findIndex(p => h.playerView(p.id).role === 'drawer'),
    tick() { timers.sort((a, b) => a.at - b.at); const t = timers.shift(); if (!t) return false; now = t.at; h.onTimer(t.key); return true; },
    to(phase: string, round?: number) { for (let i = 0; i < 300; i++) { const v = h.hostView(); if (v.phase === phase && (round === undefined || v.round === round)) return v; if (!r.tick()) break; } throw new Error(`never reached ${phase} ${round}`); },
    /** Get to the draw phase of a round with the drawer picking offer i. */
    drawRound(round: number, i = 1) { r.to('pick', round); const d = r.drawerIdx(); r.act(d, { t: 'pick', i }); return d; },
    score: (i: number) => players[i].score,
  };
  return r;
}

describe('typos', () => {
  it('allows none up to 3 letters, 1 for 4-7, 2 for 8+', () => {
    expect([3, 4, 7, 8, 12].map(typoAllowance)).toEqual([0, 1, 1, 2, 2]);
    expect(editDistance('rocket', 'rockte')).toBe(2);
    expect(editDistance('lighthose', 'lighthouse')).toBe(1);
  });
});

describe('choosing a word', () => {
  it('adults and teens get easy, medium and hard; Kids get easy, easy and medium', () => {
    const r = room(['adult', 'kid', 'adult']);
    r.to('pick', 1);
    const d = r.drawerIdx();
    const tiers = r.view(d).offers.map((o: any) => o.tier);
    expect(tiers).toEqual(r.players[d].age === 'kid' ? ['easy', 'easy', 'medium'] : ['easy', 'medium', 'hard']);
    expect(r.view(d).offers.map((o: any) => o.mult)).toEqual(tiers.map((t: 'easy' | 'medium' | 'hard') => MULT[t]));
    // Nobody else sees the offers, and the TV doesn't either.
    for (const i of [0, 1, 2].filter(i => i !== d)) expect(r.view(i).offers).toBeUndefined();
    expect(r.host().offers).toBeUndefined();
  });

  it('runs out of time: the medium word is picked for them', () => {
    const r = room(['adult', 'adult']);
    r.to('pick', 1); const d = r.drawerIdx(); const medium = r.view(d).offers[1].w;
    r.tick();
    expect(r.host().phase).toBe('draw');
    expect(r.view(d).word).toBe(medium);
  });

  it('one free skip in the first 10 s: a new word of the same difficulty', () => {
    const r = room(['adult', 'adult']);
    const d = r.drawRound(1, 2); const first = r.view(d).word;
    r.wait(5000);
    r.act(d, { t: 'skipWord' });
    const second = r.view(d).word;
    expect(second).not.toBe(first);
    expect(r.host().tier).toBe('hard');
    expect(r.view(d).canSkip).toBe(false);
    expect(r.act(d, { t: 'skipWord' })).toBe(false);
    const late = room(['adult', 'adult']); const d2 = late.drawRound(1, 2); late.wait(10001);
    expect(late.act(d2, { t: 'skipWord' })).toBe(false);
  });
});

describe('scoring', () => {
  it('speed points × difficulty, +100 for the first guess, drawer 200 × difficulty per guesser', () => {
    const r = room(['adult', 'adult', 'adult']);
    const d = r.drawRound(1, 2); const w = r.view(d).word; // hard: ×2
    const [g1, g2] = [0, 1, 2].filter(i => i !== d);
    r.act(g1, { t: 'guess', text: w });
    expect(r.score(g1)).toBe(Math.round((300 + 700) * 2) + FIRST_BONUS);
    r.wait(40000); // half the time gone
    r.act(g2, { t: 'guess', text: w });
    expect(r.score(g2)).toBe(Math.round((300 + 350) * 2));
    expect(r.score(d)).toBe(2 * 400);
    expect(r.host().phase).toBe('reveal'); // everyone got it
  });

  it('small typos count; one more is a private "So close!"', () => {
    const r = room(['adult', 'adult', 'adult']);
    const d = r.drawRound(1, 2); const w = r.view(d).word as string; // 'lighthouse' or 'volcano'
    const [g1, g2] = [0, 1, 2].filter(i => i !== d);
    const typo = w.slice(0, -1); // one letter missing
    const far = w.slice(0, -1 - typoAllowance(w.length)); // one past the allowance
    r.act(g2, { t: 'guess', text: far });
    expect(r.view(g2)).toMatchObject({ correct: false, close: far });
    expect(r.view(g1).close).toBeNull();
    expect(r.host().feed.at(-1).text).toBe(far);
    r.act(g1, { t: 'guess', text: typo });
    expect(r.view(g1).correct).toBe(true);
  });
});

describe('flags and hiding', () => {
  it('a majority flag hides the drawing and takes back the drawer points', () => {
    const r = room(['adult', 'adult', 'adult', 'adult']);
    const d = r.drawRound(1, 1); const w = r.view(d).word;
    const others = [0, 1, 2, 3].filter(i => i !== d);
    r.fast(d, { t: 'stroke', s: { id: 'a', c: '#000', w: 4, p: [[0, 0], [1, 1]] } });
    r.act(others[0], { t: 'guess', text: w });
    expect(r.score(d)).toBe(300);
    r.act(others[1], { t: 'flag' });
    expect(r.host().hidden).toBe(false); // 1 of 3 is not a majority
    r.act(others[2], { t: 'flag' });
    expect(r.host()).toMatchObject({ phase: 'reveal', hidden: true });
    expect(r.score(d)).toBe(0);
    expect(r.score(others[0])).toBeGreaterThan(0); // guessers keep theirs
    expect(r.stats['p' + d].drawnGuessed).toBe(0);
    expect(r.blobs.strokes).toEqual([]);
    expect(r.toHost.some(x => x.evt === 'sketch' && x.data.t === 'hidden')).toBe(true);
  });

  it('the host can hide a drawing instantly: no points for it', () => {
    const r = room(['adult', 'adult', 'adult']);
    const d = r.drawRound(1, 0); const w = r.view(d).word;
    const g = [0, 1, 2].find(i => i !== d)!;
    r.act(g, { t: 'guess', text: w });
    expect(r.h.onHostAction!({ t: 'hide' })).toBe(true);
    expect(r.score(d)).toBe(0);
    expect(r.host().hidden).toBe(true);
  });

  it('the drawer cannot flag their own drawing', () => {
    const r = room(['adult', 'adult']);
    const d = r.drawRound(1);
    expect(r.act(d, { t: 'flag' })).toBe(false);
  });
});

describe('live drawing on phones', () => {
  it('strokes, undo and clear go to the TV and every phone but the drawer', () => {
    const r = room(['adult', 'adult', 'adult']);
    const d = r.drawRound(1);
    r.fast(d, { t: 'stroke', s: { id: 'a', c: '#000', w: 4, p: [[0, 0], [1, 1]] } });
    r.fast(d, { t: 'undo', id: 'a' });
    const got = r.toPlayer.filter(x => x.evt === 'sketch');
    expect(new Set(got.map(x => x.pid))).toEqual(new Set(['p0', 'p1', 'p2'].filter(p => p !== 'p' + d)));
    expect(got.map(x => x.data.t)).toContain('undo');
    expect(r.blobs.strokes).toEqual([]);
  });

  it('a phone that reconnects mid-drawing gets the picture so far', () => {
    const r = room(['adult', 'adult']);
    const d = r.drawRound(1); const g = 1 - d;
    r.fast(d, { t: 'stroke', s: { id: 'a', c: '#000', w: 4, p: [[0, 0], [1, 1]] } });
    r.h.onPlayerJoin!('p' + g);
    expect(r.toPlayer.filter(x => x.pid === 'p' + g && x.evt === 'sketchSync').at(-1)!.data.strokes).toHaveLength(1);
  });
});

describe('Team mode', () => {
  it('teams take turns drawing and only the drawer\'s team guesses', () => {
    const r = room(['adult', 'adult', 'adult', 'adult'], {}, { teams: 'random' }, [0, 0, 1, 1]);
    const teamsInOrder = r.s.drawers.map(id => r.players[r.idx(id)].team);
    expect(teamsInOrder).toEqual([teamsInOrder[0], 1 - teamsInOrder[0]!, teamsInOrder[0], 1 - teamsInOrder[0]!]);
    const d = r.drawRound(1);
    const mate = [0, 1, 2, 3].find(i => i !== d && r.players[i].team === r.players[d].team)!;
    const rival = [0, 1, 2, 3].find(i => r.players[i].team !== r.players[d].team)!;
    expect(r.view(mate).role).toBe('guesser');
    expect(r.view(rival).role).toBe('watching');
    expect(r.act(rival, { t: 'guess', text: r.view(d).word })).toBe(false);
    r.act(mate, { t: 'guess', text: r.view(d).word });
    expect(r.host().phase).toBe('reveal'); // the only guesser got it
  });
});

describe('Bible Sketch', () => {
  it('parchment and Bible stickers; the book is the halfway hint; the verse on the reveal', () => {
    const r = room(['adult', 'adult'], { bible: true });
    const d = r.drawRound(1, 2); const g = 1 - d;
    expect(r.view(d)).toMatchObject({ stickers: 'bible', paper: 'parchment' });
    const book = r.s.word!.book;
    expect(r.host().book).toBeNull();
    r.tick(); // hint1
    expect(r.host().book).toBe(book ?? null);
    r.act(g, { t: 'guess', text: r.view(d).word });
    const v = r.host();
    expect(v.phase).toBe('reveal');
    if (r.s.word!.ref) expect(v).toMatchObject({ ref: 'Acts 27:1', verse: 'web text' });
  });

  it('Kids pick from 4 options, one try', () => {
    const r = room(['adult', 'kid', 'kid'], { bible: true });
    let d = -1;
    for (let round = 1; round <= 3; round++) { d = r.drawRound(round); if (d === 0) break; r.to('reveal', round); }
    expect(d).toBe(0);
    const opts = r.view(1).options as string[];
    expect(opts).toHaveLength(4);
    expect(opts).toContain(r.view(0).word);
    const wrong = opts.findIndex(o => o !== r.view(0).word);
    r.act(1, { t: 'guess', choice: wrong });
    expect(r.view(1)).toMatchObject({ missed: true, correct: false });
    expect(r.act(1, { t: 'guess', choice: opts.indexOf(r.view(0).word) })).toBe(false);
    r.act(2, { t: 'guess', choice: opts.indexOf(r.view(0).word) });
    expect(r.view(2).correct).toBe(true);
    expect(r.view(0).options).toBeUndefined(); // the drawer sees the word, not options
  });

  it('family Sketch & Guess has no options and no book hint', () => {
    const r = room(['adult', 'kid']);
    const d = r.drawRound(1, 2);
    expect(r.view(1 - d).options).toBeUndefined();
    r.tick();
    expect(r.host().book).toBeNull();
  });

  it('story chain: three drawers, one scene each, guessers name the story; all three drawers share the score', () => {
    const r = room(['adult', 'adult', 'adult', 'adult', 'adult'], { bible: true, chains: [CHAIN] });
    expect(r.s.rounds).toBe(6);
    r.to('draw', 6);
    const [a, b, c] = r.s.chain!.drawers.map(r.idx);
    const guessers = [0, 1, 2, 3, 4].filter(i => ![a, b, c].includes(i));
    expect(r.view(a)).toMatchObject({ role: 'drawer', word: 'Building the ark', chain: { step: 1, of: 3 } });
    expect(r.view(b)).toMatchObject({ role: 'waiting', chain: { mine: 2 } });
    r.fast(a, { t: 'stroke', s: { id: 'a', c: '#000', w: 4, p: [[0, 0], [1, 1]] } });
    r.tick(); // scene 2
    expect(r.view(b)).toMatchObject({ role: 'drawer', word: 'Animals two by two' });
    expect(r.host().book).toBe('Genesis');
    const before = [a, b, c].map(r.score);
    r.act(guessers[0], { t: 'guess', text: 'noahs ark' });
    expect([a, b, c].map(i => r.score(i) - before[[a, b, c].indexOf(i)])).toEqual([300, 300, 300]);
    expect(r.stats['p' + a].storyteller).toBe(1);
    r.act(guessers[1], { t: 'guess', text: 'Noah and the ark' });
    expect(r.host().phase).toBe('reveal');
  });

  it('a story wall of every kept drawing at the end', () => {
    const r = room(['adult', 'adult'], { bible: true });
    for (let round = 1; round <= 2; round++) {
      const d = r.drawRound(round);
      r.fast(d, { t: 'stroke', s: { id: 'a' + round, c: '#000', w: 4, p: [[0, 0], [1, 1]] } });
      r.to('reveal', round);
    }
    const v = r.to('wall');
    expect(v.wall.map((w: any) => w.kept)).toEqual([true, true]);
    expect(r.toHost.filter(x => x.evt === 'sketchWall' && x.data.strokes).length).toBe(2);
    r.tick();
    expect(r.ended).toBe(true);
  });

  it('family Sketch & Guess ends without a wall', () => {
    const r = room(['adult', 'adult']);
    for (let i = 0; i < 100 && !r.ended; i++) r.tick();
    expect(r.ended).toBe(true);
    expect(r.toHost.some(x => x.evt === 'sketchWall')).toBe(false);
  });
});
