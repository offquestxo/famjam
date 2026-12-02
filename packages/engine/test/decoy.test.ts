// Mystery Box / Spot the Real One rules (HANDOFF.md, owner's Phase 5 decisions), on a test room so
// every number can be checked exactly.
import { describe, it, expect } from 'vitest';
import type { DecoyItem, Served } from '@famjam/content';
import type { Api, Player } from '../src/types.ts';
import { makeDecoy, type DecoyCfg } from '../src/games/decoy.ts';
import { nextRandom } from '../src/util.ts';

const item = (i: number, extra: Partial<DecoyItem> = {}): Served<DecoyItem> =>
  ({ id: `g/p/all/${i}`, pack: 'p', ageTier: 'all', payload: { q: `Prompt ${i} ____.`, a: `truth${i}`, ...extra } });
const POOL = Array.from({ length: 10 }, (_, i) => item(i, { decoys: [`decoyA${i}`, `decoyB${i}`] }));

function room(n: number, opts: Partial<DecoyCfg> = {}, answers: Player['answers'][] = []) {
  const players: Player[] = Array.from({ length: n }, (_, i) => ({
    id: 'p' + i, name: 'P' + i, avatar: i, emoji: '🙂', color: '#000', age: 'adult', score: 0, connected: true,
    conn: 'c' + i, team: null, lobbyQ: null, answers: answers[i] || [],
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
  const cfg: DecoyCfg = { name: 'B', emoji: 'B', blurb: '', content: POOL, lobbyPrefix: 'lobby/family/', ...opts };
  const eng = makeDecoy(cfg);
  const s = eng.init(api);
  const h = eng.bind(s, api);
  h.start();
  const r = {
    players, stats, s, h,
    get ended() { return ended; },
    host: () => h.hostView(),
    view: (i: number) => h.playerView('p' + i),
    act: (i: number, msg: any) => h.onAction('p' + i, msg),
    tick() { timers.sort((a, b) => a.at - b.at); const t = timers.shift(); if (!t) return false; now = t.at; h.onTimer(t.key); return true; },
    to(phase: string, round?: number) { for (let i = 0; i < 300; i++) { const v = h.hostView(); if (v.phase === phase && (round === undefined || v.round === round)) return v; if (!r.tick()) break; } throw new Error(`never reached ${phase} ${round}`); },
    /** Everyone who can writes "decoy<i>" (or the given text). */
    writeAll(texts: Record<number, string> = {}) { players.forEach((_, i) => { if (r.view(i).phase === 'write' && !r.view(i).sitOut) r.act(i, { t: 'write', text: texts[i] ?? `decoy${i}` }); }); },
    optId: (text: string) => r.s.options.find(o => o.text.toLowerCase() === text.toLowerCase())!.id,
    score: (i: number) => players[i].score,
  };
  return r;
}

describe('decoy game shape', () => {
  it('6 rounds, the last one marked final ×3, then the game ends', () => {
    const r = room(2);
    const rounds: number[] = [];
    for (let i = 0; i < 2000 && !r.ended; i++) { const v = r.host(); if (v.phase === 'write' && rounds.at(-1) !== v.round) rounds.push(v.round); r.tick(); }
    expect(rounds).toEqual([1, 2, 3, 4, 5, 6]);
    expect(r.ended).toBe(true);
    const f = room(2); f.to('write', 6);
    expect(f.host()).toMatchObject({ final: true, mult: 3 });
    expect(f.view(0)).toMatchObject({ final: true, mult: 3 });
  });

  it('writing ends as soon as everyone has submitted', () => {
    const r = room(3); r.to('write', 1);
    r.writeAll();
    expect(r.host().phase).toBe('vote');
  });
});

describe('scoring', () => {
  it('find the real answer 1000, 500 per player who picks your decoy, no cost for picking a decoy', () => {
    const r = room(3); r.to('write', 1);
    r.writeAll();
    r.act(0, { t: 'vote', id: 'truth' });
    r.act(1, { t: 'vote', id: r.optId('decoy0') });
    r.act(2, { t: 'vote', id: r.optId('decoy0') });
    expect(r.host().phase).toBe('reveal');
    expect([r.score(0), r.score(1), r.score(2)]).toEqual([1000 + 2 * 500, 0, 0]);
    expect(r.stats.p0).toMatchObject({ found: 1, picked: 2 });
  });

  it('the final round counts ×3', () => {
    const r = room(2); r.to('write', 6);
    r.writeAll();
    r.act(0, { t: 'vote', id: 'truth' });
    r.act(1, { t: 'vote', id: r.optId('decoy0') });
    expect([r.score(0), r.score(1)]).toEqual([3 * (1000 + 500), 0]);
  });

  it('matching decoys merge into one option and every author gets the credit', () => {
    const r = room(3); r.to('write', 1);
    r.writeAll({ 0: 'Same guess', 1: 'same  GUESS!' });
    expect(r.s.options.filter(o => !o.truth)).toHaveLength(2);
    r.act(2, { t: 'vote', id: r.optId('same guess') });
    r.act(0, { t: 'vote', id: r.optId('decoy2') }); r.act(1, { t: 'vote', id: r.optId('decoy2') });
    expect([r.score(0), r.score(1), r.score(2)]).toEqual([500, 500, 1000]);
  });

  it('decoys stay anonymous until the reveal', () => {
    const r = room(3); r.to('write', 1); r.writeAll();
    expect(JSON.stringify(r.host().options)).not.toMatch(/authors|p0|P0/);
    expect(r.view(0).options.map((o: any) => o.text)).not.toContain('Decoy0'); // never your own
  });
});

describe('typing the truth', () => {
  it('+500 at the reveal, then write a decoy, and skip the vote', () => {
    const r = room(3); r.to('write', 1);
    r.act(0, { t: 'write', text: 'TRUTH0!' });
    expect(r.view(0)).toMatchObject({ knew: true, submitted: null });
    expect(r.host().phase).toBe('write');
    r.writeAll();
    expect(r.host().phase).toBe('vote');
    expect(r.view(0).options).toEqual([]);
    expect(r.act(0, { t: 'vote', id: 'truth' })).toBe(false);
    r.act(1, { t: 'vote', id: r.optId('decoy0') });
    r.act(2, { t: 'vote', id: 'truth' });
    expect(r.host().phase).toBe('reveal');
    expect(r.score(0)).toBe(500 + 500);
    expect(r.stats.p0.typedTruth).toBe(1);
  });

  it('accepts other spellings of the truth', () => {
    const r = room(2, { content: [item(0, { alt: ['the truth'] })] }); r.to('write', 1);
    r.act(0, { t: 'write', text: 'The Truth' });
    expect(r.view(0).knew).toBe(true);
  });
});

describe('Decoy for me', () => {
  it("suggests the prompt's own decoys first, then real answers from other prompts, never the truth", () => {
    const r = room(2); r.to('write', 1);
    const got: string[] = [];
    for (let k = 0; k < 4; k++) { r.act(0, { t: 'suggest' }); got.push(r.view(0).suggest); }
    expect(got.slice(0, 2).sort()).toEqual(['decoyA0', 'decoyB0']);
    expect(got.slice(2).every(t => /^truth[1-9]$/.test(t))).toBe(true);
    expect(got).not.toContain('truth0');
  });

  it('borrows from other prompts when a prompt has no decoys yet', () => {
    const r = room(2, { content: [item(0), item(1), item(2)] }); r.to('write', 1);
    r.act(0, { t: 'suggest' });
    expect(['truth1', 'truth2']).toContain(r.view(0).suggest);
  });
});

describe('likes', () => {
  it('one like per phone per round, not your own, +100 to the author, Crowd Favorite stat', () => {
    const r = room(3); r.to('write', 1); r.writeAll();
    expect(r.act(0, { t: 'like', id: r.optId('decoy0') })).toBe(false); // own answer
    r.act(1, { t: 'like', id: r.optId('decoy0') });
    expect(r.act(1, { t: 'like', id: r.optId('decoy2') })).toBe(false); // second like
    r.act(2, { t: 'like', id: r.optId('decoy0') });
    r.act(0, { t: 'vote', id: 'truth' }); r.act(1, { t: 'vote', id: 'truth' }); r.act(2, { t: 'vote', id: 'truth' });
    expect(r.score(0)).toBe(1000 + 2 * 100);
    expect(r.stats.p0.liked).toBe(2);
  });

  it('likes still count during the reveal, and are not multiplied in the final', () => {
    const r = room(3); r.to('write', 6); r.writeAll();
    for (const i of [0, 1, 2]) r.act(i, { t: 'vote', id: 'truth' });
    const before = r.score(0);
    r.act(1, { t: 'like', id: r.optId('decoy0') });
    expect(r.score(0) - before).toBe(100);
  });
});

describe('family rounds from lobby answers', () => {
  const ans = (i: number) => [{ id: 'lobby/family/all/0', q: 'Your worst food?', a: `food${i}` }];
  it('rounds 3 and 6 use a lobby answer; the author sits out writing and voting', () => {
    const r = room(3, {}, [ans(0), ans(1), ans(2)]);
    for (const round of [1, 2, 4, 5]) { r.to('write', round); expect(r.host().family).toBeNull(); }
    const r3 = room(3, {}, [ans(0), ans(1), ans(2)]); const v = r3.to('write', 3);
    expect(v.family).not.toBeNull();
    const author = Number(v.family.id.slice(1));
    expect(v.prompt).toBe(`P${author}'s answer to “Your worst food?” is ____.`);
    expect(r3.view(author)).toMatchObject({ sitOut: true });
    expect(r3.act(author, { t: 'write', text: 'x' })).toBe(false);
    r3.writeAll();
    expect(r3.host().phase).toBe('vote'); // didn't wait for the author
    expect(r3.s.options.find(o => o.truth)!.text).toBe(`Food${author}`);
    const r6 = room(3, {}, [ans(0), ans(1), ans(2)]); expect(r6.to('write', 6).family).not.toBeNull();
  });

  it('falls back to a normal prompt with only 2 players or no lobby answers', () => {
    expect(room(2, {}, [ans(0), ans(1)]).to('write', 3).family).toBeNull();
    expect(room(3).to('write', 3).family).toBeNull();
    // Spot the Real One only takes faith-life lobby answers.
    expect(room(3, { lobbyPrefix: 'lobby/faith/' }, [ans(0), ans(1), ans(2)]).to('write', 3).family).toBeNull();
  });

  it("Decoy for me offers the other players' answers to the same lobby question", () => {
    const r = room(3, {}, [ans(0), ans(1), ans(2)]); const v = r.to('write', 3);
    const author = Number(v.family.id.slice(1));
    const me = author === 0 ? 1 : 0;
    r.act(me, { t: 'suggest' });
    expect(r.view(me).suggest).toMatch(/^food\d$/);
    expect(r.view(me).suggest).not.toBe(`food${author}`);
  });
});

describe('host hides a decoy', () => {
  it('removes it from the vote, drops votes and likes on it, and its author scores nothing for it', () => {
    const r = room(3); r.to('write', 1); r.writeAll();
    const bad = r.optId('decoy0');
    r.act(1, { t: 'vote', id: bad }); r.act(2, { t: 'like', id: bad });
    expect(r.h.onHostAction!({ t: 'hide', id: 'truth' })).toBe(false);
    r.h.onHostAction!({ t: 'hide', id: bad });
    expect(r.view(1).options.map((o: any) => o.id)).not.toContain(bad);
    expect(r.view(1).voted).toBeNull();
    r.act(0, { t: 'vote', id: 'truth' }); r.act(1, { t: 'vote', id: 'truth' }); r.act(2, { t: 'vote', id: 'truth' });
    expect(r.score(0)).toBe(1000);
    expect(r.host().options.map((o: any) => o.id)).not.toContain(bad);
  });
});

describe('reveal', () => {
  it('one by one: least-voted decoy first, the truth last, then the board and the next round', () => {
    const r = room(4); r.to('write', 1); r.writeAll();
    r.act(0, { t: 'vote', id: r.optId('decoy1') }); r.act(2, { t: 'vote', id: r.optId('decoy1') });
    r.act(1, { t: 'vote', id: r.optId('decoy0') }); r.act(3, { t: 'vote', id: 'truth' });
    const v = r.host();
    expect(v.phase).toBe('reveal');
    const texts = v.options.map((o: any) => o.text);
    expect(texts.at(-1)).toBe('Truth0');
    expect(texts.at(-2)).toBe('Decoy1');
    expect(v.step).toBe(0);
    expect(r.view(3).done).toBe(false); // phones wait for the truth
    expect(r.view(3).truth).toBeUndefined();
    const steps: number[] = [];
    while (r.host().phase === 'reveal') { steps.push(r.host().step); r.tick(); }
    expect(steps).toEqual([0, 1, 2, 3, 4, 5]); // 4 decoys + the real answer, then the board
    expect(r.host()).toMatchObject({ phase: 'write', round: 2 });
  });

  it('phones see their result once the truth is shown', () => {
    const r = room(2); r.to('write', 1); r.writeAll();
    r.act(0, { t: 'vote', id: 'truth' }); r.act(1, { t: 'vote', id: r.optId('decoy0') });
    while (r.host().step < 2) r.tick();
    expect(r.view(0)).toMatchObject({ done: true, found: true, gained: 1500, truth: 'Truth0' });
  });

  it('Bible reveal: verse in the chosen translation, reference, recap; owl voice slot', () => {
    const verse = { KJV: 'kjv text', WEB: 'web text' };
    const r = room(2, { content: [item(0, { ref: 'Judges 15:16', verse, recap: 'Two lines.', why: 'Because.' })] });
    expect(r.to('write', 1).voice).toBe('g/p/all/0');
    r.writeAll(); r.act(0, { t: 'vote', id: 'truth' }); r.act(1, { t: 'vote', id: 'truth' });
    expect(r.host()).toMatchObject({ verse: 'web text', ref: 'Judges 15:16', recap: 'Two lines.', why: 'Because.' });
  });
});
