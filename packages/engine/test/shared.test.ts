// Phase 2 shared systems: settings, packs, no-repeat memory, teams, lobby questions,
// custom content, reactions, awards, avatars, and upgrading rooms saved by Phase 1.
import { describe, it, expect } from 'vitest';
import {
  reduce, createRoom, views, upgradeRoom, drawItems, AWARDS, AVATAR_GLYPHS, REACTIONS, MAX_LOBBY_ANSWERS, type RoomState, type RoomEvent,
} from '../src/index.ts';
import { Sim } from './sim.ts';

const HOST = { role: 'host' } as const;
const ctl = (sim: Sim, msg: any) => sim.send({ t: 'control', now: sim.now, by: HOST, msg }).reply as any;
const lobby = (sim: Sim, pid: string, msg: any) => sim.send({ t: 'lobby', now: sim.now, pid, msg }).reply as any;
const party = () => { const s = new Sim(7); s.join('Ann', 'kid'); s.join('Ben', 'teen'); s.join('Cal', 'adult'); return s; };
const pidOf = (sim: Sim, name: string) => sim.bots.find(b => b.name === name)!.pid;
const player = (sim: Sim, name: string) => sim.state.players.find(p => p.name === name)!;

function play(sim: Sim, key: string) {
  expect(ctl(sim, { t: 'start', game: key }).error).toBeNull();
  if (key === 'party-kart') sim.send({ t: 'hostact', now: sim.now, msg: { t: 'kartDone', order: sim.bots.map(b => b.pid) } });
  expect(sim.playUntilFinal()).toBe(true);
}

describe('host settings', () => {
  it('the TV changes settings; phones, bad values and mid-game changes are refused', () => {
    const sim = party();
    expect(ctl(sim, { t: 'settings', patch: { translation: 'WEB', divineName: 'Yahweh', units: 'metric', doodleTime: 60 } }).error).toBeNull();
    expect(sim.state.settings).toMatchObject({ translation: 'WEB', divineName: 'Yahweh', units: 'metric', doodleTime: 60 });
    ctl(sim, { t: 'settings', patch: { translation: 'NIV', doodleTime: 45, teams: 'chaos' } });
    expect(sim.state.settings).toMatchObject({ translation: 'WEB', doodleTime: 60, teams: 'off' });
    const r = sim.send({ t: 'control', now: sim.now, by: { role: 'player', pid: pidOf(sim, 'Ann') }, msg: { t: 'settings', patch: { units: 'imperial' } } });
    expect((r.reply as any).error).toMatch(/Only the TV/);
    ctl(sim, { t: 'start', game: 'guesstimate' });
    expect(ctl(sim, { t: 'settings', patch: { units: 'imperial' } }).error).toMatch(/between games/);
    expect(sim.state.settings.units).toBe('metric');
  });

  it('every view carries the settings; the TV is told to save them', () => {
    const sim = party();
    const r = sim.send({ t: 'control', now: sim.now, by: HOST, msg: { t: 'settings', patch: { divineName: 'Yahweh' } } });
    expect(r.effects.find(e => e.t === 'toHost' && e.evt === 'memory')).toBeTruthy();
    const v = views(sim.state, sim.now);
    expect(v.host.settings.divineName).toBe('Yahweh');
    expect(v.players[0].msg.settings.divineName).toBe('Yahweh');
  });

  it('Doodle Duel draw time: 60 s, or no countdown until everyone submits', () => {
    const sim = party();
    ctl(sim, { t: 'settings', patch: { doodleTime: 60 } });
    ctl(sim, { t: 'start', game: 'doodle-duel' });
    sim.send({ t: 'tick', now: (sim.now += 200) });
    let v = sim.hostView();
    expect(v.phase).toBe('draw');
    expect(v.duration).toBe(Math.round(60000 * 0.03));
    ctl(sim, { t: 'lobby' });
    ctl(sim, { t: 'settings', patch: { doodleTime: 0 } });
    ctl(sim, { t: 'start', game: 'doodle-duel' });
    sim.send({ t: 'tick', now: (sim.now += 200) });
    v = sim.hostView();
    expect([v.phase, v.endsAt]).toEqual(['draw', 0]);
    expect(sim.state.timers).toEqual([]);
    sim.now += 10 * 60e3; sim.send({ t: 'tick', now: sim.now });
    expect(sim.hostView().phase).toBe('draw'); // still waiting
    for (const b of sim.bots) sim.send({ t: 'act', now: sim.now, pid: b.pid, msg: { t: 'submit', strokes: [{ id: 'a', c: '#111', w: 4, p: [[0.1, 0.1], [0.5, 0.5]] }] } });
    expect(sim.hostView().phase).toBe('vote');
  });
});

describe('packs and no-repeat memory', () => {
  const items = Array.from({ length: 10 }, (_, i) => ({ id: 'x' + i, pack: i < 6 ? 'animals' : 'food', payload: i }));
  let x = 1; const rng = () => (x = (x * 16807) % 2147483647) / 2147483647;

  it('serves only packs that are on', () => {
    const r = drawItems(items, 4, ['food'], [], rng);
    expect(r.picked.every(p => p.pack === 'animals')).toBe(true);
  });

  it('skips seen items until the pack is used up, then starts over', () => {
    let seen: string[] = [];
    const got: string[] = [];
    for (let i = 0; i < 3; i++) { const r = drawItems(items, 3, [], seen, rng); seen = r.seen; got.push(...r.picked.map(p => p.id)); }
    expect(new Set(got).size).toBe(9); // 9 different items over 3 games of 3
    const r = drawItems(items, 3, [], seen, rng); // only 1 unseen left
    expect(r.picked[0].id).toBe(items.find(i => !got.includes(i.id))!.id);
    expect(new Set(r.picked.map(p => p.id)).size).toBe(3); // no repeat inside one game
    expect(r.seen).toHaveLength(3); // the used-up pool started over
  });

  it('a game records what it played; the next game avoids it', () => {
    const sim = party();
    play(sim, 'mystery-box');
    const first = sim.state.seen['mystery-box'];
    expect(new Set(first).size).toBe(6);
    ctl(sim, { t: 'lobby' });
    play(sim, 'mystery-box');
    const second = sim.state.seen['mystery-box'].filter(id => !first.includes(id));
    expect(second).toHaveLength(6);
  });

  it('the TV restores its saved memory once per room', () => {
    const sim = party();
    const seen = { 'mystery-box': ['mystery-box/sample/all/0', 'mystery-box/sample/all/1'] };
    ctl(sim, { t: 'restore', settings: { units: 'metric', teams: 'age' }, custom: [{ id: 'c1', kind: 'joke', text: 'Uncle Bob\'s socks' }, { id: 'zzz', kind: 'joke', text: 'bad id' }], seen });
    expect(sim.state.settings.units).toBe('metric');
    expect(sim.state.custom.map(c => c.text)).toEqual(['Uncle Bob\'s socks']);
    expect(sim.state.seen['mystery-box']).toEqual(seen['mystery-box']);
    expect(player(sim, 'Cal').team).toBe(1);
    ctl(sim, { t: 'restore', settings: { units: 'imperial' } });
    expect(sim.state.settings.units).toBe('metric'); // a second restore (TV refresh) changes nothing
  });

  it('cannot turn off the last pack', () => {
    const sim = party();
    expect(ctl(sim, { t: 'pack', game: 'mystery-box', pack: 'sample', on: false }).error).toMatch(/at least one/);
    expect(ctl(sim, { t: 'pack', game: 'mystery-box', pack: 'nope', on: false }).error).toMatch(/Unknown/);
  });
});

describe('teams', () => {
  it('Kids vs Adults: teens join the kids; team score is the average per player', () => {
    const sim = party();
    ctl(sim, { t: 'settings', patch: { teams: 'age' } });
    expect(['Ann', 'Ben', 'Cal'].map(n => player(sim, n).team)).toEqual([0, 0, 1]);
    play(sim, 'family-trivia');
    const f = sim.state.final!;
    const avg = (names: string[]) => Math.round(names.reduce((a, n) => a + player(sim, n).score, 0) / names.length);
    expect(f.teams!.map(t => [t.name, t.score])).toEqual([['Kids', avg(['Ann', 'Ben'])], ['Adults', avg(['Cal'])]]);
  });

  it('random teams are balanced, including late joiners', () => {
    const sim = party();
    ctl(sim, { t: 'settings', patch: { teams: 'random' } });
    sim.join('Dee', 'adult');
    const sizes = [0, 1].map(t => sim.state.players.filter(p => p.team === t).length);
    expect(sizes).toEqual([2, 2]);
    expect(ctl(sim, { t: 'shuffleTeams' }).error).toBeNull();
  });

  it('players choose their team only in "players choose" mode', () => {
    const sim = party();
    expect(lobby(sim, pidOf(sim, 'Ann'), { t: 'team', team: 1 }).error).toMatch(/host picks/);
    ctl(sim, { t: 'settings', patch: { teams: 'choose' } });
    expect(lobby(sim, pidOf(sim, 'Ann'), { t: 'team', team: 1 }).ok).toBe(true);
    expect(player(sim, 'Ann').team).toBe(1);
    expect(views(sim.state, sim.now).host.teams.map((t: any) => t.name)).toEqual(['Red Team', 'Blue Team']);
  });

  it('teams off: no teams anywhere', () => {
    const sim = party();
    expect(views(sim.state, sim.now).host.teams).toBeNull();
    expect(sim.state.players.every(p => p.team === null)).toBe(true);
  });
});

describe('lobby questions', () => {
  it('each player gets a secret question; answers are kept and never shown to others', () => {
    const sim = party();
    const ann = sim.bots[0];
    // The first question is a number question (Guesstimate's room question); then free-text ones.
    expect(ann.view.view.question.num).toBeGreaterThan(0);
    expect(lobby(sim, ann.pid, { t: 'answer', text: ' 41 ' }).ok).toBe(true);
    expect(player(sim, 'Ann').answers[0]).toMatchObject({ a: '41', n: 41 });
    player(sim, 'Ann').answers = [];
    const q = ann.view.view.question;
    expect(q.num).toBeNull();
    expect(q.q).toMatch(/\?$/);
    expect(lobby(sim, ann.pid, { t: 'answer', text: '  Broccoli  ' }).ok).toBe(true);
    expect(player(sim, 'Ann').answers).toEqual([{ id: q.id, q: q.q, a: 'Broccoli' }]);
    expect(ann.view.view.question.id).not.toBe(q.id);
    expect(ann.view.view.answered).toBe(1);
    const everyoneElse = JSON.stringify([views(sim.state, sim.now).host, sim.bots[1].view, sim.bots[2].view]);
    expect(everyoneElse).not.toContain('Broccoli');
    expect(views(sim.state, sim.now).host.view.answered[ann.pid]).toBe(1);
  });

  it('skip gives a different question; answers stop at the cap', () => {
    const sim = party();
    const ann = sim.bots[0];
    const q1 = ann.view.view.question.id;
    lobby(sim, ann.pid, { t: 'skipQ' });
    expect(ann.view.view.question.id).not.toBe(q1);
    expect(lobby(sim, ann.pid, { t: 'answer', text: '   ' }).error).toBeTruthy();
    for (let i = 0; i < MAX_LOBBY_ANSWERS; i++) lobby(sim, ann.pid, { t: 'answer', text: ann.view.view.question.num ? String(i) : 'a' + i });
    expect(ann.view.view.question).toBeNull();
    expect(player(sim, 'Ann').answers).toHaveLength(MAX_LOBBY_ANSWERS);
  });

  it('production rooms ask no unapproved lobby questions', () => {
    let s = createRoom({ code: 'PROD', hostToken: 't', seed: 1, drafts: false, now: 0 });
    s = reduce(s, { t: 'join', now: 0, conn: 'c1', data: { name: 'Ann' } }).state;
    expect(s.players[0].lobbyQ).toBeNull();
  });
});

describe('custom content', () => {
  it('host and players add facts, jokes, words and prompts; duplicates and junk are refused', () => {
    const sim = party();
    expect(ctl(sim, { t: 'custom', kind: 'fact', text: 'Grandma has 3 cats' }).error).toBeNull();
    expect(ctl(sim, { t: 'custom', kind: 'fact', text: 'grandma has 3 CATS' }).error).toMatch(/already/);
    expect(ctl(sim, { t: 'custom', kind: 'spell', text: 'x' }).error).toBeTruthy();
    expect(lobby(sim, pidOf(sim, 'Ben'), { t: 'custom', kind: 'word', text: 'Pancake tower' }).ok).toBe(true);
    expect(sim.state.custom.map(c => [c.kind, c.text, c.by])).toEqual([['fact', 'Grandma has 3 cats', 'host'], ['word', 'Pancake tower', 'player']]);
    expect(views(sim.state, sim.now).host.custom).toHaveLength(2);
    expect(JSON.stringify(sim.bots[0].view)).not.toContain('Grandma');
    const id = sim.state.custom[0].id;
    ctl(sim, { t: 'custom', remove: id });
    expect(sim.state.custom).toHaveLength(1);
  });

  it('phones cannot use the TV-only custom control', () => {
    const sim = party();
    const r = sim.send({ t: 'control', now: sim.now, by: { role: 'player', pid: pidOf(sim, 'Ann') }, msg: { t: 'custom', remove: 'x' } });
    expect((r.reply as any).error).toMatch(/Only the TV/);
  });
});

describe('reactions', () => {
  it('a fixed emoji set floats on the TV, rate-limited per player', () => {
    const sim = party();
    const ann = pidOf(sim, 'Ann');
    const send = (e: unknown) => sim.send({ t: 'react', now: sim.now, pid: ann, msg: { e } });
    let r = send(0);
    expect(r.effects).toEqual([{ t: 'toHost', evt: 'reaction', data: { e: REACTIONS[0], player: expect.objectContaining({ name: 'Ann' }) } }]);
    expect([r.broadcast, r.persist]).toEqual([false, 'none']);
    expect(send(1).effects).toEqual([]); // too soon
    sim.now += 700;
    expect(send(99).effects).toEqual([]); // not in the set
    expect(send('<b>').effects).toEqual([]);
    expect(send(2).effects).toHaveLength(1);
  });
});

describe('awards', () => {
  it('every game ends with awards from its own list, won by real players', () => {
    for (const key of Object.keys(AWARDS)) {
      const sim = party();
      play(sim, key);
      const f = sim.state.final!;
      const titles = AWARDS[key].map(a => a.title);
      for (const a of f.awards) {
        expect(titles).toContain(a.title);
        expect(f.board.map(p => p.id)).toContain(a.player.id);
      }
      // The phone of a winner lists its titles.
      for (const b of sim.bots) {
        const mine = f.awards.filter(a => a.player.id === b.pid).map(a => a.title);
        expect(b.view.view.awards.map((a: any) => a.title)).toEqual(mine);
      }
    }
  });

  it('min/max stats pick the right winner (ties go to the higher score)', () => {
    const sim = party();
    play(sim, 'bible-trivia');
    const st = sim.state.stats;
    const f = sim.state.final!;
    const fast = f.awards.find(a => a.title === 'Swift as an Eagle');
    const withFast = f.board.filter(p => st[p.id]?.fastMs !== undefined);
    if (withFast.length) {
      const best = Math.min(...withFast.map(p => st[p.id].fastMs));
      expect(fast!.player.id).toBe(withFast.find(p => st[p.id].fastMs === best)!.id);
    } else expect(fast).toBeUndefined();
    const wise = f.awards.find(a => a.title === "Solomon's Wisdom");
    const most = Math.max(0, ...f.board.map(p => st[p.id]?.correct || 0));
    if (most) expect(wise!.player.id).toBe(f.board.find(p => (st[p.id]?.correct || 0) === most)!.id);
  });

  it('stats reset each game', () => {
    const sim = party();
    play(sim, 'guesstimate');
    ctl(sim, { t: 'lobby' });
    ctl(sim, { t: 'start', game: 'mystery-box' });
    expect(sim.state.stats).toEqual({});
  });
});

describe('avatars', () => {
  it('players pick one of 16 avatar slots; old clients sending an emoji still work', () => {
    const sim = new Sim(3);
    let r = sim.send({ t: 'join', now: sim.now, conn: 'a', data: { name: 'Ann', avatar: 5 } });
    expect(sim.state.players[0]).toMatchObject({ avatar: 5, emoji: AVATAR_GLYPHS[5] });
    r = sim.send({ t: 'join', now: sim.now, conn: 'b', data: { name: 'Bob', emoji: AVATAR_GLYPHS[9] } });
    expect(sim.state.players[1].avatar).toBe(9);
    sim.send({ t: 'join', now: sim.now, conn: 'c', data: { name: 'Cy', avatar: 99 } });
    expect(sim.state.players[2].avatar).toBe(0);
    expect((r.reply as any).ok).toBe(true);
    expect(views(sim.state, sim.now).host.players[0].avatar).toBe(5);
  });
});

describe('rooms saved by Phase 1', () => {
  it('upgrade in place with default settings', () => {
    const v1: any = {
      v: 1, code: 'OLDR', hostToken: 't', seed: 1, speed: 1, drafts: true, state: 'lobby', gameKey: null, game: null, final: null, timers: [],
      leaderId: 'p1', lastActive: 0, hostConnected: false, totals: {}, blobs: {},
      players: [{ id: 'p1', name: 'Ann', emoji: AVATAR_GLYPHS[3], color: '#fff', age: 'kid', score: 0, connected: true, conn: 'c1' }],
    };
    const r: RoomState = upgradeRoom(v1);
    expect(r.v).toBe(2);
    expect(r.settings.teams).toBe('off');
    expect(r.players[0]).toMatchObject({ avatar: 3, team: null, answers: [] });
    const ev: RoomEvent = { t: 'control', now: 1, by: HOST, msg: { t: 'start', game: 'guesstimate' } };
    expect((reduce(r, ev).reply as any).error).toBeNull();
  });
});
