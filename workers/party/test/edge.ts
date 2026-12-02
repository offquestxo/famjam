// Port of test/edge.js plus host checks: duplicate names, bad codes, truth rejection,
// rejoin keeps the same player, host reclaims with its token, wrong token is refused.
import { type Server, Client, createRoom, host as mkHost, player, wait, until } from './harness.ts';
import { LIBRARY } from '@famjam/content';

export async function edgeSuite(s: Server): Promise<[string, boolean][]> {
  const out: [string, boolean][] = [];
  const check = (name: string, ok: boolean) => out.push([name, ok]);

  const room = await createRoom(s);
  const tv = mkHost(s, room);
  await until(() => !!tv.view, 5000);

  const a = player(s, room.code, { name: 'Ann', age: 'kid' });
  const ra = await a.joined;
  const b = player(s, room.code, { name: 'Bob', age: 'adult' });
  await b.joined;
  const dup = player(s, room.code, { name: 'ann', age: 'adult' });
  check('duplicate name rejected', !!(await dup.joined).error);
  dup.c.close();

  const bad = await (await fetch(s.url + '/api/rooms/ZZZZ')).json();
  check('bad code rejected (lookup)', bad.exists === false);
  const badWs = new Client(s.host, 'ZZZZ', { role: 'player' });
  const err = await new Promise<any>(r => badWs.on('roomError', r));
  check('bad code rejected (socket): ' + err.error, err.code === 'no-room');
  badWs.close();

  const thief = new Client(s.host, room.code, { role: 'host', token: 'not-the-token' });
  const terr = await new Promise<any>(r => thief.on('roomError', r));
  check('wrong host token refused', terr.code === 'bad-token');
  thief.close();

  // Party leader (first player) starts a game from their phone.
  const started = await a.c.request('control', { t: 'start', game: 'mystery-box' });
  check('leader can start a game', !started.error);
  await until(() => a.c.view?.view?.phase === 'write', 8000);
  const prompt = a.c.view.view.prompt;
  const truth = LIBRARY.mysteryBox.find(x => x.payload.q === prompt)!.payload.a;
  a.c.send('act', { t: 'write', text: '  ' + truth.toUpperCase() + '!' });
  await until(() => a.c.view.view.knew === true, 2000);
  check('typed truth counts as knowing it (then write a decoy)', a.c.view.view.knew === true && a.c.view.view.submitted === null);

  // Refresh: drop and rejoin with the same player id mid-game.
  a.c.close();
  await until(() => tv.view.players.find((p: any) => p.id === ra.pid)?.connected === false, 3000);
  const a2 = player(s, room.code, { name: 'Ann', age: 'kid' });
  a2.c.pid = ra.pid;
  const r2 = await a2.joined;
  await until(() => a2.c.view?.view?.type === 'decoy', 3000);
  check('rejoined with same id mid-game', r2.pid === ra.pid && a2.c.view.view.phase === 'write' && tv.view.players.length === 2);

  // TV refresh: a new connection with the saved token takes the same room back.
  tv.close();
  await wait(300);
  const tv2 = mkHost(s, room);
  await until(() => !!tv2.view, 3000);
  check('host reclaims room with token', tv2.view?.code === room.code && tv2.view.view.type === 'decoy');

  // Phase 2 shared systems over the wire (back in the lobby).
  await tv2.request('control', { t: 'lobby' });
  await until(() => b.c.view?.view?.type === 'lobby', 3000);
  const games = await (await fetch(s.url + '/api/games')).json();
  check('game list carries packs', games.every((g: any) => Array.isArray(g.packs)) && games.find((g: any) => g.key === 'mystery-box').packs.includes('sample'));
  const q = b.c.view.view.question;
  // The first lobby question may be a number question (Guesstimate's room question).
  const text = q?.num ? '7' : 'Pizza';
  const ans = await b.c.request('lobby', { t: 'answer', text });
  await until(() => tv2.view.view.answered?.[b.c.pid!] === 1, 3000);
  check('lobby question answered', !!q && ans.ok === true && tv2.view.view.answered[b.c.pid!] === 1 && !JSON.stringify(tv2.view).includes(text === 'Pizza' ? 'Pizza' : '"a":"7"'));
  let reaction: any = null;
  tv2.on('reaction', d => { reaction = d; });
  b.c.send('react', { e: 1 });
  await until(() => !!reaction, 3000);
  check('reaction reaches the TV', reaction?.e === '😂' && reaction.player.name === 'Bob');
  let memory: any = null;
  tv2.on('memory', d => { memory = d; });
  const set = await tv2.request('control', { t: 'settings', patch: { teams: 'age', units: 'metric' } });
  await until(() => !!memory && tv2.view.teams?.length === 2, 3000);
  check('settings change: teams formed and the TV is told to save', !set.error && memory.settings.units === 'metric' && b.c.view.me.team === 1);
  const fromPhone = await b.c.request('lobby', { t: 'custom', kind: 'joke', text: 'The great pancake incident' });
  await until(() => tv2.view.custom?.length === 1, 3000);
  check('phone adds family content', fromPhone.ok === true && tv2.view.custom[0].by === 'player');
  const denied = await b.c.request('control', { t: 'settings', patch: { units: 'imperial' } });
  check('phones cannot change settings', /Only the TV/.test(denied.error || ''));

  // Kick: player is removed and told so.
  let kicked = false;
  b.c.on('kicked', () => { kicked = true; });
  await tv2.request('control', { t: 'kick', pid: b.c.pid });
  // The phone hears 'kicked' before the TV's player list updates: wait for both.
  await until(() => kicked && !tv2.view.players.some((p: any) => p.id === b.c.pid), 3000);
  check('host can kick a player', kicked && !tv2.view.players.some((p: any) => p.id === b.c.pid));

  for (const c of [a2.c, b.c, tv2]) c.close();
  return out;
}
