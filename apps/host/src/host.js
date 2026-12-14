// Host (TV) game screens (legacy, embedded until each game's own phase rebuilds it).
// The React shell (src/App.tsx) owns the lobby, settings and final screens and shows
// this one only while a game is running.
import { startKart } from './kart3d.ts';
import { startBalloonPop } from './balloon3d.ts';
import { BODIES, TRACK_DEFS } from '@famjam/kart';

(function () {
  const { esc, avatar, timerHtml } = FJ;
  const socket = FJ.socket; // shared with the React shell (see setup.ts)
  const $main = document.getElementById('main');
  const $header = document.getElementById('header');
  const $footer = document.getElementById('footer');
  let state = null;
  let lastKey = '', lastPlayers = 0;
  let sketch = { canvas: null, round: -1, strokes: [] };
  let doodles = { round: -1, imgs: {} };
  let wall = {};
  let race = null;

  socket.on('view', v => {
    FJ.offset = v.serverNow - Date.now();
    const prev = state; state = v;
    // Drawings are kept per round number; a new game starts at round 1 again, so forget them between games.
    if (v.state !== 'game') { sketch = { canvas: null, round: -1, strokes: [] }; doodles = { round: -1, imgs: {} }; }
    // Sound cues on phase changes.
    const key = [v.state, v.view.type, v.view.phase, v.view.round].join('|');
    if (key !== lastKey) {
      if (v.view.phase === 'reveal') FJ.sfx('ding');
      else if (v.view.type === 'final') FJ.sfx('win');
      else if (prev && v.view.phase && v.view.phase !== 'intro') FJ.sfx('go');
      lastKey = key;
    }
    if (v.players.length > lastPlayers && v.state === 'lobby') FJ.sfx('join');
    lastPlayers = v.players.length;
    // TONIGHT-ONLY: the startup music (host.html) fades out when a game starts.
    if (v.state === 'game' && window.fjStartupSong && !window.fjStartupSong.fading) {
      const a = window.fjStartupSong; a.fading = true;
      const t = setInterval(() => { a.volume = Math.max(0, a.volume - 0.08); if (a.volume <= 0) { a.pause(); clearInterval(t); } }, 100);
    }
    render();
  });
  // Drawings arrive one per message; merge those for the same round.
  socket.on('doodles', d => { if (d.round !== doodles.round) doodles = { round: d.round, imgs: {} }; for (const x of d.imgs) doodles.imgs[x.pid] = x.strokes; render(); });
  socket.on('sketchSync', d => { sketch.round = d.round; sketch.strokes = d.strokes.slice(); if (sketch.stopLapse) sketch.stopLapse(); redrawSketch(); });
  // Bible Sketch story wall: drawings arrive one per message.
  socket.on('sketchWall', d => { if (d.reset) { wall = {}; return; } wall[d.i] = d.strokes; paintWall(); });
  socket.on('sketch', m => {
    if (m.t === 'clear') { sketch.strokes = []; redrawSketch(); return; }
    if (m.t === 'hidden') { sketch.strokes = []; redrawSketch(); return; }
    if (m.t === 'undo') { sketch.strokes = sketch.strokes.filter(s => s.id !== m.id); redrawSketch(); return; }
    sketch.strokes.push(m.s);
    if (sketch.canvas) FJ.drawStroke(sketch.canvas.getContext('2d'), m.s, sketch.canvas.width);
  });
  socket.on('kartIn', m => { if (race) race.input(m.pid, m.s); });

  // Last-5-seconds tick.
  let lastSec = null;
  FJ.onTick(now => {
    const v = state && state.view;
    if (!v || !v.endsAt || v.phase === 'reveal' || v.phase === 'intro') return;
    const s = Math.ceil((v.endsAt - now) / 1000);
    if (s !== lastSec && s <= 5 && s > 0) FJ.sfx('tick');
    lastSec = s;
  });

  // Trivia: when a question opens, Ette reads it (voice slot) and a sound question plays
  // its clip, if those files exist. Silent until the owner adds them.
  // Ette speaks once per moment (key), and a new moment cuts off the last one.
  // line(k) is the ETTE-### take, or the ETTEB-### one (Bible outfit) in a Bible game.
  let etteKey = '';
  function say(key, lines) {
    if (key === etteKey) return;
    etteKey = key;
    lines.forEach(([id, text], i) => FJ.ette(id, text, { interrupt: i === 0 }));
  }
  const line = k => [FJ.line(k, state.gameKey)];
  const sndLine = k => [FJ.slotKey(k), '']; // sound questions play after Ette, through the same queue
  function introVoice(v) {
    if (v.phase === 'intro' && state.gameKey !== 'most-likely') say(`intro|${state.gameKey}`, [line(`intro.${state.gameKey}`)]);
  }
  function triviaSound(v) {
    const k = `trivia|${v.qn}|${v.phase}`;
    if (v.phase === 'vote') return say(k, [line('trivia.vote')]);
    if (v.phase === 'confidence') return say(k, [line('trivia.confidence')]);
    if (v.phase !== 'question') return;
    // Read-aloud only when a Kids player is in the room: Ette reads the Kids question (actor's voice,
    // stand-in until the take exists). Teens/Adults questions stay on screen, no voice (owner decision).
    const cards = v.cards, c = cards[0], kids = cards.find(x => x.tier === 'easy');
    const read = c.kind === 'kyf' ? [line('trivia.kyf')] : kids && kids.voice ? [[FJ.questionLine(kids.voice), kids.q]] : cards.length > 1 ? [line('trivia.tiered')] : [];
    say(k, [...read, ...cards.map(x => x.snd).filter(Boolean).map(sndLine)]);
  }
  // Players' answers can't have a recorded file, so Ette's dramatic reading of them is always the
  // STAND-IN VOICE (text-to-speech). They are read as "answers", never anything else.
  const LIVE = FJ.liveLine();
  /** Doodle Duel: when voting starts, Ette reads each caption (players' own words: stand-in voice). */
  function doodleVoice(v) {
    if (v.phase !== 'vote') return;
    const caps = (v.order || []).filter(o => o.caption && !o.hidden).map(o => [LIVE, `Number ${o.num}: ${o.caption}`]);
    if (caps.length) say(`doodle|${v.round}|vote`, caps);
  }
  // Guesstimate: Ette reads every question (stand-in voice when the units changed it), announces the
  // special rounds, and reacts on the reveal to an exact answer or a wild guess.
  function guessVoice(v) {
    if (v.phase === 'stake') return say(`guess|${v.round}|stake`, [line('guess.confidence')]);
    if (v.phase === 'guess') {
      const pre = v.kind === 'range' ? [line('guess.range')] : v.kind === 'over' ? [line('guess.over')] : v.room ? [line('guess.room')] : [];
      return say(`guess|${v.round}|guess`, [...pre, v.voice && !v.room ? [FJ.questionLine(v.voice), v.q] : [LIVE, v.q]]);
    }
    if (v.phase === 'reveal') say(`guess|${v.round}|reveal`, v.exact ? [line('guess.exact')] : v.wild ? [line('guess.wild')] : []);
  }
  function decoyVoice(v) {
    if (v.phase === 'write') return say(`decoy|${v.round}|write`, [...(v.final ? [line('decoy.final')] : []), ...(v.voice ? [[FJ.questionLine(v.voice), v.prompt.replace(/_+/g, 'blank')]] : [])]);
    if (v.phase === 'vote') return say(`decoy|${v.round}|vote`, [line('decoy.vote')]);
    const o = v.phase === 'reveal' && v.options && v.options[v.step];
    if (o) say(`decoy|${v.round}|reveal|${v.step}`, o.truth ? [line('decoy.real'), [LIVE, o.text]] : [[LIVE, o.text]]);
  }
  document.addEventListener('click', e => { const b = e.target.closest('[data-snd]'); if (b) FJ.ette(FJ.slotKey(b.dataset.snd), '', { interrupt: true }); });
  document.addEventListener('click', e => { const b = e.target.closest('[data-hide]'); if (b) { FJ.unlockAudio(); socket.emit('hostact', { t: 'hide', id: b.dataset.hide }); } });

  function control(msg) {
    FJ.unlockAudio();
    socket.emit('control', msg, res => { if (res && res.error) toast(res.error); });
  }
  function toast(msg) {
    const t = document.createElement('div'); t.className = 'toast'; t.textContent = msg;
    document.body.appendChild(t); setTimeout(() => t.remove(), 3000);
  }
  document.addEventListener('click', e => {
    FJ.unlockAudio();
    const b = e.target.closest('[data-act]'); if (!b) return;
    const a = b.dataset.act;
    if (a === 'start') control({ t: 'start', game: b.dataset.game });
    else if (a === 'fullscreen') { (document.documentElement.requestFullscreen || function () {}).call(document.documentElement); }
    else if (a === 'mute') { FJ.muted = !FJ.muted; if (FJ.muted) FJ.etteStop(); render(); }
    else control({ t: a });
  });

  function render() {
    if (!state) return;
    const v = state.view;
    if (v.type !== 'kart' && race) { race.stop(); race = null; }
    if (state.state !== 'game') { $header.innerHTML = ''; $main.innerHTML = ''; $footer.innerHTML = ''; return; }
    renderFooter(v);
    const r = R[v.type] || R.unknown;
    FJ.__lastView = v; // read by test scripts
    r(v);
    introVoice(v);
  }

  function header(v, extra = '') {
    $header.innerHTML = `<span style="font-size:34px">${esc(v.emoji || '')}</span><span class="title">${esc(v.title || '')}</span>
      ${v.round ? `<span class="pill">Round ${v.round} / ${v.rounds}</span>` : ''}<span class="grow"></span>${extra}${v.phase && v.phase !== 'reveal' && v.phase !== 'intro' ? timerHtml(v) : ''}`;
  }

  function renderFooter(v) {
    const inGame = state.state === 'game';
    // Short form of the name (owner: "Good Company & Ette" in full, "Good Company" where space is tight).
    $footer.innerHTML = `<span class="logo">Good <b>Company</b></span>
      <span class="muted">Join at <b style="color:#fff">${esc(location.host)}/play</b> · code</span><span class="code">${esc(state.code)}</span>
      <span class="pill">👥 ${state.players.filter(p => p.connected).length}</span><span class="grow"></span>
      ${inGame ? `<button class="btn ghost" data-act="next">Skip ▶</button><button class="btn ghost" data-act="end">End game</button>` : ''}
      <button class="btn ghost" data-act="mute" title="Sound">${FJ.muted ? '🔇' : '🔊'}</button>
      <button class="btn ghost" data-act="fullscreen" title="Full screen">⛶</button>`;
  }

  function boardHtml(board, title = 'Leaderboard', gains) {
    return `<div class="board"><h3>${esc(title)}</h3>${(board || []).map((p, i) => `<div class="brow"><span style="width:22px">${i + 1}</span>${avatar(p)}<span>${esc(p.name)}</span>${gains && gains[p.id] ? `<span class="gain">+${gains[p.id]}</span>` : ''}<span class="sc">${p.score}</span></div>`).join('')}</div>`;
  }
  function doneChips(v) {
    const done = new Set(v.done || []);
    return `<div class="donechips">${state.players.filter(p => p.connected).map(p => avatar(p, done.has(p.id) ? '' : 'no')).join('')}</div>`;
  }
  function introHtml(v, how) {
    return `<div class="intro center" style="gap:18px"><div class="ge">${esc(v.emoji)}</div><div class="huge">${esc(v.title)}</div>
      <div class="big muted" style="max-width:1100px;font-weight:500">${esc(v.blurb || '')}</div>${how ? `<div class="pill" style="font-size:22px;padding:10px 20px">${how}</div>` : ''}</div>`;
  }

  // Guesstimate helpers.
  const GS_KIND = { range: '↔️ Range round', over: '⛔ Don\'t go over', confidence: '🎯 Confidence Round' };
  let gsCheer = -1, gsTension = null;
  /** Ticking tension under the guessing: the owner's loop (snd.guesstimate.tension) or a soft stand-in tick. */
  function guessTension(v) {
    const on = v.phase === 'guess';
    if (on && !gsTension) {
      const url = FJ.slotUrl && FJ.slotUrl('snd.guesstimate.tension');
      if (url) { const a = new Audio(url); a.loop = true; a.volume = 0.5; if (!FJ.muted) a.play().catch(() => {}); gsTension = { stop: () => a.pause() }; }
      else { const t = setInterval(() => FJ.sfx('tock'), 1000); gsTension = { stop: () => clearInterval(t) }; }
    } else if (!on && gsTension) { gsTension.stop(); gsTension = null; }
  }
  /**
   * The reveal's number line: from the lowest to the highest value shown (guesses beyond a fifth or
   * 5× the answer sit at the edge with an arrow). Avatars drop in one by one, then the flag lands.
   */
  function numberLine(v) {
    const a = v.answer, vals = [a];
    for (const r of v.ranked) { vals.push(r.n); if (r.hi != null) vals.push(r.hi); }
    const cap = x => (a > 0 ? Math.min(Math.max(x, a / 5), a * 5) : x);
    let lo = Math.min(...vals.map(cap)), hi = Math.max(...vals.map(cap));
    if (hi === lo) { lo -= 1; hi += 1; }
    const pad = (hi - lo) * 0.06; lo -= pad; hi += pad;
    const at = x => Math.max(0, Math.min(100, (x - lo) / (hi - lo) * 100));
    // Stack avatars that would overlap into rows.
    const pins = v.ranked.map(r => ({ r, x: at(r.hi != null ? (r.n + r.hi) / 2 : r.n) })).sort((p, q) => p.x - q.x);
    const lastX = [], gap = v.kind === 'range' ? 15 : 7; // range labels are wider
    for (const p of pins) { let row = 0; while (lastX[row] != null && p.x - lastX[row] < gap) row++; lastX[row] = p.x; p.row = row; }
    const fmt = n => Number(n).toLocaleString();
    const pinHtml = pins.map((p, i) => {
      const r = p.r, out = r.n > a * 5 || (a > 0 && r.n < a / 5) ? (r.n > a ? ' ▶' : '◀ ') : '';
      const band = r.hi != null ? `<div class="gs-band" style="left:${at(r.n)}%;width:${Math.max(0.6, at(r.hi) - at(r.n))}%;bottom:${18 + p.row * 64}px;background:${esc(r.color)};animation-delay:${i * 0.15}s"></div>` : '';
      return `${band}<div class="gs-pin" style="left:${p.x}%;bottom:${18 + p.row * 64}px;animation-delay:${i * 0.15}s">${avatar(r)}<b>${out && r.n < a ? out : ''}${fmt(r.n)}${r.hi != null ? '–' + fmt(r.hi) : ''}${out && r.n > a ? out : ''}</b></div>`;
    }).join('');
    const rows = Math.max(1, lastX.length);
    return `<div class="gs-line" style="height:${70 + rows * 64}px">${pinHtml}<div class="gs-axis"></div>
      <div class="gs-tick" style="left:0">${fmt(Math.round(lo))}</div><div class="gs-tick" style="left:100%">${fmt(Math.round(hi))}</div>
      <div class="gs-flag" style="left:${at(a)}%;animation-delay:${pins.length * 0.15 + 0.3}s"><span>🚩</span></div></div>`;
  }

  // Most Likely To: the picked player(s) in the spotlight, wearing the prompt's themed accessory.
  let mlBarsKey = '', mlSpotKey = -1;
  function spotHtml(players, prompt, accessory) {
    const acc = accessory ? FJ.accessoryFor(prompt) : null;
    const url = acc && FJ.slotUrl('accessory.' + acc.name);
    const hat = acc ? `<span class="ml-acc" data-art="accessory.${esc(acc.name)}">${url ? `<img src="${esc(url)}" alt="">` : esc(acc.glyph)}</span>` : '';
    return `<div class="ml-spot">${players.map(p => `<div class="ml-star">${hat}${avatar(p, 'xxl')}<div class="ml-name">${esc(p.name)}</div></div>`).join('')}</div>`;
  }
  const R = {
    unknown(v) { header({}); $main.innerHTML = `<div class="center grow big">Loading…</div>`; },

    quiz(v) {
      header(v, v.phase === 'question' ? `<span class="pill" style="font-size:20px">✋ ${v.answered}/${v.total} answered</span>` : '');
      if (v.phase === 'intro') { $main.innerHTML = introHtml(v, v.tiered ? '👶 Kids · 🧑 Teens · 🧓 Adults each get their own questions' : 'Answer on your device — faster answers score more!'); return; }
      const multi = v.cards.length > 1;
      const cards = v.cards.map(c => `<div class="qcard${multi ? ' multi' : ''}">
          ${c.label ? `<span class="pill tier">${c.label === 'Kids' ? '👶' : c.label === 'Teens' ? '🧑' : '🧓'} ${esc(c.label)}</span>` : ''}
          <div class="q">${esc(c.q)}</div>${c.ref ? `<div class="ref">${esc(c.ref)}</div>` : ''}
          <div class="opts">${c.options.map((o, i) => `<div class="ans c${i} ${v.phase === 'reveal' ? (i === c.answer ? 'right' : 'dim') : ''}"><span class="shape">${FJ.SHAPES[i]}</span><span>${esc(o)}</span>${v.phase === 'reveal' ? `<span class="cnt">${c.counts[i]}</span>` : ''}</div>`).join('')}</div>
        </div>`).join('');
      if (v.phase === 'reveal') {
        const gains = Object.fromEntries(v.results.map(r => [r.id, r.gained]));
        $main.innerHTML = `<div class="split"><div class="qwrap" style="grid-template-columns:repeat(${v.cards.length},1fr)">${cards}</div>${boardHtml(v.board, 'Leaderboard', gains)}</div>`;
      } else $main.innerHTML = `<div class="qwrap" style="grid-template-columns:repeat(${v.cards.length},1fr)">${cards}</div>`;
    },

    // Family Trivia and Bible Trivia (packages/engine/src/games/trivia.ts).
    trivia(v) {
      const tag = v.bonus ? '⭐ Bonus question' : v.final ? '🎯 Confidence Round' : v.phase === 'vote' ? `Round ${v.round} of 3` : v.qn ? `Round ${v.round} · Question ${v.qn} of ${v.questions}` : '';
      const extra = (tag ? `<span class="pill" style="font-size:20px">${tag}</span>` : '') + (v.phase === 'question' ? `<span class="pill" style="font-size:20px">✋ ${v.answered}/${v.total} answered</span>` : '');
      $header.innerHTML = `<span style="font-size:34px">${esc(v.emoji)}</span><span class="title">${esc(v.title)}</span><span class="grow"></span>${extra}${['question', 'vote', 'confidence'].includes(v.phase) ? timerHtml(v) : ''}`;
      if (v.phase === 'intro') {
        const how = v.bible ? '👶 Kids · 🧑 Teens · 🧓 Adults · 3 rounds · power-ups · a Confidence Round to finish' : '👶 Kids · 🧑 Teens · 🧓 Adults each get their own questions · power-ups · a Confidence Round to finish';
        $main.innerHTML = introHtml(v, how) + (v.memory ? `<div class="tmem"><div class="muted">Memory verse · ${esc(v.memory.translation)}</div><div class="mtext">“${esc(v.memory.text)}”</div><b>${esc(v.memory.ref)}</b></div>` : '');
        return;
      }
      if (v.phase === 'vote') {
        $main.innerHTML = `<div class="center grow" style="gap:28px"><div class="huge">Pick a category!</div><div class="muted big">Vote on your phone</div>
          <div class="tcats">${v.choices.map(c => `<div class="tcat"><div class="ce">${esc(c.emoji)}</div><div class="cl">${esc(c.label)}</div><div class="cv">${c.voters.map(p => avatar(p)).join('')}</div></div>`).join('')}</div>
          <div class="muted" style="font-size:22px">${v.voted}/${v.total} voted</div></div>`;
        return;
      }
      if (v.phase === 'confidence') {
        $main.innerHTML = `<div class="center grow" style="gap:26px"><div class="ge" style="font-size:110px">🎯</div><div class="huge">Confidence Round!</div>
          <div class="pill" style="font-size:28px;padding:12px 24px">${esc(v.cat.emoji)} ${esc(v.cat.label)}</div>
          <div class="big muted">How sure are you? Choose your points on your phone: right adds them, wrong takes them away.</div>
          <div class="donechips">${v.staking.map(p => avatar(p, p.done ? '' : 'no')).join('')}</div></div>`;
        return;
      }
      const reveal = v.phase === 'reveal';
      const multi = v.cards.length > 1;
      const POW = { fifty: '✂️', double: '2×', swap: '🔄' };
      const cards = v.cards.map(c => `<div class="qcard${multi ? ' multi' : ''}">
          <div class="row" style="gap:8px">${c.label ? `<span class="pill tier">${c.label === 'Kids' ? '👶' : c.label === 'Teens' ? '🧑' : '🧓'} ${esc(c.label)}</span>` : ''}${c.snd ? `<button class="btn ghost" data-snd="${esc(c.snd)}">🔊 Replay</button>` : ''}</div>
          ${c.img ? `<div class="tmedia">${FJ.artHtml(c.img, 'Picture')}</div>` : ''}
          <div class="q">${esc(c.q)}</div>${reveal && c.ref ? `<div class="ref">${esc(c.ref)}</div>` : ''}${reveal && c.quote ? `<div class="tquote">“${esc(c.quote)}”</div>` : ''}
          <div class="opts${c.options.length === 2 ? ' two' : ''}">${c.options.map((o, i) => `<div class="ans c${i} ${reveal ? (i === c.answer ? 'right' : 'dim') : ''}">${c.pics ? FJ.artHtml(c.pics[i], o, 'tpa') : `<span class="shape">${FJ.SHAPES[i]}</span>`}<span>${esc(o)}</span>${reveal ? `<span class="cnt">${c.counts[i]}</span>` : ''}</div>`).join('')}</div>
        </div>`).join('');
      const top = [
        `<span class="pill">${esc(v.cat.emoji)} ${esc(v.cat.label)}</span>`,
        v.author ? `<span class="pill">${avatar(v.author)} ${esc(v.author.name)} wrote this one</span>` : '',
        v.penalty && !reveal ? `<span class="pill" style="background:rgba(239,68,68,.35)">Round 3: wrong answers lose 100</span>` : '',
        v.powered.length ? `<span class="pill">${v.powered.map(p => `${avatar(p)} ${p.power === 'swap' ? '<span class="pill pswap">🔄</span>' : POW[p.power]}`).join(' ')}</span>` : '',
      ].filter(Boolean).join('');
      const body = `<div class="col grow" style="gap:14px;min-height:0"><div class="row" style="gap:10px;flex-wrap:wrap">${top}</div><div class="qwrap" style="grid-template-columns:repeat(${v.cards.length},1fr)">${cards}</div></div>`;
      if (reveal) {
        const gains = Object.fromEntries(v.results.filter(r => r.gained > 0).map(r => [r.id, r.gained]));
        const notes = v.results.filter(r => (r.power === 'swap' && r.swapWith) || r.gained < 0).map(r => `<div class="tnote">${avatar(r)} ${esc(r.name)} ${r.power === 'swap' && r.swapWith ? `🔄 swapped scores with ${avatar(r.swapWith)} ${esc(r.swapWith.name)}` : `${r.gained}`}</div>`).join('');
        $main.innerHTML = `<div class="split">${body}<div class="col" style="gap:12px;min-height:0">${boardHtml(v.board, v.final ? 'Final standings' : 'Leaderboard', gains)}${notes}</div></div>`;
      } else $main.innerHTML = body;
      triviaSound(v);
    },

    decoy(v) {
      header(v, v.final ? '<span class="pill" style="background:var(--gold);color:var(--bg1)">Final round ×3</span>' : '');
      if (v.phase === 'intro') { $main.innerHTML = introHtml(v, '✍️ Write a decoy that sounds real · 🗳️ Spot the real answer · 🤍 Like the funniest decoy · Final round ×3'); return; }
      decoyVoice(v);
      const prompt = `<div class="prompt">${esc(v.prompt).replace('____', '<span style="color:var(--gold)">_____</span>')}</div>`;
      const box = (open, cls = '') => `<div class="bbox ${cls}">${FJ.artHtml(open ? 'mystery.box.open' : 'mystery.box.closed', open ? 'The real one!' : 'Mystery box')}</div>`;
      const fam = v.family ? `<div class="pill bfam">${avatar(v.family)} Family round: <b>${esc(v.family.name)}</b> sits this one out</div>` : '';
      const knew = v.truthers && v.truthers.length ? `<div class="pill bknew">😮 ${v.truthers.map(p => avatar(p)).join('')} ${v.truthers.length === 1 ? 'knows' : 'know'} the real answer!</div>` : '';
      const chips = () => { const done = new Set(v.done || []); return `<div class="donechips">${state.players.filter(p => p.connected && (!v.family || p.id !== v.family.id)).map(p => avatar(p, done.has(p.id) ? '' : 'no')).join('')}</div>`; };
      if (v.phase === 'write') { $main.innerHTML = `<div class="center grow" style="gap:22px">${box(false, 'shake')}${prompt}${fam}<div class="big muted">Write a decoy on your device!</div>${knew}${chips()}</div>`; return; }
      if (v.phase === 'vote') {
        // The TV can hide an unkind decoy before the vote (kid-safety guard). Every option gets the
        // same small button, so it doesn't point at the truth.
        $main.innerHTML = `<div class="center grow" style="gap:20px">${prompt}${fam}<div class="blist" style="width:100%">${v.options.filter(o => !o.hidden).map((o, i) => `<div class="bopt" style="animation-delay:${i * 60}ms">${esc(o.text)}<button class="bhide" data-hide="${o.id}" title="Hide this answer">✕</button></div>`).join('')}</div>
          <div class="big muted" style="font-size:24px">Which one is real? Vote on your device.</div>${chips()}</div>`;
        return;
      }
      const shown = v.options, n = shown.length, step = v.step;
      const card = (o, big) => `<div class="bopt ${o.truth ? 'truth' : ''} ${big ? 'bstage' : 'small'}">${o.truth ? '✅ ' : ''}${esc(o.text)}${o.likes ? `<span class="blikes">❤️ ${o.likes}</span>` : ''}
          <div class="who">${o.truth ? '<b>THE REAL ONE</b>' : `<b>DECOY</b>${o.authors.length ? ` by ${o.authors.map(a => avatar(a) + ' ' + esc(a.name)).join(', ')}` : ''}`}</div>
          <div class="who">${o.voters.length ? (o.truth ? `Found it: ${o.voters.map(a => avatar(a)).join('')}` : `${o.voters.length} picked ${o.authors.length > 1 ? 'their' : 'your'} decoy: ${o.voters.map(a => avatar(a)).join('')}`) : o.truth ? 'Nobody found it!' : 'Nobody picked it'}</div></div>`;
      const explain = () => {
        if (v.verse || v.ref || v.recap) return `<div class="bwhy">${v.verse ? `<div class="tquote">“${esc(v.verse)}”</div>` : ''}${v.ref ? `<div class="muted">${esc(v.ref)}</div>` : ''}${v.recap ? `<div>${esc(v.recap)}</div>` : ''}</div>`;
        return v.why ? `<div class="bwhy">${esc(v.why)}</div>` : '';
      };
      if (step >= n) {
        $main.innerHTML = `<div class="split"><div style="display:flex;flex-direction:column;gap:14px;overflow:auto">${prompt}<div class="blist">${shown.map(o => card(o, false)).join('')}</div>${explain()}</div>${boardHtml(v.board, v.final ? 'Final standings' : 'Leaderboard', v.gained)}</div>`;
        return;
      }
      const cur = shown[step], isTruth = cur.truth;
      $main.innerHTML = `<div class="center grow" style="gap:18px">${box(isTruth, isTruth ? 'burst' : 'shake')}${prompt}
        <div class="breveal" data-step="${step}">${card(cur, true)}</div>${isTruth ? explain() : `<div class="muted">Answer ${step + 1} of ${n}…</div>`}
        ${step ? `<div class="bdone">${shown.slice(0, step).map(o => `<span class="pill">${esc(o.text)}</span>`).join('')}</div>` : ''}</div>`;
    },

    doodle(v) {
      header(v);
      doodleVoice(v);
      if (v.phase === 'intro') { $main.innerHTML = introHtml(v, '🎨 Draw on your device · 🗳️ Vote Funniest, Best Art and Most Creative (not your own!)'); return; }
      const twist = v.twistText;
      const twistPill = twist ? `<div class="center"><span class="pill" style="font-size:24px;background:rgba(250,204,21,.25)">${twist}</span></div>` : '';
      if (v.phase === 'write') { $main.innerHTML = `<div class="center grow" style="gap:24px">${avatar(v.writer)}<div class="big">${esc(v.writer && v.writer.name)} is writing this round's prompt…</div><div class="muted" style="font-size:22px">Then everyone draws it!</div></div>`; return; }
      const prompt = `<div class="prompt">${esc(v.prompt)}</div>${v.written && v.writer ? `<div class="center muted">Prompt by ${esc(v.writer.name)}</div>` : ''}`;
      if (v.phase === 'draw') {
        $main.innerHTML = `<div class="center grow" style="gap:24px">${twistPill}<div class="big muted">Everyone draw:</div>${prompt}${v.base ? '<canvas class="base" width="300" height="300" style="width:220px;border-radius:14px;background:#fff"></canvas>' : ''}${doneChips(v)}</div>`;
        const b = $main.querySelector('canvas.base'); if (b) FJ.drawAll(b, v.base);
        return;
      }
      const frameUrl = FJ.slotUrl('frame.gold');
      const CAT = { funny: '😂', art: '🎨', creative: '💡' };
      const figs = (v.order || []).map((o, i) => {
        const won = v.phase === 'reveal' && o.roundWinner;
        const body = o.hidden ? '<div class="muted" style="aspect-ratio:1;display:flex;align-items:center;justify-content:center">🚩 hidden</div>'
          : doodles.imgs[o.pid] ? `<canvas class="doodle" data-pid="${esc(o.pid)}" width="600" height="600"></canvas>` : '<div style="aspect-ratio:1"></div>';
        const cap = o.caption && !o.hidden ? `<div class="cap">“${esc(o.caption)}”</div>` : '';
        const foot = v.phase === 'reveal' && o.by
          ? `<figcaption>${avatar(o.by)} ${esc(o.by.name)} <span style="margin-left:auto">${Object.entries(CAT).map(([c, e]) => `<span class="${o.won.includes(c) ? 'wonc' : ''}">${e}${o.votes[c]}</span>`).join(' ')}</span></figcaption>`
          : v.phase === 'vote' && !o.hidden ? `<button class="hidebtn" data-hide="${esc(o.pid)}" title="Hide this drawing">🙈${o.flags ? ` 🚩${o.flags}` : ''}</button>` : '';
        return `<figure class="gold${won ? ' win' : ''}" style="animation-delay:${i * 80}ms">${frameUrl ? `<img class="frameart" src="${esc(frameUrl)}" alt="">` : ''}<span class="num">${o.num}</span>${body}${cap}${foot}</figure>`;
      }).join('');
      const legend = '<div class="center muted" style="font-size:20px">Vote on your device: 😂 Funniest · 🎨 Best Art · 💡 Most Creative</div>';
      if (v.phase === 'vote') $main.innerHTML = `<div style="display:flex;flex-direction:column;gap:12px;flex:1;min-height:0">${prompt}<div class="gallery">${figs}</div>${legend}<div class="center">${doneChips(v)}</div></div>`;
      else $main.innerHTML = `<div class="split"><div style="display:flex;flex-direction:column;gap:14px;min-height:0">${prompt}<div class="gallery">${figs || '<div class="big muted">Not enough drawings this round.</div>'}</div></div>${boardHtml(v.board)}</div>`;
      $main.querySelectorAll('[data-hide]').forEach(b => b.onclick = () => { if (confirm('Hide this drawing? Its artist gets no points for it.')) socket.emit('hostact', { t: 'hide', pid: b.dataset.hide }); });
      // Reveal: every drawing plays back as a fast time-lapse; the round winner gets confetti.
      const rk = v.round + '|' + v.phase;
      if (v.phase === 'reveal' && doodles.lapsed !== rk) {
        doodles.lapsed = rk;
        $main.querySelectorAll('canvas.doodle[data-pid]').forEach(c => FJ.timelapse(c, doodles.imgs[c.dataset.pid], 3000));
        if ((v.order || []).some(o => o.roundWinner)) confetti();
      } else paintDoodles();
    },

    sketch(v) {
      header(v, v.phase === 'draw' ? `<span class="pill" style="font-size:20px">✅ ${v.correctCount}/${v.guessers} guessed</span>` : '');
      if (v.phase === 'intro') { $main.innerHTML = introHtml(v, v.bible ? '🕊️ One player draws a Bible word · 📖 the book is the halfway hint · Kids pick from 4' : '✏️ One player draws · ⌨️ Everyone else types guesses · ⚡ Faster = more points'); return; }
      if (v.phase === 'wall') {
        $main.innerHTML = `<div style="display:flex;flex-direction:column;gap:14px;flex:1;min-height:0"><div class="prompt">🖼️ Our story wall</div><div class="gallery">${v.wall.map((w, i) => `<figure style="animation-delay:${i * 120}ms">
          ${w.kept ? `<canvas class="wall${v.bible ? ' parchment' : ''}" data-i="${i}" width="500" height="500"></canvas>` : '<div class="center muted" style="aspect-ratio:1">🚩 hidden</div>'}
          <figcaption>${w.by ? avatar(w.by) : ''} ${esc(w.word)}</figcaption></figure>`).join('')}</div></div>`;
        paintWall(); return;
      }
      const who = `${avatar(v.drawer)}<div style="font-size:22px"><b>${esc(v.drawer && v.drawer.name)}</b> ${v.phase === 'pick' ? 'is choosing a word' : 'is drawing'}</div>`;
      const teamPill = v.team != null ? `<span class="pill">Team ${v.team + 1} guesses</span>` : '';
      const chainPill = v.chain ? `<span class="pill">📜 Story chain · scene ${v.chain.step} of ${v.chain.of}</span>` : '';
      if (v.phase === 'pick') { $main.innerHTML = `<div class="center grow" style="gap:20px">${who}${teamPill}<div class="muted" style="font-size:22px">Easy ×1 · Medium ×1.5 · Hard ×2</div></div>`; return; }
      if (!sketch.canvas) { sketch.canvas = document.createElement('canvas'); sketch.canvas.width = sketch.canvas.height = 900; }
      const tierPill = `<span class="pill">${{ easy: 'Easy', medium: 'Medium', hard: 'Hard' }[v.tier]} ×${v.mult}</span>`;
      const side = v.phase === 'reveal'
        ? `<div class="center" style="gap:10px"><div class="muted">${v.chain ? 'The story was' : 'The word was'}</div><div class="big" style="color:var(--gold)">${esc(v.word)}</div>
             ${v.ref ? `<div class="pill">📖 ${esc(v.ref)}</div>` : ''}${v.verse ? `<div class="verse" style="font-family:Lora,serif;font-style:italic;font-size:20px">${esc(v.verse)}</div>` : ''}</div>${boardHtml(v.board)}`
        : `<div class="center" style="gap:8px">${who}<div class="row" style="gap:6px;flex-wrap:wrap;justify-content:center">${tierPill}${teamPill}${chainPill}${v.category ? `<span class="pill">${esc(v.category)}</span>` : ''}</div></div>
           ${v.book ? `<div class="center"><span class="pill" style="font-size:22px">📖 ${esc(v.book)}</span></div>` : ''}
           <div class="hint">${esc(v.hint)}</div><div class="muted center">${v.letters} letters · guess on your device</div>
           <div class="feed">${v.feed.slice().reverse().map(f => f.correct ? `<div class="ok">${esc(f.emoji)} ${esc(f.name)} got it!</div>` : `<div>${esc(f.emoji)} <b>${esc(f.name)}</b>: ${esc(f.text)}</div>`).join('')}</div>
           ${v.hidden ? '' : `<button class="btn ghost" id="hidedraw" style="align-self:center">🙈 Hide drawing${v.flags ? ` (🚩 ${v.flags})` : ''}</button>`}`;
      $main.innerHTML = `<div class="sketchwrap"><div class="canvasbox${v.bible ? ' parchment' : ''}" id="cbox">${v.hidden ? '<div class="big muted">🚩 Drawing hidden</div>' : ''}</div><div style="display:flex;flex-direction:column;gap:16px;min-height:0;overflow:hidden">${side}</div></div>`;
      const box = document.getElementById('cbox');
      const paperUrl = v.bible && FJ.slotUrl('frame.parchment'); if (paperUrl) box.style.backgroundImage = `url("${paperUrl}")`;
      if (!v.hidden) box.appendChild(sketch.canvas);
      const hb = document.getElementById('hidedraw');
      if (hb) hb.onclick = () => { if (confirm('Hide this drawing? Its artist gets no points for it.')) socket.emit('hostact', { t: 'hide' }); };
      // Each round ends with a time-lapse of the drawing.
      const lk = v.round + '.' + (v.chain ? v.chain.step : 0);
      if (v.phase === 'reveal' && !v.hidden && sketch.lapsed !== lk) { sketch.lapsed = lk; if (sketch.stopLapse) sketch.stopLapse(); sketch.stopLapse = FJ.timelapse(sketch.canvas, sketch.strokes, 4000); }
    },

    // Bible Timeline (Phase 7e): everyone orders cards from one set (Kids 3, Teens 4, Adults 5; Grand 4/6/8).
    // The reveal flies the cards onto a scroll in the true order with references, shows each player's
    // order (✓/✗ between neighbours, 🔒 Lock it in), and the big-picture strip of eras grows.
    timeline(v) {
      const KIND = { story: '📖 One story', life: '👤 One person’s life', bible: '🌍 Across the Bible', books: '📚 Order of books', grand: '⭐ Grand Timeline ×2' };
      header(v, v.kind ? `<span class="pill${v.grand ? ' tlgrand' : ''}">${KIND[v.kind]}</span>` : '');
      if (v.phase === 'intro') { $main.innerHTML = introHtml(v, '📜 Earliest at the top · 🔒 Lock it in if you’re sure'); return; }
      const art = c => { const url = FJ.slotUrl && FJ.slotUrl(`bible.timeline.${v.setId}.${c.n + 1}`); return url ? `<img class="tlart" src="${esc(url)}" alt="">` : `<span class="tlemoji">${c.e}</span>`; };
      const big = () => (v.big || []).some(e => e.events.length) ? `<div class="tlbig">${v.big.map(e => `<div class="tlera${e.events.length ? '' : ' empty'}"><div class="tlerae">${e.events.map(x => `<span title="${esc(x.text)}">${x.e}</span>`).join('')}</div><div class="tleral">${esc(e.label)}</div></div>`).join('')}</div>` : '';
      if (v.phase === 'order') {
        say(`timeline|${v.round}`, [line(v.grand ? 'tl.grand' : `tl.${v.kind}`)]);
        const tiers = (v.tiers || []).map(t => `<span class="pill">${t.label === 'Kids' ? '👶' : t.label === 'Teens' ? '🧑' : '🧓'} ${esc(t.label)}: ${t.count} cards</span>`).join('');
        const locked = new Set(v.locked || []);
        $main.innerHTML = `<div class="center grow" style="gap:20px"><div class="big">${esc(v.setTitle)}</div>
          <div class="muted" style="font-size:22px">${v.kind === 'books' ? 'Put them in Bible order on your phone: first book at the top' : 'Put them in order on your phone: earliest at the top'}</div>
          <div class="tlcards">${v.items.map((c, i) => `<div class="tlc" style="animation-delay:${i * 80}ms"><b>?</b>${art(c)}<span>${esc(c.text)}</span></div>`).join('')}</div>
          <div class="row" style="gap:8px;flex-wrap:wrap;justify-content:center">${tiers}</div>
          ${doneChips(v)}${locked.size ? `<div class="row" style="gap:8px">${state.players.filter(p => locked.has(p.id)).map(p => `<span class="pill">${avatar(p)} 🔒</span>`).join('')}</div>` : ''}
          ${big()}</div>`;
        return;
      }
      // Reveal. Ette reads the order only when a Kids player is in the room (narrate is null otherwise).
      if (v.narrate) say(`timeline|${v.round}|reveal`, [[FJ.questionLine(v.narrate.id), v.narrate.text]]);
      const gains = Object.fromEntries(v.results.filter(r => r.gained > 0).map(r => [r.id, r.gained]));
      const scroll = `<div class="tlscroll${v.correct.length > 5 ? ' two' : ''}" style="--rows:${Math.ceil(v.correct.length / 2)}">${v.correct.map((c, i) => `<div class="tlc fly" style="animation-delay:${i * 260}ms"><b>${i + 1}</b>${art(c)}<span>${esc(c.text)}<small class="ref">${esc(c.ref)}</small></span></div>`).join('')}</div>`;
      const rows = v.results.map(r => `<div class="tlrow">${avatar(r)}<span class="tlname">${esc(r.name)}</span>
        <span class="tlseq">${r.order.map((o, i) => `${i ? `<i class="${o.ok ? 'ok' : 'no'}">${o.ok ? '✓' : '✗'}</i>` : ''}<span>${o.e}</span>`).join('')}</span>
        ${r.perfect ? '🎯' : `<span class="muted">${r.right}/${r.pairs}</span>`}${r.lock ? `<span class="pill ${r.lockPts > 0 ? 'good' : 'bad'}">🔒 ${r.lockPts > 0 ? '+' : ''}${r.lockPts}</span>` : ''}</div>`).join('');
      $main.innerHTML = `<div class="split"><div class="col" style="gap:14px;min-height:0"><div class="big">${esc(v.setTitle)}</div>${scroll}
        <div class="tlrows">${rows}</div>${big()}</div>${boardHtml(v.board, v.round === v.rounds ? 'Final standings' : 'Leaderboard', gains)}</div>`;
    },

    mostlikely(v) {
      header(v.bonus ? { ...v, round: 0 } : v, v.bonus ? '<span class="pill">⭐ Bonus round</span>' : '');
      if (v.phase === 'intro') { $main.innerHTML = introHtml(v, '👉 Vote for anyone (even you) · 🔮 Guess how many votes you\'ll get · 🤝 Match the room'); return; }
      const prompt = `<div class="prompt">${esc(v.prompt)}</div>`;
      if (v.phase === 'vote') {
        $main.innerHTML = `<div class="center grow" style="gap:30px">${prompt}<div class="big muted" style="font-size:26px">Vote on your phone, then guess how many votes you'll get</div>${doneChips(v)}</div>`;
        return;
      }
      if (v.phase === 'runoff') {
        $main.innerHTML = `<div class="center grow" style="gap:26px"><div class="huge" style="color:var(--gold)">It's a tie!</div>${prompt}
          <div class="ml-among">${v.among.map(p => `<div class="ml-cand">${avatar(p, 'xl')}<b>${esc(p.name)}</b></div>`).join('<span class="ml-vs">or</span>')}</div>
          <div class="big muted" style="font-size:24px">Runoff: vote again on your phone</div>${doneChips(v)}</div>`;
        return;
      }
      if (v.phase === 'wrote') {
        $main.innerHTML = `<div class="center grow" style="gap:30px"><div class="huge">✍️ Who wrote this?</div>${prompt}<div class="big muted" style="font-size:26px">One of you wrote it. Vote on your phone!</div>${doneChips(v)}</div>`;
        return;
      }
      if (v.phase === 'wroteReveal') {
        $main.innerHTML = `<div class="split"><div class="center" style="gap:22px"><div class="big muted">✍️ It was written by…</div>${spotHtml([v.author].filter(Boolean), v.prompt, false)}
          <div class="big">${v.right.length ? `Spotted by ${v.right.map(p => esc(p.name)).join(', ')}` : 'Nobody guessed it!'}</div>${prompt}</div>${boardHtml(v.board)}</div>`;
        confetti();
        return;
      }
      // Reveal: counts only (never who voted), bars race up, the winner steps into the spotlight.
      if (v.phase === 'reveal') {
        const max = Math.max(1, ...v.tally.map(t => t.votes));
        const key = `${v.round}`;
        const animate = mlBarsKey !== key; mlBarsKey = key;
        $main.innerHTML = `<div class="split"><div class="center" style="gap:22px">${prompt}${v.runoff ? '<div class="pill">Decided by a runoff</div>' : ''}
          <div class="bars">${v.tally.map((t, i) => `<div class="bar ${t.top ? 'top' : ''}">${avatar(t)}<span style="width:150px">${esc(t.name)}</span><div class="track"><div class="fill" data-w="${t.votes / max * 100}" style="width:${animate ? 0 : t.votes / max * 100}%;background:${esc(t.color)};transition-delay:${i * 90}ms"></div></div><span style="width:40px">${t.votes}</span></div>`).join('')}</div></div>${boardHtml(v.board)}</div>`;
        if (animate) requestAnimationFrame(() => requestAnimationFrame(() => $main.querySelectorAll('.fill[data-w]').forEach(f => { f.style.width = f.dataset.w + '%'; })));
        return;
      }
      // Defend: the picked player gets 20 seconds in the spotlight (timer in the header).
      $main.innerHTML = `<div class="center grow" style="gap:22px">${spotHtml(v.top, v.prompt, true)}<div class="prompt" style="font-size:clamp(22px,2.6vw,40px)">${esc(v.prompt)}</div>
        <div class="huge ml-defend">🎤 Defend yourself!</div></div>`;
      if (mlSpotKey !== v.round) { mlSpotKey = v.round; confetti(); }
    },

    guesstimate(v) {
      header(v, v.kind && v.kind !== 'normal' && v.phase !== 'intro' ? `<span class="pill gs-kind">${esc(GS_KIND[v.kind])}</span>` : '');
      guessVoice(v); guessTension(v);
      if (v.phase === 'intro') { $main.innerHTML = introHtml(v, '🔢 Closest guess scores most · 🎯 exact = +500 bonus'); return; }
      if (v.phase === 'stake') {
        $main.innerHTML = `<div class="center grow" style="gap:26px"><div class="ge" style="font-size:110px">🎯</div><div class="huge">Confidence Round!</div>
          <div class="big muted">Choose your points on your phone. Within 10% adds them, further off takes them away.</div>
          <div class="donechips">${v.staking.map(p => avatar(p, p.done ? '' : 'no')).join('')}</div></div>`;
        return;
      }
      const room = v.room ? `<div class="pill">🏠 About this room: from ${v.room} players' lobby answers</div>` : '';
      const q = `<div class="prompt">${esc(v.q)}</div>`;
      const fmt = n => Number(n).toLocaleString();
      if (v.phase === 'guess') {
        const how = { range: 'Give a low and a high number: a tighter range scores more', over: 'Closest without going over scores 1000', confidence: 'Within 10% wins your points' }[v.kind] || '';
        $main.innerHTML = `<div class="center grow" style="gap:26px">${room}${q}${how ? `<div class="big muted" style="font-size:26px">${esc(how)}</div>` : ''}
          ${v.hint ? `<div class="gs-hint">💡 Hint: between ${fmt(v.hint.lo)} and ${fmt(v.hint.hi)}${v.unit ? ' ' + esc(v.unit) : ''}</div>` : '<div class="big muted" style="font-size:24px">Guess on your phone</div>'}${doneChips(v)}</div>`;
        return;
      }
      // Reveal: avatars drop onto a number line, then the answer flag lands.
      const gains = Object.fromEntries(v.ranked.map(r => [r.id, r.gained]));
      const rows = v.ranked.map((r, i) => {
        const guess = r.hi != null ? `${fmt(r.n)}–${fmt(r.hi)}` : fmt(r.n);
        const tag = r.exact ? '🎯 Exact!' : v.kind === 'over' && r.n > v.answer ? 'Over!' : v.kind === 'range' ? (r.hit ? 'Inside' : 'Missed') : '';
        const stake = v.kind === 'confidence' && r.stake ? `<span class="${r.stake > 0 ? 'gain' : 'loss'}">${r.stake > 0 ? '+' : ''}${r.stake} 🎯</span>` : '';
        return `<div class="brow" style="font-size:22px;animation:pop .3s ${1.6 + i * 0.1}s backwards">${avatar(r)}<span>${esc(r.name)}</span><span class="muted">${guess}</span>${tag ? `<span class="pill">${tag}</span>` : ''}<span class="grow"></span>${stake}<span class="gain">+${r.pts}</span></div>`;
      }).join('');
      $main.innerHTML = `<div class="split"><div class="center" style="gap:16px">${room}${q}
        <div class="huge gs-answer">${fmt(v.answer)} <span style="font-size:.4em">${esc(v.unit)}</span></div>
        ${numberLine(v)}${v.note ? `<div class="gs-note">💡 ${esc(v.note)}</div>` : ''}<div class="bars" style="width:100%">${rows}</div></div>${boardHtml(v.board, 'Leaderboard', gains)}</div>`;
      if (v.exact && gsCheer !== v.round) { gsCheer = v.round; setTimeout(confetti, 1600); }
    },

    // Finish the Verse (Phase 7c): a scroll per age group; the reference shows at halfway; the reveal
    // shows the whole verse in the host's chosen version, the reference and who got it.
    verse(v) {
      const kindPill = { speed: `⚡ Speed round ${v.step}/${v.steps}`, review: '🔁 Review: most missed', confidence: '🎯 Confidence Round' }[v.kind] || '';
      header(v, `${kindPill ? `<span class="pill">${esc(kindPill)}</span>` : ''}<span class="pill">📖 ${esc(v.version || '')}</span>`);
      if (v.phase === 'intro') { $main.innerHTML = introHtml(v, '📜 Finish the verse · 🧩 Put the words in order · 📚 Name the book for +250'); return; }
      if (v.phase === 'stake') {
        say(`verse|${v.round}|stake`, [line('trivia.confidence')]);
        $main.innerHTML = `<div class="center grow" style="gap:26px"><div class="ge" style="font-size:110px">🎯</div><div class="huge">Confidence Round!</div>
          <div class="big muted">Choose your points on your phone: right adds them, wrong takes them away.</div>
          <div class="donechips">${v.staking.map(p => avatar(p, p.done ? '' : 'no')).join('')}</div></div>`;
        return;
      }
      const reveal = v.phase === 'reveal';
      const kids = v.cards.find(c => c.tier === 'easy');
      if (!reveal && kids && kids.voice) say(`verse|${v.round}|${v.step}`, [[FJ.questionLine(kids.voice), kids.prompt.replace(/_+/g, 'blank')]]);
      const how = { blank: 'Pick the missing word', choice: 'Pick the ending', tiles: 'Put the words in order', start: 'How does it start?' };
      const fmt = c => esc(c.prompt).replace(/_{2,}/g, '<span class="v-blank">_____</span>');
      const prompt = c => c.mode === 'start' ? `<span class="v-gap">…</span> ${fmt(c)}` : c.mode === 'blank' ? fmt(c) : `${fmt(c)} <span class="v-gap">…</span>`;
      const who = c => (v.results || []).filter(r => r.tier === c.tier);
      const cards = v.cards.map((c, i) => `<div class="qcard vscroll${v.cards.length > 1 ? ' multi' : ''}" style="animation-delay:${i * 120}ms">
          <div class="row" style="gap:8px"><span class="pill tier">${c.label === 'Kids' ? '👶' : c.label === 'Teens' ? '🧑' : '🧓'} ${esc(c.label)}</span>${reveal ? '' : `<span class="muted">${how[c.mode]}</span>`}</div>
          <div class="q vtext">${reveal ? esc(c.full) : prompt(c)}</div>
          ${c.ref ? `<div class="ref vref">${esc(c.ref)}</div>` : '<div class="ref muted">Reference at halfway…</div>'}
          ${reveal ? `<div class="vwho">${who(c).map(r => `<span class="vgot ${r.correct ? 'ok' : 'no'}">${avatar(r)}${r.correct ? '✓' : '✗'}${r.bookOk ? ' 📚' : ''}</span>`).join('')}</div>` : ''}
        </div>`).join('');
      const body = `<div class="qwrap" style="grid-template-columns:repeat(${v.cards.length},1fr);flex:1;min-height:0">${cards}</div>`;
      if (reveal) {
        const gains = Object.fromEntries(v.results.filter(r => r.gained > 0).map(r => [r.id, r.gained]));
        const notes = v.results.filter(r => r.gained < 0).map(r => `<div class="tnote">${avatar(r)} ${esc(r.name)} ${r.gained}</div>`).join('');
        $main.innerHTML = `<div class="split">${body}<div class="col" style="gap:12px;min-height:0">${boardHtml(v.board, v.final ? 'Final standings' : 'Leaderboard', gains)}${notes}</div></div>`;
      } else $main.innerHTML = `<div class="col grow" style="gap:14px;min-height:0">${body}<div class="center">${doneChips(v)}</div></div>`;
    },

    // Who Said It? (Phase 7d): a card per age group. Who said it, speaker → quote, true or false, odd one
    // out, said to whom, and the clue round (a new quote every 6 s). The reveal shows the speaker's
    // portrait, the reference, a line of context, who it was said to, and who got it.
    whosaid(v) {
      const modePill = { quote: '🗣️ Which did they say?', tf: '✔️ True or false', odd: '🔎 Odd one out', whom: '👂 Said to whom?', clue: `🧩 Clue round ${v.clues}/${v.clueTotal}` }[v.mode] || '';
      header(v, `${v.final ? '<span class="pill">🎯 Confidence Round</span>' : modePill ? `<span class="pill">${esc(modePill)}</span>` : ''}<span class="pill">📖 ${esc(v.version || '')}</span>`);
      if (v.phase === 'intro') { $main.innerHTML = introHtml(v, '🗣️ Who said it? · 👂 Name who it was said to for +250 · 🧩 Clue round'); return; }
      if (v.phase === 'stake') {
        say(`whosaid|${v.round}|stake`, [line('trivia.confidence')]);
        $main.innerHTML = `<div class="center grow" style="gap:26px"><div class="ge" style="font-size:110px">🎯</div><div class="huge">Confidence Round!</div>
          <div class="big muted">Choose your points on your phone: right adds them, wrong takes them away.</div>
          <div class="donechips">${v.staking.map(p => avatar(p, p.done ? '' : 'no')).join('')}</div></div>`;
        return;
      }
      const reveal = v.phase === 'reveal';
      if (!reveal) {
        const kids = v.cards.find(c => c.tier === 'easy');
        const cue = { quote: 'ws.quote', tf: 'ws.tf', odd: 'ws.odd', whom: 'ws.whom', clue: 'ws.clue' }[v.mode] || (v.round === 1 ? 'ws.whomBonus' : null);
        const lines = cue ? [line(cue)] : [];
        if (kids && kids.voice) lines.push([FJ.questionLine(kids.voice), kids.prompt]);
        if (lines.length) say(`whosaid|${v.round}`, lines);
      }
      const how = c => { const n = c.claim ? c.claim.text : ''; return { who: 'Who said it?', quote: `Which one did ${n} say?`, tf: `Did ${n} say this?`,
        odd: `Three were said by ${n}. Which one wasn’t?`, whom: `${n} said this. To whom?`, clue: 'Who is speaking?' }[c.mode]; };
      const q = t => `<span class="wsq">“${esc(t)}”</span>`;
      const quoteList = ['quote', 'odd'];
      const who = c => (v.results || []).filter(r => r.tier === c.tier);
      const opt = (c, o, i) => {
        const cls = reveal ? (i === c.answer ? 'right' : 'dim') : '';
        if (quoteList.includes(c.mode)) return `<div class="wsopt quote ${cls}"><span class="shape">${FJ.SHAPES[i]}</span><span>“${esc(o.text)}”${reveal && c.notes[i] ? `<em> — ${esc(c.notes[i].who)}</em>` : ''}</span></div>`;
        return `<div class="wsopt ${cls}">${o.sid ? FJ.portrait(o.sid, o.text, 'sm') : `<span class="shape">${FJ.SHAPES[i]}</span>`}<span>${esc(o.text)}</span></div>`;
      };
      const cards = v.cards.map((c, i) => {
        const top = c.mode === 'clue' ? `<ol class="wsclues">${c.clues.map(t => `<li>${q(t)}</li>`).join('')}</ol>`
          : quoteList.includes(c.mode) ? `<div class="wsclaim">${FJ.portrait(c.claim.sid, c.claim.text, 'md')}<b>${esc(c.claim.text)}</b></div>`
          : `<div class="q vtext">${q(c.prompt)}</div>${c.claim && c.mode === 'tf' ? `<div class="wsclaim">${FJ.portrait(c.claim.sid, c.claim.text, 'md')}<b>${esc(c.claim.text)}?</b></div>` : ''}`;
        const rev = reveal ? `<div class="wsrev">${FJ.portrait(c.speaker.sid, c.speaker.text, 'md')}<div><b>${esc(c.speaker.text)}</b>${c.to ? ` to ${esc(FJ.toWhom(c.to))}` : ''}<div class="ref vref">${esc(c.ref)}</div><div class="muted">${esc(c.context)}</div></div></div>
          <div class="vwho">${who(c).map(r => `<span class="vgot ${r.correct ? 'ok' : 'no'}">${avatar(r)}${r.correct ? '✓' : '✗'}${r.whomOk ? ' 👂' : ''}</span>`).join('')}</div>` : '';
        return `<div class="qcard vscroll ws${v.cards.length > 1 ? ' multi' : ''}" style="animation-delay:${i * 120}ms">
          <div class="row" style="gap:8px"><span class="pill tier">${c.label === 'Kids' ? '👶' : c.label === 'Teens' ? '🧑' : '🧓'} ${esc(c.label)}</span><span class="muted">${esc(how(c))}</span></div>
          ${top}<div class="wsopts${c.options.length === 2 ? ' two' : ''}${quoteList.includes(c.mode) ? ' quotes' : ''}">${c.options.map((o, k) => opt(c, o, k)).join('')}</div>${rev}</div>`;
      }).join('');
      const body = `<div class="qwrap" style="grid-template-columns:repeat(${v.cards.length},1fr);flex:1;min-height:0">${cards}</div>`;
      if (reveal) {
        const gains = Object.fromEntries(v.results.filter(r => r.gained > 0).map(r => [r.id, r.gained]));
        const notes = v.results.filter(r => r.gained < 0 || r.swapWith).map(r => `<div class="tnote">${avatar(r)} ${esc(r.name)} ${r.swapWith ? `🔄 swapped with ${esc(r.swapWith.name)}` : r.gained}</div>`).join('');
        $main.innerHTML = `<div class="split">${body}<div class="col" style="gap:12px;min-height:0">${boardHtml(v.board, v.final ? 'Final standings' : 'Leaderboard', gains)}${notes}</div></div>`;
      } else {
        const pw = (v.powered || []).map(p => `<span class="pill${p.power === 'swap' ? ' pswap' : ''}">${avatar(p)} ${{ fifty: '✂️ 50/50', double: '2× Double', swap: '🔄 Swap' }[p.power]}</span>`).join('');
        $main.innerHTML = `<div class="col grow" style="gap:14px;min-height:0">${body}<div class="center">${doneChips(v)}${pw ? `<div class="row" style="gap:8px;margin-top:8px">${pw}</div>` : ''}</div></div>`;
      }
    },

    kart(v) {
      // Garage (owner, Phase 8b): every phone picks a kart body; the TV shows the picks and who is ready.
      if (v.phase === 'garage') {
        if (race) { race.stop(); race = null; }
        header(v);
        const trackName = v.mode === 'balloon' ? `${TRACK_DEFS[v.track].name} arena` : TRACK_DEFS[v.track].name;
        const rows = v.racers.map(r => {
          const b = BODIES.find(x => x.id === r.body) || BODIES[0];
          return `<div class="garage-row${r.ready ? ' ready' : ''}" data-pid="${esc(r.id)}">${avatar(r)}<b>${esc(r.name)}</b>
            ${bodyCard(b)}<span class="garage-bname">${esc(b.name)}</span><em>${r.ready ? '✅ Ready' : '…picking'}</em></div>`;
        }).join('');
        $main.innerHTML = `<div class="garage"><div class="garage-mode"><span class="garage-emoji">${esc(v.modeEmoji)}</span><div><h2>${esc(v.modeName)} · ${esc(trackName)}</h2>
          <p class="muted">${esc(v.modeBlurb)}</p></div></div><h3>🔧 Garage: pick your kart on your phone</h3><div class="garage-list">${rows}</div></div>`;
        return;
      }
      $header.innerHTML = '';
      if (race && race.id === v.raceId) return;
      if (race) race.stop();
      $main.innerHTML = `<div class="kartstage"></div>`;
      const opts = { id: v.raceId, racers: v.racers, laps: v.laps, track: v.track, seed: v.seed, sfx: FJ.sfx, mode: v.mode,
        autopilot: new URLSearchParams(location.search).has('autopilot') };
      const cbs = { tick: m => socket.emit('hostfast', m), done: r => socket.emit('hostact', { t: 'kartDone', ...r }) };
      race = v.mode === 'balloon'
        ? startBalloonPop($main.querySelector('.kartstage'), { ...opts, theme: v.track }, cbs)
        : startKart($main.querySelector('.kartstage'), opts, cbs);
      FJ.race = race; // read by test/kart_test.py
    },
  };

  /** A kart body's card art, or its emoji until the art exists. */
  function bodyCard(b) {
    const u = FJ.slotUrl && FJ.slotUrl(`kart.body.${b.id}.card`);
    return u ? `<img class="garage-body" src="${esc(u)}" alt="${esc(b.name)}">` : `<span class="garage-body">${b.emoji}</span>`;
  }

  /** Confetti for the winner spotlight (plain CSS, no art needed). */
  function confetti() {
    const box = document.createElement('div'); box.className = 'confetti';
    const colors = ['#facc15', '#ef4444', '#22c55e', '#3b82f6', '#a855f7', '#f97316'];
    for (let i = 0; i < 80; i++) {
      const p = document.createElement('i');
      p.style.left = Math.random() * 100 + '%'; p.style.background = colors[i % colors.length];
      p.style.animationDelay = Math.random() * 0.8 + 's'; p.style.animationDuration = 2 + Math.random() * 1.5 + 's';
      box.appendChild(p);
    }
    document.body.appendChild(box); setTimeout(() => box.remove(), 4500);
  }
  function paintWall() { $main.querySelectorAll('canvas.wall').forEach(c => FJ.drawAll(c, wall[c.dataset.i])); }
  /** Draw each Doodle Duel drawing into its frame on the TV. */
  function paintDoodles() { $main.querySelectorAll('canvas.doodle').forEach(c => FJ.drawAll(c, doodles.imgs[c.dataset.pid])); }
  window.addEventListener('fj-art', () => { paintDoodles(); paintWall(); });

  function redrawSketch() {
    const c = sketch.canvas; if (!c) return;
    FJ.drawAll(c, sketch.strokes);
  }
  // Sticker art that finishes loading after a stroke arrived: draw it again.
  window.addEventListener('fj-art', () => redrawSketch());
})();
