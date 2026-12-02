// Doodle Duel rules (HANDOFF.md, owner's Phase 6 decisions), on a test room so every number can
// be checked exactly.
import { describe, it, expect } from 'vitest';
import type { Prompt, Served } from '@famjam/content';
import type { Api, Player, Settings } from '../src/types.ts';
import { makeDoodle, squiggle, VOTE_PTS, WIN_BONUS, WITH_WINNER } from '../src/games/doodle.ts';
import { nextRandom } from '../src/util.ts';

const POOL: Served<Prompt>[] = ['A penguin at the beach', 'A robot doing chores', 'A castle made of candy'].map((p, i) => ({ id: `d/p/all/${i}`, pack: 'p', ageTier: 'all', payload: p }));
const LINE = (id: string) => [{ id, c: '#111', w: 4, p: [[0.1, 0.1], [0.9, 0.9]] }];

function room(n: number, set: Partial<Settings> = {}, seed0 = 5) {
  let now = 0, seed = seed0, ended = false;
  const players: Player[] = Array.from({ length: n }, (_, i) => ({
    id: 'p' + i, name: 'P' + i, avatar: i, emoji: '🙂', color: '#000', age: 'adult', score: 0, connected: true, conn: 'c' + i, team: null, lobbyQ: null, answers: [],
  }));
  const timers: { at: number; key: string }[] = [];
  const stats: Record<string, Record<string, number>> = {};
  const blobs: Record<string, unknown> = {};
  const toHost: { evt: string; data: any }[] = [];
  const api: Api = {
    get now() { return now; }, speed: 1, T: ms => ms,
    rng: () => { const [x, s] = nextRandom(seed); seed = s; return x; },
    players: () => players, connectedPlayers: () => players.filter(p => p.connected), player: id => players.find(p => p.id === id),
    leaderboard: () => [],
    timer: (ms, key) => { timers.push({ at: now + ms, key }); }, clearTimers: () => { timers.length = 0; },
    toHost: (evt, data: any) => { toHost.push({ evt, data }); }, toPlayer() {},
    end: () => { ended = true; }, blob: <T>(k: string) => blobs[k] as T, setBlob: (k, v) => { if (v === undefined) delete blobs[k]; else blobs[k] = v; },
    settings: { teams: 'off', units: 'metric', translation: 'WEB', divineName: 'Jehovah', doodleTime: 80, kartMode: 'race', kartTrack: 'random', packsOff: {}, ...set },
    draw: (items, k) => items.slice(0, k).map(x => x.payload), custom: () => [],
    stat: (pid, key, v, mode = 'add') => { const st = stats[pid] || (stats[pid] = {}); st[key] = mode === 'add' ? (st[key] || 0) + v : st[key] === undefined ? v : Math[mode](st[key], v); },
  };
  const eng = makeDoodle({ name: 'D', emoji: 'D', blurb: '', content: POOL });
  const s = eng.init(api);
  const h = eng.bind(s, api);
  h.start();
  const r = {
    players, stats, s, h, blobs, toHost,
    get ended() { return ended; },
    host: () => h.hostView(),
    view: (i: number) => h.playerView('p' + i),
    act: (i: number, msg: any) => h.onAction('p' + i, msg),
    tick() { timers.sort((a, b) => a.at - b.at); const t = timers.shift(); if (!t) return false; now = t.at; h.onTimer(t.key); return true; },
    to(phase: string, round?: number) { for (let i = 0; i < 300; i++) { const v = h.hostView(); if (v.phase === phase && (round === undefined || v.round === round)) return v; if (!r.tick()) break; } throw new Error(`never reached ${phase} ${round}`); },
    submitAll(captions: Record<number, string> = {}) { players.forEach((_, i) => r.act(i, { t: 'submit', strokes: LINE('s' + i), caption: captions[i] })); },
    vote: (i: number, cat: string, j: number) => r.act(i, { t: 'vote', cat, pid: 'p' + j }),
    score: (i: number) => players[i].score,
  };
  return r;
}

describe('rounds', () => {
  it('round 1 normal, round 2 a twist, round 3 a player-written prompt', () => {
    const r = room(3);
    const v1 = r.to('draw', 1);
    expect(v1.twist).toBeNull();
    expect(v1.prompt).toBe('A penguin at the beach');
    const v2 = r.to('draw', 2);
    expect(['opposite', 'finish', 'player']).toContain(v2.twist);
    const w = r.to('write', 3);
    const writer = r.players.findIndex((_, i) => r.view(i).writer);
    expect(writer).toBeGreaterThanOrEqual(0);
    expect(w.writer.name).toBe('P' + writer);
    // Only the writer can write it.
    expect(r.act((writer + 1) % 3, { t: 'prompt', text: 'Nope' })).toBe(false);
    r.act(writer, { t: 'prompt', text: '  A  goat   on a skateboard ' });
    expect(r.host()).toMatchObject({ phase: 'draw', prompt: 'A goat on a skateboard', written: true });
    expect(r.view(0).writtenBy).toBe('P' + writer);
  });

  it('round 3 falls back to a built-in prompt when the writer runs out of time', () => {
    const r = room(2);
    r.to('write', 3); r.tick();
    expect(r.host()).toMatchObject({ phase: 'draw', prompt: 'A castle made of candy', written: false });
  });

  it('every twist can come up; finish-the-doodle gives everyone the same squiggle; draw-a-player names a player', () => {
    const seen = new Set<string>();
    for (let seed = 1; seed < 40 && seen.size < 3; seed++) {
      const r = room(3, {}, seed);
      const v = r.to('draw', 2);
      seen.add(v.twist);
      if (v.twist === 'finish') {
        expect(r.view(0).base).toEqual(r.view(1).base);
        expect(r.view(0).base[0].p.length).toBeGreaterThanOrEqual(6);
      }
      if (v.twist === 'player') {
        const target = r.s.target!;
        expect(v.prompt).toBe(`Draw ${r.players.find(p => p.id === target)!.name}!`);
        expect(r.h.playerView(target).prompt).toBe('Draw yourself!');
      }
    }
    expect([...seen].sort()).toEqual(['finish', 'opposite', 'player']);
  });

  it('the squiggle stays inside the page', () => {
    let x = 9; const rng = () => (x = (x * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < 50; i++) for (const [a, b] of squiggle(rng)[0].p) { expect(a).toBeGreaterThanOrEqual(0.2); expect(b).toBeLessThanOrEqual(0.8); }
  });
});

describe('voting and scoring', () => {
  it('500 per vote in three categories, +250 round winner, +100 per category you picked the winner', () => {
    const r = room(4);
    r.to('draw', 1); r.submitAll({ 1: 'My fish' });
    expect(r.host().phase).toBe('vote');
    // p1 wins every category from p0 and p2; p3 votes p0 everywhere.
    for (const i of [0, 2]) for (const c of ['funny', 'art', 'creative']) r.vote(i, c, 1);
    r.vote(1, 'funny', 2); r.vote(1, 'art', 2); r.vote(1, 'creative', 3);
    for (const c of ['funny', 'art', 'creative']) r.vote(3, c, 0);
    const v = r.host();
    expect(v.phase).toBe('reveal');
    const p1 = v.order.find((o: any) => o.pid === 'p1');
    expect(p1).toMatchObject({ caption: 'My fish', votes: { funny: 2, art: 2, creative: 2 }, won: ['funny', 'art', 'creative'], roundWinner: true });
    expect(r.score(1)).toBe(6 * VOTE_PTS + WIN_BONUS);
    expect(r.score(0)).toBe(3 * VOTE_PTS + 3 * WITH_WINNER); // 3 votes, voted with the winner in all three
    expect(r.score(2)).toBe(2 * VOTE_PTS + 3 * WITH_WINNER);
    expect(r.score(3)).toBe(1 * VOTE_PTS); // picked p0 everywhere: no winner
    expect(r.stats.p1).toMatchObject({ bestArt: 2, creative: 2, funny: 2 });
  });

  it('a tie: everyone tied wins that category', () => {
    const r = room(3);
    r.to('draw', 1); r.submitAll();
    r.vote(0, 'funny', 1); r.vote(1, 'funny', 2); r.vote(2, 'funny', 0);
    for (const i of [0, 1, 2]) for (const c of ['art', 'creative']) r.vote(i, c, (i + 1) % 3);
    const v = r.host();
    expect(v.order.every((o: any) => o.won.includes('funny') && o.roundWinner)).toBe(true);
    expect(r.stats.p1).toMatchObject({ bestArt: 1, creative: 1, funny: 1 });
  });

  it('no voting for your own drawing, and one vote per category', () => {
    const r = room(3);
    r.to('draw', 1); r.submitAll();
    expect(r.vote(0, 'funny', 0)).toBe(false);
    r.vote(0, 'funny', 1);
    expect(r.vote(0, 'funny', 2)).toBe(false);
    expect(r.vote(0, 'silly', 2)).toBe(false);
    expect(r.view(0).left).toEqual(['art', 'creative']);
  });

  it('captions are kept short and shown with the drawing', () => {
    const r = room(2);
    r.to('draw', 1);
    r.act(0, { t: 'submit', strokes: LINE('a'), caption: 'x'.repeat(200) });
    r.act(1, { t: 'submit', strokes: LINE('b') });
    const o = r.host().order.find((x: any) => x.pid === 'p0');
    expect(o.caption).toHaveLength(60);
  });

  it('drawings go to the TV as strokes only when the vote starts', () => {
    const r = room(2);
    r.to('draw', 1);
    r.act(0, { t: 'submit', strokes: LINE('a') });
    expect(r.toHost.filter(x => x.evt === 'doodles')).toHaveLength(0);
    r.act(1, { t: 'submit', strokes: LINE('b') });
    const sent = r.toHost.filter(x => x.evt === 'doodles').flatMap(x => x.data.imgs);
    expect(sent.map((x: any) => x.pid).sort()).toEqual(['p0', 'p1']);
    expect(sent[0].strokes[0].p).toHaveLength(2);
  });

  it('a broken or oversized drawing is refused', () => {
    const r = room(2);
    r.to('draw', 1);
    expect(r.act(0, { t: 'submit', strokes: [] })).toBe(false);
    expect(r.act(0, { t: 'submit', strokes: Array.from({ length: 40 }, (_, i) => ({ id: 'x' + i, c: '#000', w: 4, p: Array(1000).fill([0.5, 0.5]) })) })).toBe(false);
  });
});

describe('flags and hiding', () => {
  it('a majority flag hides a drawing: it leaves the vote, votes for it are cleared, no points', () => {
    const r = room(4);
    r.to('draw', 1); r.submitAll();
    r.vote(0, 'funny', 3);
    r.act(0, { t: 'flag', pid: 'p3' });
    expect(r.host().order.find((o: any) => o.pid === 'p3')).toMatchObject({ hidden: false, flags: 1 });
    // 2 flags of the 3 other players is a majority.
    r.act(1, { t: 'flag', pid: 'p3' });
    expect(r.s.hidden).toEqual(['p3']);
    expect(r.view(0).voted.funny).toBeUndefined();
    expect(r.view(0).choices.map((c: any) => c.pid)).not.toContain('p3');
    expect(r.toHost.some(x => x.evt === 'doodleHidden' && x.data.pid === 'p3')).toBe(true);
    for (const i of [0, 1, 2]) for (const c of ['funny', 'art', 'creative']) r.vote(i, c, i === 0 ? 1 : 0);
    r.to('reveal', 1);
    expect(r.score(3)).toBe(0);
  });

  it('the host can hide a drawing instantly', () => {
    const r = room(3);
    r.to('draw', 1); r.submitAll();
    expect(r.h.onHostAction!({ t: 'hide', pid: 'p2' })).toBe(true);
    expect(r.s.hidden).toEqual(['p2']);
    expect(r.vote(0, 'art', 2)).toBe(false);
  });

  it('you cannot flag your own drawing', () => {
    const r = room(3);
    r.to('draw', 1); r.submitAll();
    expect(r.act(0, { t: 'flag', pid: 'p0' })).toBe(false);
  });
});
