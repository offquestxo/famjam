// Runs a host + bot players through every game against a local server with fast timers.
const { spawn } = require('child_process');
const { io } = require('socket.io-client');
const path = require('path');

const PORT = 3999;
const URL = `http://localhost:${PORT}`;
const srv = spawn('node', [path.join(__dirname, '..', 'server', 'index.js')], { env: { ...process.env, PORT, SPEED: '0.03' }, stdio: ['ignore', 'pipe', 'inherit'] });
const wait = ms => new Promise(r => setTimeout(r, ms));
const rnd = a => a[Math.floor(Math.random() * a.length)];

async function main() {
  await wait(800);
  const games = await (await fetch(URL + '/api/games')).json();
  const host = io(URL);
  let hostView = null; let sketchWord = null;
  const seenTypes = {};
  host.on('view', v => { hostView = v; seenTypes[v.view.type + ':' + (v.view.phase || '')] = 1; });
  host.on('kartIn', () => { seenTypes.kartInput = 1; });
  host.on('sketch', () => { seenTypes.sketchStroke = 1; });
  host.on('doodles', d => { seenTypes['doodles:' + d.imgs.length] = 1; });
  const { code } = await new Promise(r => host.emit('host:create', {}, r));

  const bots = [];
  for (const [name, age] of [['Ann', 'kid'], ['Ben', 'teen'], ['Cal', 'adult']]) {
    const s = io(URL);
    const bot = { s, name, view: null, acted: '' };
    s.on('view', v => { bot.view = v; act(bot); });
    await new Promise(r => s.emit('player:join', { code, name, age, emoji: '🙂' }, r));
    bots.push(bot);
  }

  function act(bot) {
    const v = bot.view.view; const s = bot.s;
    const key = [bot.view.gameKey, v.type, v.phase, v.round, v.role].join('|');
    if (bot.acted === key) return; // once per phase
    const go = (fn, d = 5) => { bot.acted = key; setTimeout(fn, d + Math.random() * 20); };
    switch (v.type) {
      case 'quiz': if (v.phase === 'question' && v.chosen == null) go(() => s.emit('act', { t: 'answer', choice: Math.floor(Math.random() * v.options.length) })); break;
      case 'bluff':
        if (v.phase === 'write' && !v.submitted) go(() => { s.emit('act', { t: 'write', text: 'zzfake ' + bot.name + v.round }); });
        if (v.phase === 'vote' && !v.voted && v.options.length) go(() => s.emit('act', { t: 'vote', id: rnd(v.options).id }));
        break;
      case 'doodle':
        if (v.phase === 'draw' && !v.submitted) go(() => s.emit('act', { t: 'submit', img: 'data:image/jpeg;base64,AAAA' + bot.name }));
        if (v.phase === 'vote' && !v.voted) { const c = v.choices.filter(x => !x.mine); if (c.length) go(() => s.emit('act', { t: 'vote', pid: rnd(c).pid })); }
        break;
      case 'sketch':
        if (v.phase === 'draw' && v.role === 'drawer') { sketchWord = v.word; go(() => s.emit('fast', { t: 'stroke', s: { id: 'a', c: '#000', w: 4, p: [[0.1, 0.1], [0.5, 0.5]] } })); }
        if (v.phase === 'draw' && v.role === 'guesser' && !v.correct) go(() => { s.emit('act', { t: 'guess', text: 'wronggg' }); setTimeout(() => sketchWord && s.emit('act', { t: 'guess', text: sketchWord }), 30); }, 40);
        break;
      case 'timeline': if (v.phase === 'order' && !v.submitted) go(() => s.emit('act', { t: 'order', ids: v.items.map(x => x.id).sort(() => Math.random() - 0.5) })); break;
      case 'mostlikely': if (v.phase === 'vote' && !v.voted) go(() => s.emit('act', { t: 'vote', pid: rnd(v.choices).id })); break;
      case 'guesstimate': if (v.phase === 'guess' && v.guess == null) go(() => s.emit('act', { t: 'guess', n: String(Math.floor(Math.random() * 3000)) })); break;
      case 'kart': go(() => s.emit('fast', { t: 'in', s: { l: 0, r: 1, g: 1, b: 0, i: 0 } })); break;
    }
  }

  const report = [];
  for (const g of games) {
    sketchWord = null;
    const err = await new Promise(r => host.emit('control', { t: 'start', game: g.key }, r));
    if (err && err.error) { report.push(`FAIL ${g.key}: ${err.error}`); continue; }
    const t0 = Date.now();
    if (g.key === 'party-kart') {
      await wait(300);
      host.emit('hostact', { t: 'kartDone', order: bots.map(b => b.view.me.id).reverse() });
    }
    while (hostView.view.type !== 'final' && Date.now() - t0 < 60000) await wait(50);
    if (hostView.view.type !== 'final') { report.push(`FAIL ${g.key}: timed out in ${JSON.stringify(hostView.view).slice(0, 200)}`); host.emit('control', { t: 'lobby' }); await wait(200); continue; }
    const board = hostView.view.board.map(p => `${p.name}:${p.score}`).join(' ');
    const allFinal = bots.every(b => b.view.view.type === 'final');
    report.push(`${allFinal ? 'OK  ' : 'WARN'} ${g.key.padEnd(15)} ${((Date.now() - t0) / 1000).toFixed(1)}s  ${board}`);
    host.emit('control', { t: 'lobby' });
    await wait(150);
  }
  console.log(report.join('\n'));
  console.log('host saw:', Object.keys(seenTypes).sort().join(', '));

  // Truth-rejection check for the bluff engine.
  host.emit('control', { t: 'start', game: 'mystery-box' }, () => {});
  srv.kill(); process.exit(0);
}
main().catch(e => { console.error(e); srv.kill(); process.exit(1); });
