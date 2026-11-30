const { spawn } = require('child_process'); const { io } = require('socket.io-client');
const srv = spawn('node', ['server/index.js'], { env: { ...process.env, PORT: 3998, SPEED: '1' } });
const U = 'http://localhost:3998', w = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  await w(700);
  const host = io(U); let hv; host.on('view', v => hv = v);
  const { code } = await new Promise(r => host.emit('host:create', {}, r));
  const a = io(U), b = io(U); let av; a.on('view', v => av = v);
  const ra = await new Promise(r => a.emit('player:join', { code, name: 'Ann' }, r));
  await new Promise(r => b.emit('player:join', { code, name: 'Bob' }, r));
  const dup = await new Promise(r => io(U).emit('player:join', { code, name: 'ann' }, r));
  console.log('duplicate name rejected:', !!dup.error);
  const bad = await new Promise(r => io(U).emit('player:join', { code: 'ZZZZ', name: 'X' }, r));
  console.log('bad code rejected:', bad.error);
  // Leader (first player) starts a game from their phone
  a.emit('control', { t: 'start', game: 'mystery-box' }, () => {});
  await w(4300);
  // write the truth -> rejected
  const prompt = av.view.prompt;
  const truths = require('../server/content/family').bluff; const t = truths.find(x => x.q === prompt).a;
  a.emit('act', { t: 'write', text: '  ' + t.toUpperCase() + '!' }); await w(200);
  console.log('truth rejected:', av.view.rejected === true, '| submitted:', av.view.submitted);
  // refresh: drop and rejoin with same pid mid-game
  a.disconnect(); await w(200);
  const a2 = io(U); let av2; a2.on('view', v => av2 = v);
  const r2 = await new Promise(r => a2.emit('player:join', { code, name: 'Ann', pid: ra.pid }, r));
  await w(200);
  console.log('rejoined same id:', r2.pid === ra.pid, '| view:', av2.view.type, av2.view.phase, '| players:', hv.players.length);
  srv.kill(); process.exit(0);
})();
