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
  await until(() => a.c.view.view.rejected === true, 2000);
  check('truth rejected', a.c.view.view.rejected === true && a.c.view.view.submitted === null);

  // Refresh: drop and rejoin with the same player id mid-game.
  a.c.close();
  await until(() => tv.view.players.find((p: any) => p.id === ra.pid)?.connected === false, 3000);
  const a2 = player(s, room.code, { name: 'Ann', age: 'kid' });
  a2.c.pid = ra.pid;
  const r2 = await a2.joined;
  await until(() => a2.c.view?.view?.type === 'bluff', 3000);
  check('rejoined with same id mid-game', r2.pid === ra.pid && a2.c.view.view.phase === 'write' && tv.view.players.length === 2);

  // TV refresh: a new connection with the saved token takes the same room back.
  tv.close();
  await wait(300);
  const tv2 = mkHost(s, room);
  await until(() => !!tv2.view, 3000);
  check('host reclaims room with token', tv2.view?.code === room.code && tv2.view.view.type === 'bluff');

  // Kick: player is removed and told so.
  let kicked = false;
  b.c.on('kicked', () => { kicked = true; });
  await tv2.request('control', { t: 'kick', pid: b.c.pid });
  await until(() => kicked, 2000);
  check('host can kick a player', kicked && !tv2.view.players.some((p: any) => p.id === b.c.pid));

  for (const c of [a2.c, b.c, tv2]) c.close();
  return out;
}
