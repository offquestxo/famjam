// Port of test/bots.js: a TV + 3 bot phones play all 13 games against wrangler dev
// with fast timers. Same bot behaviour, same report format.
import { type Server, createRoom, host as mkHost, player, wait, until } from './harness.ts';

const rnd = <T>(a: T[]) => a[Math.floor(Math.random() * a.length)];

export async function botsSuite(s: Server): Promise<string[]> {
  const games = await (await fetch(s.url + '/api/games')).json();
  const room = await createRoom(s);
  const tv = mkHost(s, room);
  const seen: Record<string, number> = {};
  let sketchWord: string | null = null;
  tv.on('view', v => { seen[v.view.type + ':' + (v.view.phase || '')] = 1; });
  tv.on('kartIn', m => { if (m.s && m.s.gas === true && m.s.steer === 1) seen.kartInput = 1; });
  tv.on('sketch', () => { seen.sketchStroke = 1; });
  tv.on('doodles', () => { seen.doodles = 1; });
  await until(() => !!tv.view, 5000);

  const bots: { name: string; p: ReturnType<typeof player>; acted: string }[] = [];
  for (const [name, age] of [['Ann', 'kid'], ['Ben', 'teen'], ['Cal', 'adult']]) {
    const p = player(s, room.code, { name, age });
    const bot = { name, p, acted: '' };
    p.c.on('view', () => act(bot));
    await p.joined;
    bots.push(bot);
  }

  function act(bot: typeof bots[number]) {
    const view = bot.p.c.view; const v = view.view; const c = bot.p.c;
    const key = [view.gameKey, v.type, v.phase, v.round, v.qn, v.role].join('|');
    if (bot.acted === key) return; // once per phase
    const go = (fn: () => void, d = 5) => { bot.acted = key; setTimeout(fn, d + Math.random() * 20); };
    switch (v.type) {
      case 'quiz': if (v.phase === 'question' && v.chosen == null) go(() => c.send('act', { t: 'answer', choice: Math.floor(Math.random() * v.options.length) })); break;
      case 'trivia':
        if (v.phase === 'vote' && !v.myVote) go(() => c.send('act', { t: 'vote', cat: rnd<any>(v.choices).id }));
        else if (v.phase === 'confidence' && v.stake == null) go(() => c.send('act', { t: 'confidence', n: Math.floor(Math.random() * v.max) }));
        else if (v.phase === 'question' && v.chosen == null && !v.sitOut && !v.waiting) {
          const ok = v.options.map((_: unknown, i: number) => i).filter((i: number) => !v.hidden.includes(i));
          go(() => c.send('act', { t: 'answer', choice: rnd<number>(ok) }));
        }
        break;
      case 'decoy':
        if (v.phase === 'write' && !v.submitted && !v.sitOut) go(() => c.send('act', { t: 'write', text: 'zzdecoy ' + bot.name + v.round }));
        if (v.phase === 'vote' && !v.voted && v.options.length) go(() => c.send('act', { t: 'vote', id: rnd<any>(v.options).id }));
        break;
      case 'doodle':
        if (v.phase === 'draw' && !v.submitted) go(() => c.send('act', { t: 'submit', strokes: [{ id: bot.name, c: '#111', w: 4, p: [[0.1, 0.2], [0.6, 0.7]] }] }));
        if (v.phase === 'write' && v.writer) go(() => c.send('act', { t: 'prompt', text: 'A happy tree' }));
        if (v.phase === 'vote' && v.left.length) { const ch = v.choices.filter((x: any) => !x.mine); if (ch.length) for (const cat of v.left) go(() => c.send('act', { t: 'vote', cat, pid: rnd<any>(ch).pid })); }
        break;
      case 'sketch':
        if (v.phase === 'pick' && v.offers) go(() => c.send('act', { t: 'pick', i: 1 }));
        if (v.phase === 'draw' && v.role === 'drawer') { sketchWord = v.word; go(() => c.send('fast', { t: 'stroke', s: { id: 'a', c: '#000', w: 4, p: [[0.1, 0.1], [0.5, 0.5]] } })); }
        if (v.phase === 'draw' && v.role === 'guesser' && !v.correct) go(() => { c.send('act', { t: 'guess', text: 'wronggg' }); setTimeout(() => sketchWord && c.send('act', { t: 'guess', text: sketchWord }), 30); }, 40);
        break;
      case 'timeline': if (v.phase === 'order' && !v.submitted) go(() => c.send('act', { t: 'order', ids: v.items.map((x: any) => x.id).sort(() => Math.random() - 0.5), lock: Math.random() < 0.3 })); break;
      case 'mostlikely':
        if ((v.phase === 'vote' || v.phase === 'runoff') && !v.voted) go(() => c.send('act', { t: 'vote', pid: rnd<any>(v.choices).id, predict: v.phase === 'vote' ? Math.floor(Math.random() * (v.maxPredict + 1)) : undefined }));
        if (v.phase === 'wrote' && !v.author && !v.voted && v.choices.length) go(() => c.send('act', { t: 'wrote', pid: rnd<any>(v.choices).id }));
        break;
      case 'verse':
        if (v.phase === 'stake' && v.stake == null) go(() => c.send('act', { t: 'stake', n: Math.floor(Math.random() * (v.max + 1)) }));
        else if (v.phase === 'question' && !v.waiting && v.books) go(() => c.send('act', { t: 'book', choice: Math.floor(Math.random() * v.books.length) }));
        else if (v.phase === 'question' && !v.waiting && !v.answered) go(() => c.send('act', v.tiles ? { t: 'tiles', order: v.tiles.map((_: unknown, i: number) => i) } : { t: 'answer', choice: Math.floor(Math.random() * v.options.length) }));
        break;
      case 'whosaid':
        if (v.phase === 'stake' && v.stake == null) go(() => c.send('act', { t: 'stake', n: Math.floor(Math.random() * (v.max + 1)) }));
        else if (v.phase === 'question' && !v.waiting && !v.answered) {
          const ok = v.options.map((_: unknown, i: number) => i).filter((i: number) => !v.hidden.includes(i));
          go(() => c.send('act', { t: 'answer', choice: rnd<number>(ok) }));
        }
        break;
      case 'guesstimate':
        if (v.phase === 'stake' && v.stake == null) go(() => c.send('act', { t: 'stake', n: Math.floor(Math.random() * (v.max + 1)) }));
        else if (v.phase === 'guess' && v.guess == null) { const n = Math.floor(Math.random() * 3000); go(() => c.send('act', { t: 'guess', n: String(n), hi: v.kind === 'range' ? String(n + 400) : undefined })); }
        break;
      case 'kart': go(() => c.send('fast', { t: 'in', s: { steer: 1, gas: true, brake: false, use: 1 } })); break;
    }
  }

  const report: string[] = [];
  for (const g of games) {
    sketchWord = null;
    const err = await tv.request('control', { t: 'start', game: g.key });
    if (err && err.error) { report.push(`FAIL ${g.key}: ${err.error}`); continue; }
    const t0 = Date.now();
    if (g.key === 'party-kart') {
      await wait(300);
      // TV → phones relay: each phone gets only its own held item, plus everyone's mini-map dots.
      const got: Record<string, any> = {};
      for (const b of bots) b.p.c.on('kart', d => { got[b.name] = d; });
      const me: Record<string, unknown> = {};
      bots.forEach((b, i) => { me[b.p.c.pid] = { place: i + 1, n: 4, lap: 1, laps: 3, item: ['banana', 'shot', null][i], ev: i === 0 ? ['hit'] : [] }; });
      tv.send('hostfast', { t: 'tick', phase: 'race', go: 5, me, map: bots.map((b, i) => [b.p.c.pid, i * 10, 0, '#fff']) });
      await until(() => Object.keys(got).length === 3, 2000);
      const relayOk = got.Ann?.item === 'banana' && got.Ben?.item === 'shot' && got.Cal?.item === null && got.Ann?.ev?.[0] === 'hit' && got.Cal?.map?.length === 3 && !('me' in (got.Ann || {}));
      if (relayOk) seen.kartRelay = 1; else report.push('FAIL party-kart relay: ' + JSON.stringify(got).slice(0, 200));
      tv.send('hostact', { t: 'kartDone', order: ['cpu-1', ...bots.map(b => b.p.c.pid).reverse()], stats: { [bots[0].p.c.pid]: { hits: 2, climb: 3 } } });
    }
    await until(() => tv.view.view.type === 'final', 60000, 50);
    if (tv.view.view.type !== 'final') {
      report.push(`FAIL ${g.key}: timed out in ${JSON.stringify(tv.view.view).slice(0, 200)}`);
      await tv.request('control', { t: 'lobby' }); await wait(200); continue;
    }
    const board = tv.view.view.board.map((p: any) => `${p.name}:${p.score}`).join(' ');
    // Phones get their final view in the same broadcast as the TV; allow for delivery.
    const allFinal = await until(() => bots.every(b => b.p.c.view.view.type === 'final'), 2000);
    report.push(`${allFinal ? 'OK  ' : 'FAIL'} ${g.key.padEnd(15)} ${((Date.now() - t0) / 1000).toFixed(1)}s  ${board}`);
    await tv.request('control', { t: 'lobby' });
    await wait(150);
  }
  report.push('host saw: ' + Object.keys(seen).sort().join(', '));
  for (const b of bots) b.p.c.close();
  tv.close();
  return report;
}
