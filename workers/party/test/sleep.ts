// Phase 1 acceptance: a game survives the room going to sleep mid-round.
//
// We kill the whole wrangler dev process (npx -> wrangler -> workerd) in the middle
// of a question. That wipes every byte of memory, which is strictly harsher than
// Durable Object hibernation (where sockets stay open and memory is dropped). Then
// we start it again on the same storage and check:
//   1. the TV and phones reconnect by themselves and land in the same room,
//   2. the same question is still up, with the answers given before the sleep,
//   3. the last answer completes the question with everyone's points intact,
//   4. kill again during the reveal: the saved deadline (DO alarm) still moves the
//      game on to the next question with nobody touching anything.
import { type Server, startServer, createRoom, host as mkHost, player, until, cleanup } from './harness.ts';

export async function sleepSuite(port: number): Promise<[string, boolean][]> {
  const out: [string, boolean][] = [];
  const check = (name: string, ok: boolean, detail = '') => { out.push([name + (detail && !ok ? ` (${detail})` : ''), ok]); };
  // SPEED 2: question 40 s, reveal 14 s, so a restart (several seconds) fits inside a phase.
  let s: Server = await startServer({ port, speed: 2 });
  const persist = s.persist;
  try {
    const room = await createRoom(s);
    const tv = mkHost(s, room);
    await until(() => !!tv.view, 5000);
    const phones = [['Ann', 'kid'], ['Ben', 'teen'], ['Cal', 'adult']].map(([name, age]) => player(s, room.code, { name, age }));
    await Promise.all(phones.map(p => p.joined));
    const [ann, ben, cal] = phones.map(p => p.c);

    await tv.request('control', { t: 'start', game: 'family-trivia' });
    // Trivia opens with a category vote: everyone takes the first choice.
    await until(() => ['vote', 'question'].includes(tv.view.view.phase), 15000);
    if (tv.view.view.phase === 'vote') for (const c of [ann, ben, cal]) { await until(() => !!c.view?.view?.choices, 3000); c.send('act', { t: 'vote', cat: c.view.view.choices[0].id }); }
    await until(() => tv.view.view.phase === 'question', 15000);
    ann.send('act', { t: 'answer', choice: 0 });
    ben.send('act', { t: 'answer', choice: 1 });
    await until(() => tv.view.view.answered === 2, 3000);
    const before = { round: tv.view.view.qn, qs: tv.view.view.cards.map((c: any) => c.q), endsAt: tv.view.view.endsAt, ann: ann.view.view.chosen, ben: ben.view.view.chosen };
    check('2 of 3 answered before sleep', tv.view.view.answered === 2 && before.ann === 0 && before.ben === 1);

    // ---- sleep 1: mid-question ----
    await s.stop();
    const down = await fetch(s.url + '/healthz').then(() => false, () => true);
    check('server process really gone (memory wiped)', down);
    const viewsAtSleep = [tv, ann, ben, cal].map(c => c.views);
    s = await startServer({ port, speed: 2, persist });
    const back = await until(() => [tv, ann, ben, cal].every((c, i) => c.views > viewsAtSleep[i]), 30000);
    check('TV and all phones reconnected on their own', back);
    const v = tv.view.view;
    check('same room code after wake', tv.view.code === room.code);
    check('same question still up', v.type === 'trivia' && v.phase === 'question' && v.qn === before.round && JSON.stringify(v.cards?.map((c: any) => c.q)) === JSON.stringify(before.qs),
      `${v.type}/${v.phase}/question ${v.qn}`);
    check('answers from before the sleep kept', v.answered === 2 && ann.view.view.chosen === 0 && ben.view.view.chosen === 1);
    check('deadline unchanged', v.endsAt === before.endsAt);
    check('same players, same ids', tv.view.players.length === 3 && phones.every(p => tv.view.players.some((x: any) => x.id === p.c.pid && x.connected)));

    cal.send('act', { t: 'answer', choice: 0 });
    await until(() => tv.view.view.phase === 'reveal', 3000);
    const rv = tv.view.view;
    const results = Object.fromEntries(rv.results.map((r: any) => [r.name, r]));
    check('last answer completes the question', rv.phase === 'reveal' && ['Ann', 'Ben', 'Cal'].every(n => results[n]?.answered));
    check('scores add up after wake', rv.board.every((p: any) => p.score === results[p.name].gained));
    const revealEnds = rv.endsAt;

    // ---- sleep 2: during the reveal; only the stored alarm can move the game on ----
    await s.stop();
    s = await startServer({ port, speed: 2, persist });
    const moved = await until(() => tv.view?.view?.qn === before.round + 1 && tv.view.view.phase === 'question', 40000, 100);
    check('alarm survives sleep: next question starts by itself', moved, `${tv.view?.view?.phase} question ${tv.view?.view?.qn}`);
    check('next question not before its deadline', tv.view.serverNow >= revealEnds);

    await tv.request('control', { t: 'end' });
    await until(() => tv.view.view.type === 'final', 5000);
    check('game finishes normally', tv.view.view.type === 'final' && tv.view.view.board.length === 3);
    for (const c of [tv, ann, ben, cal]) c.close();
  } catch (e) {
    check('suite ran to the end', false, String(e));
  } finally {
    await s.stop();
    cleanup(persist);
  }
  return out;
}
