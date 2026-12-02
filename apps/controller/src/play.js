// Phone / iPad game screens (legacy, embedded until each game's own phase rebuilds it).
// The React shell (src/App.tsx) owns joining, the lobby and the final screen, and shows
// this one only while a game is running.
import { startGamepad as startKartPad, kartProgress } from './gamepad.ts';
import { BODIES, unlockedBodies } from '@famjam/kart';

(function () {
  const { esc, avatar, timerHtml } = FJ;
  const socket = FJ.socket; // shared with the React shell (see setup.ts)
  const $app = document.getElementById('legacy');
  let state = null, lastSig = '';
  // Drawing pads by key, kept across re-renders while their drawing phase lasts. A pad
  // that is off screen after a render is dropped, so the next game's round 1 starts blank.
  const pads = {};
  const dropPads = () => { for (const k in pads) if (!pads[k].el.isConnected) delete pads[k]; };
  let tlPick = []; let tlKey = ''; let tlDrag = null; let tlPending = null;
  let mlPick = null; let mlKey = ''; // Most Likely To: the player picked before the prediction
  // Sketch & Guess: the live drawing on a guesser's phone (strokes arrive from the server).
  const watch = { key: '', strokes: [], canvas: null, hidden: false };
  function watchCanvas() {
    if (!watch.canvas) { watch.canvas = document.createElement('canvas'); watch.canvas.className = 'pad watch'; watch.canvas.width = watch.canvas.height = 600; }
    return watch.canvas;
  }
  const redrawWatch = () => { if (watch.canvas) FJ.drawAll(watch.canvas, watch.hidden ? [] : watch.strokes); };
  socket.on('sketchSync', d => { watch.key = d.round + '.' + d.step; watch.strokes = d.strokes.slice(); watch.hidden = false; redrawWatch(); });
  socket.on('sketch', m => {
    if (m.t === 'clear') watch.strokes = [];
    else if (m.t === 'undo') watch.strokes = watch.strokes.filter(s => s.id !== m.id);
    else if (m.t === 'hidden') { watch.hidden = true; watch.strokes = []; }
    else if (m.t === 'stroke') { watch.strokes.push(m.s); if (watch.canvas && !watch.hidden) { FJ.drawStroke(watch.canvas.getContext('2d'), m.s, watch.canvas.width); return; } }
    redrawWatch();
  });
  window.addEventListener('fj-art', redrawWatch);
  const watchHtml = v => (v.hidden ? '<div class="pad watch center" style="display:flex;align-items:center;justify-content:center;color:#555">🚩 This drawing was hidden</div>' : '<div id="watchbox"></div>');
  function bindWatch() {
    const box = $app.querySelector('#watchbox'); if (!box) return;
    const c = watchCanvas();
    const v = state.view;
    c.classList.toggle('parchment', v.paper === 'parchment');
    const paperUrl = v.paper === 'parchment' && FJ.slotUrl('frame.parchment');
    c.style.backgroundImage = paperUrl ? `url("${paperUrl}")` : '';
    box.appendChild(c); redrawWatch();
  }
  let gp = null; // gamepad state

  socket.on('view', v => {
    FJ.offset = v.serverNow - Date.now();
    state = v;
    if (v.state !== 'game') { stopGamepad(); lastSig = ''; $app.innerHTML = ''; dropPads(); return; }
    render();
  });
  const reset = () => { stopGamepad(); state = null; lastSig = ''; $app.innerHTML = ''; dropPads(); };
  socket.on('kicked', reset);
  socket.on('roomError', reset);

  const act = msg => socket.emit('act', msg);
  const POWER = { fifty: { icon: '✂️', name: '50/50' }, double: { icon: '2×', name: 'Double' }, swap: { icon: '🔄', name: 'Swap' } };
  // Plays a sound slot (trivia sound questions) if its file exists.
  let audio = null;
  const playSlot = k => { const u = FJ.slotUrl(k); if (!u) return alertMsg('Sound not added yet'); try { if (audio) audio.pause(); audio = new Audio(u); audio.play().catch(() => {}); } catch (e) { /* no audio */ } };
  const vib = ms => { try { navigator.vibrate && navigator.vibrate(ms); } catch (e) { /* not supported */ } };

  function top() {
    const me = state.me;
    return `<div class="top">${avatar(me)}<span class="nm">${esc(me.name)}</span>${me.isLeader ? '<span class="pill" style="font-size:12px">👑 Party leader</span>' : ''}<span class="sc">${me.score ? me.score + ' pts' : ''}</span></div>`;
  }
  function leaderBar() {
    if (!state.me.isLeader || state.state !== 'game') return '';
    return `<div class="leaderbar"><button data-ctl="next">Skip ▶</button><button data-ctl="end">End game</button></div>`;
  }
  $app.addEventListener('click', e => {
    const b = e.target.closest('[data-ctl]'); if (!b) return;
    socket.emit('control', b.dataset.ctl === 'start' ? { t: 'start', game: b.dataset.game } : { t: b.dataset.ctl }, res => { if (res && res.error) alertMsg(res.error); });
  });
  function alertMsg(m) { const d = document.createElement('div'); d.className = 'toast'; d.textContent = m; document.body.appendChild(d); setTimeout(() => d.remove(), 2600); }

  // Only rebuild the screen when this player's view actually changed,
  // so typing and drawing aren't interrupted by other players' actions.
  function render(force) {
    if (!state || !state.me || state.state !== 'game') return;
    const v = state.view;
    const sig = JSON.stringify([v, state.me, state.state]);
    if (!force && sig === lastSig) return;
    lastSig = sig;
    if (v.type !== 'kart') stopGamepad();
    const saved = {};
    $app.querySelectorAll('input[data-keep]').forEach(i => { saved[i.dataset.keep] = i.value; });
    const hadFocus = document.activeElement && document.activeElement.dataset && document.activeElement.dataset.keep;
    (V[v.type] || V.wait)(v);
    dropPads();
    // A screen can fill an input on purpose (Decoy for me): data-filled keeps its value.
    $app.querySelectorAll('input[data-keep]').forEach(i => { if (saved[i.dataset.keep] != null && !i.dataset.filled) i.value = saved[i.dataset.keep]; delete i.dataset.filled; if (hadFocus === i.dataset.keep) i.focus(); });
  }
  function screen(inner, timer, after) {
    $app.innerHTML = `${top()}${leaderBar()}<div class="body">${timer ? `<div class="row" style="justify-content:space-between">${timer}</div>` : ''}${inner}</div>`;
    if (after) after();
  }
  const msg = (e, t, s, cls = '') => `<div class="bigmsg ${cls}"><div class="e">${e}</div><div class="t">${t}</div>${s ? `<div class="s">${s}</div>` : ''}</div>`;
  const resultMsg = (gained, extra = '') => gained > 0 ? msg('🎉', `+${gained} points!`, extra, 'result good') : msg('😅', 'No points this time', extra, 'result bad');
  const roundLine = v => `<span class="pill">Round ${v.round}/${v.rounds}</span>`;
  const timerRow = v => `${roundLine(v)}${timerHtml(v)}`;

  const vtiles = {}; // Finish the Verse: words placed so far, per round, kept across re-renders
  const V = {
    wait(v) { screen(msg('📺', 'Look at the big screen!', esc(v.msg || ''))); },

    quiz(v) {
      if (v.phase === 'intro') return screen(msg('🧠', esc(v.title), 'Get ready…'));
      if (v.phase === 'question') {
        if (v.chosen != null) return screen(msg(FJ.SHAPES[v.chosen], 'Locked in!', 'Fingers crossed…'), timerRow(v));
        screen(`${v.label ? `<span class="pill" style="align-self:flex-start">${esc(v.label)} question</span>` : ''}<h2>${esc(v.q)}</h2>
          <div class="pans">${v.options.map((o, i) => `<button class="ans c${i}" data-ans="${i}"><span class="shape">${FJ.SHAPES[i]}</span><span>${esc(o)}</span></button>`).join('')}</div>`, timerRow(v));
        $app.querySelectorAll('[data-ans]').forEach(b => b.onclick = () => { vib(30); act({ t: 'answer', choice: +b.dataset.ans }); });
        return;
      }
      const right = v.chosen === v.answer;
      screen(right ? msg('✅', 'Correct!', `+${v.gained} points · you're #${v.rank}`, 'result good')
        : msg(v.chosen == null ? '⏰' : '❌', v.chosen == null ? "Time's up!" : 'Not quite', `Answer: <b>${esc(v.options[v.answer])}</b>${v.ref ? ` (${esc(v.ref)})` : ''}<br>You're #${v.rank}`, 'result bad'));
    },

    // Family Trivia and Bible Trivia (packages/engine/src/games/trivia.ts).
    trivia(v) {
      const qLine = `<span class="pill">${v.bonus ? '⭐ Bonus' : v.final ? '🎯 Confidence Round' : `Q ${v.qn}/${v.questions}`}</span>${timerHtml(v)}`;
      if (v.phase === 'intro') {
        const mv = v.memory ? `<div class="memv"><div class="lbl">Memory verse · ${esc(v.memory.translation)}</div><div class="mtext">“${esc(v.memory.text)}”</div><b>${esc(v.memory.ref)}</b></div>` : '';
        return screen(msg(v.emoji, esc(v.title), 'Get ready…') + mv);
      }
      if (v.phase === 'vote') {
        if (v.myVote) return screen(msg('🗳️', 'Vote in!', 'Look at the big screen…'), timerHtml(v));
        screen(`<h2>Round ${v.round}: pick a category</h2><div class="vlist">${v.choices.map(c => `<button data-cat="${esc(c.id)}"><span style="font-size:26px">${esc(c.emoji)}</span> ${esc(c.label)}</button>`).join('')}</div>`, timerHtml(v));
        $app.querySelectorAll('[data-cat]').forEach(b => b.onclick = () => { vib(30); act({ t: 'vote', cat: b.dataset.cat }); });
        return;
      }
      if (v.phase === 'confidence') {
        if (v.stake != null) return screen(msg('🎯', `Points set: ${v.stake}`, 'Final question coming up…'), timerHtml(v));
        const steps = [0, Math.round(v.max / 4), Math.round(v.max / 2), v.max];
        screen(`<h2>Confidence Round!</h2><div class="lbl">Category: ${esc(v.cat.emoji)} ${esc(v.cat.label)}</div>
          <div class="muted">You have ${v.score} points. How sure are you? Put up to ${v.max} on the final question: right adds them, wrong takes them away.</div>
          <div class="stake"><input type="range" id="wr" min="0" max="${v.max}" step="10" value="${steps[2]}"><b id="wn">${steps[2]}</b></div>
          <div class="row wq">${steps.map((n, i) => `<button class="btn ghost" data-w="${n}">${i === 3 ? 'All in' : n}</button>`).join('')}</div>
          <button class="btn primary" id="wb">Confirm my points</button>`, timerHtml(v));
        const r = $app.querySelector('#wr'), n = $app.querySelector('#wn');
        r.oninput = () => { n.textContent = r.value; };
        $app.querySelectorAll('[data-w]').forEach(b => b.onclick = () => { r.value = b.dataset.w; n.textContent = r.value; vib(10); });
        $app.querySelector('#wb').onclick = () => { vib(30); act({ t: 'confidence', n: +r.value }); };
        return;
      }
      if (v.waiting) return screen(msg('⏳', 'Next question is yours', 'Watch the TV for this one.'));
      if (v.phase === 'question') {
        if (v.sitOut) return screen(msg('🤫', 'That one is yours!', 'Sit back and watch your family guess.'), qLine);
        if (v.chosen != null) return screen(msg(FJ.SHAPES[v.chosen], 'Locked in!', v.armed ? `${POWER[v.armed].icon} ${POWER[v.armed].name} on` : v.final ? `On the line: ${v.stake}` : 'Fingers crossed…'), qLine);
        const media = (v.img ? `<div class="qmedia">${FJ.artHtml(v.img, 'Picture')}</div>` : '') + (v.snd ? `<button class="btn ghost" id="replay">🔊 Play the sound</button>` : '');
        const badge = v.final ? `<span class="pill">🎯 On the line: ${v.stake}</span>` : v.penalty ? `<span class="pill" style="background:rgba(239,68,68,.35)">Round 3: wrong answers -100</span>` : '';
        const opt = (o, i) => v.hidden.includes(i) ? ''
          : `<button class="ans c${i}" data-ans="${i}">${v.pics ? FJ.artHtml(v.pics[i], o, 'pa') : `<span class="shape">${FJ.SHAPES[i]}</span>`}<span>${esc(o)}</span></button>`;
        const powers = v.powers.length || v.armed ? `<div class="powers">${['fifty', 'double', 'swap'].map(k => {
          const off = !v.powers.includes(k) || !!v.armed || (k === 'swap' && !v.canSwap) || (k === 'fifty' && v.options.length <= 2);
          return `<button class="pw${v.armed === k ? ' on' : ''}" data-pw="${k}" ${off ? 'disabled' : ''}><span>${POWER[k].icon}</span>${POWER[k].name}</button>`;
        }).join('')}</div>` : '';
        screen(`<div class="row" style="gap:8px;flex-wrap:wrap">${v.label ? `<span class="pill">${esc(v.label)}</span>` : ''}<span class="pill">${esc(v.cat.emoji)} ${esc(v.cat.label)}</span>${badge}</div>
          ${media}<h2>${esc(v.q)}</h2><div class="pans${v.options.length - v.hidden.length === 2 ? ' two' : ''}">${v.options.map(opt).join('')}</div>${powers}`, qLine);
        $app.querySelectorAll('[data-ans]').forEach(b => b.onclick = () => { vib(30); act({ t: 'answer', choice: +b.dataset.ans }); });
        $app.querySelectorAll('[data-pw]:not([disabled])').forEach(b => b.onclick = () => { vib(20); act({ t: 'power', kind: b.dataset.pw }); });
        const rp = $app.querySelector('#replay');
        if (rp) rp.onclick = () => playSlot(v.snd);
        return;
      }
      // Reveal.
      if (v.sitOut) return screen(msg('👪', 'How well do they know you?', `Answer: <b>${esc(v.options[v.answer])}</b>`));
      const extra = [
        `Answer: <b>${esc(v.options[v.answer])}</b>${v.ref ? ` (${esc(v.ref)})` : ''}`,
        v.quote ? `<i>“${esc(v.quote)}”</i>` : '',
        v.swap ? `🔄 Swapped with ${esc(v.swap.name)}: your ${v.swap.before} for their ${v.gained}` : '',
        v.correct && v.streak > 1 ? `🔥 ${v.streak} in a row` : '',
        `You're #${v.rank}`,
      ].filter(Boolean).join('<br>');
      if (v.correct) return screen(msg('✅', `Correct! +${v.gained}`, extra, 'result good'));
      screen(msg(v.chosen == null ? '⏰' : '❌', v.chosen == null ? "Time's up!" : v.gained < 0 ? `Not quite · ${v.gained}` : 'Not quite', extra, 'result bad'));
    },

    decoy(v) {
      const head = `<span class="pill">Round ${v.round}/${v.rounds}${v.final ? ' · Final ×3' : ''}</span>${timerHtml(v)}`;
      if (v.phase === 'intro') return screen(msg('📦', 'Mystery time!', 'Write decoys that sound real. Spot the real answer.'));
      if (v.sitOut) return screen(msg('🤫', 'That one is yours!', 'Sit back and watch your family guess.'), head);
      // Big answer cards with a heart: one like per round, worth +100 to whoever wrote it.
      const hearts = (list, intro) => `<div class="lbl">${intro}</div><div class="bcards">${list.map(o => `<div class="bcard${v.voted === o.id ? ' picked' : ''}">
          <span class="bt">${esc(o.text)}</span><button class="heart${v.liked === o.id ? ' on' : ''}" data-like="${o.id}" ${v.liked ? 'disabled' : ''} aria-label="Like">${v.liked === o.id ? '❤️' : '🤍'}</button></div>`).join('')}</div>`;
      const bindHearts = () => $app.querySelectorAll('[data-like]:not([disabled])').forEach(b => b.onclick = e => { e.stopPropagation(); vib(20); act({ t: 'like', id: b.dataset.like }); });
      if (v.phase === 'write') {
        if (v.submitted) return screen(msg('✍️', 'Decoy sent!', `"${esc(v.submitted)}"${v.knew ? '<br>You knew the real answer: +500 at the reveal!' : ''}`), head);
        screen(`<h2>${esc(v.prompt)}</h2>
          ${v.knew ? `<div class="pill knew">😮 You know the real answer! +500 at the reveal. Now write a decoy for the others.</div>` : `<div class="lbl">Write a decoy: a made-up answer that sounds real.</div>`}
          <input class="field" id="bt" data-keep="decoy${v.round}" maxlength="40" autocomplete="off" placeholder="Your decoy">
          <div class="row" style="gap:10px">${v.canSuggest ? '<button class="btn" id="suggest">🎲 Decoy for me</button>' : ''}<button class="btn primary grow" id="bs">Submit</button></div>`, head);
        const input = $app.querySelector('#bt');
        // A new suggestion fills the box once; the player can still edit it.
        if (v.suggest && V._sug !== v.suggest) { V._sug = v.suggest; input.value = v.suggest; input.dataset.filled = '1'; }
        const send = () => { const t = input.value.trim(); if (t) act({ t: 'write', text: t }); };
        $app.querySelector('#bs').onclick = send;
        const sug = $app.querySelector('#suggest'); if (sug) sug.onclick = () => { vib(15); act({ t: 'suggest' }); };
        input.onkeydown = e => { if (e.key === 'Enter') send(); };
        return;
      }
      if (v.phase === 'vote') {
        if (v.knew) { screen(msg('😎', 'You knew it!', 'You skip the vote. Like your favorite decoy:') + hearts(v.likeable, ''), head); return bindHearts(); }
        if (v.voted) { screen(msg('🗳️', 'Vote in!', 'Look at the big screen…') + hearts(v.likeable, 'Like your favorite decoy (+100 to its writer):'), head); return bindHearts(); }
        screen(`<h2>${esc(v.prompt)}</h2><div class="lbl">Tap the REAL answer. Tap 🤍 to like a funny decoy.</div><div class="bcards">${v.options.map(o => `<div class="bcard" data-v="${o.id}" role="button">
            <span class="bt">${esc(o.text)}</span><button class="heart${v.liked === o.id ? ' on' : ''}" data-like="${o.id}" ${v.liked ? 'disabled' : ''} aria-label="Like">${v.liked === o.id ? '❤️' : '🤍'}</button></div>`).join('')}</div>`, head);
        $app.querySelectorAll('[data-v]').forEach(b => b.onclick = () => { vib(30); act({ t: 'vote', id: b.dataset.v }); });
        return bindHearts();
      }
      if (!v.done) { screen(msg('📦', 'Watch the TV!', 'The box is opening…') + hearts(v.likeable, v.liked ? 'Thanks for the like!' : 'Still time to like a decoy:')); return bindHearts(); }
      const how = v.knew ? 'You knew it!' : v.found ? 'You found it!' : v.voted ? 'You picked a decoy!' : '';
      screen(resultMsg(v.gained, `${how ? how + '<br>' : ''}The real answer: <b>${esc(v.truth)}</b>`));
    },

    doodle(v) {
      if (v.phase === 'intro') return screen(msg('🎨', 'Doodle Duel', 'Get your drawing finger ready!'));
      if (v.phase === 'write') {
        if (!v.writer) return screen(msg('✍️', `${esc(v.writerName)} is writing this round's prompt…`, 'Get ready to draw it!'), timerRow(v));
        screen(`<h2>You write the prompt!</h2><div class="muted">Everyone will draw what you type. Keep it kind and silly.</div>
          <input class="field" id="wp" data-keep="dprompt" maxlength="60" autocomplete="off" placeholder="e.g. A turtle on roller skates">
          <button class="btn primary" id="wps">Use this prompt</button>`, timerRow(v));
        const send = () => { const t = $app.querySelector('#wp').value.trim(); if (!t) return alertMsg('Type a prompt first!'); act({ t: 'prompt', text: t }); };
        $app.querySelector('#wps').onclick = send;
        $app.querySelector('#wp').onkeydown = e => { if (e.key === 'Enter') send(); };
        return;
      }
      if (v.phase === 'draw') {
        if (v.submitted) return screen(msg('🖼️', 'Masterpiece sent!', 'Waiting for the other artists…'), timerRow(v));
        const key = 'doodle' + v.round;
        const pad = pads[key] || (pads[key] = FJ.createPad({ stickers: v.stickers || 'family', base: v.base || [] }));
        const twist = v.twistText;
        screen(`${twist ? `<div class="pill" style="align-self:flex-start;background:rgba(250,204,21,.3)">${twist}</div>` : ''}<h2>Draw: ${esc(v.prompt)}</h2>${v.writtenBy ? `<div class="muted">Prompt by ${esc(v.writtenBy)}</div>` : ''}
          <div id="padbox"></div><input class="field" id="cap" data-keep="caption" maxlength="60" autocomplete="off" placeholder="Caption (optional)"><button class="btn primary" id="ds">I'm done!</button>`, timerRow(v));
        $app.querySelector('#padbox').appendChild(pad.el);
        const submit = () => act({ t: 'submit', strokes: pad.toStrokes(), caption: ($app.querySelector('#cap') || {}).value || '' });
        $app.querySelector('#ds').onclick = () => { if (pad.isEmpty()) return alertMsg('Draw something first!'); submit(); };
        // Auto-submit right before time runs out.
        clearTimeout(V._auto);
        if (v.endsAt) V._auto = setTimeout(() => { if (!pad.isEmpty() && state.view.type === 'doodle' && state.view.phase === 'draw' && !state.view.submitted) submit(); }, Math.max(0, v.endsAt - (Date.now() + FJ.offset) - 1200));
        return;
      }
      if (v.phase === 'vote') {
        if (!v.left.length) return screen(msg('❤️', 'Votes in!', 'Watch the TV for the winners.'), timerRow(v));
        const CAT = [['funny', '😂 Funniest'], ['art', '🎨 Best Art'], ['creative', '💡 Most Creative']];
        screen(`<h2>Vote in all three!</h2><div class="muted">Match the numbers on the TV</div>
          ${CAT.map(([c, label]) => `<div class="lbl">${label}${v.voted[c] ? ' ✅' : ''}</div><div class="numgrid">${v.choices.map(ch => `<button data-cat="${c}" data-p="${ch.pid}" ${ch.mine || v.voted[c] ? 'disabled' : ''} style="${v.voted[c] === ch.pid ? 'outline:3px solid var(--gold)' : ch.mine ? 'opacity:.3' : v.voted[c] ? 'opacity:.5' : ''}">${ch.num}${ch.mine ? '<div style="font-size:12px">yours</div>' : ''}</button>`).join('')}</div>`).join('')}
          <div class="row" style="flex-wrap:wrap;gap:6px;align-items:center"><span class="muted" style="font-size:14px">🚩 Not OK?</span>${v.choices.filter(ch => !ch.mine).map(ch => `<button class="btn ghost" data-flag="${ch.pid}" style="padding:4px 10px;font-size:14px" ${ch.flagged ? 'disabled' : ''}>${ch.flagged ? '🚩' : ''}${ch.num}</button>`).join('')}</div>`, timerRow(v));
        $app.querySelectorAll('[data-cat][data-p]:not([disabled])').forEach(b => b.onclick = () => { vib(30); act({ t: 'vote', cat: b.dataset.cat, pid: b.dataset.p }); });
        $app.querySelectorAll('[data-flag]:not([disabled])').forEach(b => b.onclick = () => { if (confirm('Flag this drawing as not OK? If most players flag it, it is hidden.')) act({ t: 'flag', pid: b.dataset.flag }); });
        return;
      }
      screen(resultMsg(v.gained, ''));
    },

    sketch(v) {
      const bible = v.bible;
      if (v.phase === 'intro') return screen(msg(bible ? '🕊️' : '✏️', bible ? 'Bible Sketch' : 'Sketch & Guess', 'Watch the TV and guess fast!'));
      if (v.phase === 'wall') return screen(msg('🖼️', 'The story wall', 'Look at the TV: every drawing from this game.'));
      if (v.phase === 'reveal') return screen(msg('💡', `It was: ${esc(v.word)}`, v.role === 'guesser' ? (v.correct ? `You got it! +${v.gained}` : 'Better luck next round') : v.role === 'drawer' ? (v.hidden ? 'Your drawing was hidden, so no points for it.' : `${v.correctCount} player(s) guessed it`) : ''));
      if (v.phase === 'pick') {
        if (!v.offers) return screen(msg('🤔', `${esc(v.drawerName)} is choosing a word…`, ''), timerRow(v));
        const label = { easy: 'Easy', medium: 'Medium', hard: 'Hard' };
        screen(`<h2>Pick a word to draw</h2><div class="muted">Harder words pay more points</div>
          <div class="vlist">${v.offers.map((o, i) => `<button class="btn ${o.tier === 'hard' ? 'primary' : ''}" data-pick="${i}" style="display:flex;justify-content:space-between"><span>${esc(o.w)}</span><span class="pill">${label[o.tier]} ×${o.mult}</span></button>`).join('')}</div>`, timerRow(v));
        $app.querySelectorAll('[data-pick]').forEach(b => b.onclick = () => { vib(30); act({ t: 'pick', i: +b.dataset.pick }); });
        return;
      }
      if (v.role === 'drawer') {
        const key = 'sketch' + v.round + '.' + (v.chain ? v.chain.step : 0);
        const pad = pads[key] || (pads[key] = FJ.createPad({
          stickers: v.stickers || 'family', paper: v.paper || 'white',
          onStroke: s => socket.emit('fast', { t: 'stroke', s }), onUndo: id => socket.emit('fast', { t: 'undo', id }), onClear: () => socket.emit('fast', { t: 'clear' }),
        }));
        // Patch in place while drawing so a re-render never interrupts a stroke.
        const cc = $app.querySelector('#cc');
        if (pad.el.isConnected && cc && $app.dataset.word === v.word) {
          cc.textContent = `✅ ${v.correctCount} guessed so far`;
          const sk = $app.querySelector('#skipw'); if (sk && !v.canSkip) sk.remove();
          return;
        }
        if (pad.el.isConnected && $app.dataset.word !== v.word) pad.clear(); // free skip: a clean page for the new word
        $app.dataset.word = v.word;
        const what = v.chain ? `Scene ${v.chain.step} of ${v.chain.of}` : 'Draw this — no letters or numbers!';
        screen(`<div class="lbl">${what}</div><h2 style="color:var(--gold)">${esc(v.word)}</h2><div id="padbox"></div>
          <div class="row" style="justify-content:space-between"><span class="muted" id="cc">✅ ${v.correctCount} guessed so far</span>${v.canSkip ? '<button class="btn ghost" id="skipw" style="padding:8px 14px">⏭️ New word (free, once)</button>' : ''}</div>`, timerRow(v));
        $app.querySelector('#padbox').appendChild(pad.el);
        const sk = $app.querySelector('#skipw'); if (sk) sk.onclick = () => act({ t: 'skipWord' });
        return;
      }
      $app.dataset.word = '';
      if (v.role === 'waiting') return screen(msg('📜', `You draw scene ${v.chain.mine}`, `Scene ${v.chain.step} of ${v.chain.of} is being drawn. Get ready!`), timerRow(v));
      if (v.role === 'watching') return screen(`${watchHtml(v)}<div class="muted center">The other team is guessing this one. Watch and cheer!</div>`, timerRow(v), bindWatch);
      if (v.correct) return screen(msg('🎯', 'You got it!', `+${v.gained} points`, 'result good'), timerRow(v));
      if (v.missed) return screen(`${watchHtml(v)}<div class="center muted">Not that one. Watch the others guess!</div>`, timerRow(v), bindWatch);
      const hintRow = `<div class="center"><div class="muted">${esc(v.drawerName)} is drawing${v.chain ? ` · scene ${v.chain.step} of ${v.chain.of}` : ''}…</div>
        ${v.book ? `<div class="pill">📖 ${esc(v.book)}</div>` : ''}<div class="hint" style="font-size:26px;letter-spacing:6px">${esc(v.hint)}</div></div>`;
      const flag = v.hidden ? '' : `<button class="btn ghost" id="flag" style="padding:6px 12px;font-size:14px" ${v.flagged ? 'disabled' : ''}>${v.flagged ? '🚩 Flagged' : '🚩 Flag drawing'}</button>`;
      if (v.options) {
        screen(`${watchHtml(v)}${hintRow}<div class="numgrid" style="grid-template-columns:1fr 1fr">${v.options.map((o, i) => `<button data-opt="${i}" style="font-size:18px">${esc(o)}</button>`).join('')}</div>${flag}`, timerRow(v), bindWatch);
        $app.querySelectorAll('[data-opt]').forEach(b => b.onclick = () => { vib(30); act({ t: 'guess', choice: +b.dataset.opt }); });
      } else {
        screen(`${watchHtml(v)}${hintRow}
          ${v.close ? `<div class="pill" style="background:rgba(250,204,21,.35)">🔥 So close! "${esc(v.close)}"</div>` : ''}
          <input class="field" id="gt" data-keep="guess" maxlength="40" autocomplete="off" autocorrect="off" placeholder="Type your guess">
          <div class="row"><button class="btn primary grow" id="gs">Guess</button>${flag}</div>
          <div class="vlist">${v.mine.slice().reverse().map(g => `<div class="pill" style="background:rgba(239,68,68,.35)">❌ ${esc(g)}</div>`).join('')}</div>`, timerRow(v), bindWatch);
        const send = () => { const i = $app.querySelector('#gt'); const t = i.value.trim(); if (t) { act({ t: 'guess', text: t }); i.value = ''; i.focus(); } };
        $app.querySelector('#gs').onclick = send;
        $app.querySelector('#gt').onkeydown = e => { if (e.key === 'Enter') send(); };
      }
      const f = $app.querySelector('#flag'); if (f) f.onclick = () => { if (confirm('Flag this drawing as not OK? If most players flag it, it is hidden.')) act({ t: 'flag' }); };
    },

    // Bible Timeline (Phase 7e): drag the cards onto the timeline (earliest at the top), or tap them in
    // order. Tap a placed card to take it back. Then "Submit order", or "Lock it in" (+500 if perfect,
    // −500 if not; ×2 in the Grand Timeline).
    timeline(v) {
      if (v.phase === 'intro') return screen(msg('⏳', 'Bible Timeline', 'Earliest event at the top!'));
      const kindPill = { story: '📖 One story', life: '👤 One person’s life', bible: '🌍 Across the Bible', books: '📚 Order of books', grand: '⭐ Grand Timeline ×2' }[v.kind] || '';
      const art = c => { const url = FJ.slotUrl && FJ.slotUrl(`bible.timeline.${v.setId}.${c.n + 1}`); return url ? `<img class="tlart" src="${esc(url)}" alt="">` : `<span class="tlemoji">${c.e}</span>`; };
      if (v.phase === 'order') {
        if (v.submitted) return screen(msg(v.locked ? '🔒' : '📜', v.locked ? 'Locked in!' : 'Order sent!', v.locked ? `+${v.lockPts} if it’s perfect, −${v.lockPts} if not` : 'Watch the TV for the real order.'), timerRow(v));
        if (tlDrag) { tlPending = v; return; } // never redraw under a finger
        const key = v.round + v.items.map(i => i.id).join();
        if (tlKey !== key) { tlKey = key; tlPick = []; }
        const byId = id => v.items.find(x => x.id === id), books = v.kind === 'books';
        const draw = () => {
          const full = tlPick.length === v.items.length;
          const slots = tlPick.map((id, k) => { const c = byId(id); return `<div class="tlcard on" data-card="${id}" data-from="line"><b>${k + 1}</b>${art(c)}<span>${esc(c.text)}</span></div>`; }).join('')
            + Array.from({ length: v.items.length - tlPick.length }, (_, k) => `<div class="tlslot"><b>${tlPick.length + k + 1}</b></div>`).join('');
          const tray = v.items.filter(c => !tlPick.includes(c.id)).map(c => `<div class="tlcard" data-card="${c.id}" data-from="tray">${art(c)}<span>${esc(c.text)}</span></div>`).join('');
          screen(`<div class="row" style="gap:8px;flex-wrap:wrap"><span class="pill">${kindPill}</span></div><h2>${esc(v.setTitle)}</h2>
            <div class="lbl">${books ? 'First book at the top.' : 'Earliest at the top.'} Drag the cards onto the timeline, or tap them in order.</div>
            <div class="tlline" id="tline"><div class="tlend">${books ? '⬆ First' : '⬆ Earliest'}</div>${slots}<div class="tlend">${books ? '⬇ Last' : '⬇ Latest'}</div></div>
            ${tray ? `<div class="tltray" id="ttray">${tray}</div>` : ''}
            <div class="row" style="gap:10px"><button class="btn ghost" id="tclear" ${tlPick.length ? '' : 'disabled'}>Clear</button><button class="btn primary fj-grow" id="ts" ${full ? '' : 'disabled'}>Submit order</button></div>
            <button class="btn lockbtn" id="tlock" ${full ? '' : 'disabled'}>🔒 Lock it in <small>+${v.lockPts} if perfect · −${v.lockPts} if not</small></button>`, timerRow(v));
          $app.querySelectorAll('[data-card]').forEach(el => el.onpointerdown = e => startDrag(e, el));
          $app.querySelector('#tclear').onclick = () => { tlPick = []; draw(); };
          $app.querySelector('#ts').onclick = () => { vib(30); act({ t: 'order', ids: tlPick.slice() }); };
          $app.querySelector('#tlock').onclick = () => { vib([30, 40, 30]); act({ t: 'order', ids: tlPick.slice(), lock: true }); };
        };
        // Tap = add to the end / take back. Drag = drop at a spot on the timeline (or back in the tray).
        const startDrag = (e, el) => {
          const id = el.dataset.card, from = el.dataset.from, x0 = e.clientX, y0 = e.clientY;
          let ghost = null;
          el.setPointerCapture && el.setPointerCapture(e.pointerId);
          el.onpointermove = m => {
            if (!ghost && Math.hypot(m.clientX - x0, m.clientY - y0) < 8) return;
            if (!ghost) {
              tlDrag = id; const r = el.getBoundingClientRect();
              ghost = el.cloneNode(true); ghost.classList.add('tlghost'); ghost.style.width = r.width + 'px'; document.body.appendChild(ghost);
              el.classList.add('tlgone');
            }
            ghost.style.left = (m.clientX - 30) + 'px'; ghost.style.top = (m.clientY - 24) + 'px';
          };
          el.onpointerup = el.onpointercancel = u => {
            el.onpointermove = el.onpointerup = el.onpointercancel = null;
            if (!ghost) { // a tap
              if (from === 'tray') tlPick.push(id); else tlPick = tlPick.filter(x => x !== id);
              vib(15);
            } else {
              ghost.remove(); tlDrag = null;
              const line = $app.querySelector('#tline').getBoundingClientRect();
              const rest = tlPick.filter(x => x !== id);
              if (u.clientY >= line.top - 20 && u.clientY <= line.bottom + 20) {
                const mids = [...$app.querySelectorAll('#tline [data-card]')].filter(n => n.dataset.card !== id).map(n => { const r = n.getBoundingClientRect(); return r.top + r.height / 2; });
                const at = mids.filter(y => y < u.clientY).length;
                rest.splice(at, 0, id); tlPick = rest; vib(20);
              } else tlPick = rest; // dropped outside the timeline: back to the tray
            }
            if (tlPending) { const pv = tlPending; tlPending = null; return V.timeline(pv); }
            draw();
          };
        };
        return draw();
      }
      // Reveal: the true order of your cards, with references, and how you did.
      const head = v.perfect ? `🎯 Perfect order!` : `${v.right} of ${v.pairs} pairs in order`;
      const lock = v.lockGained > 0 ? `<br>🔒 Lock it in: +${v.lockGained}` : v.lockGained < 0 ? `<br>🔒 Lock it in: ${v.lockGained}` : '';
      const list = `<div class="lbl">The real order</div><div class="vlist">${v.correct.map((c, i) => `<div class="tlbtn on"><b>${i + 1}</b>${esc(c.text)}${v.mine[i] === c.text ? ' ✅' : ''}<small class="muted" style="margin-left:auto">${esc(c.ref)}</small></div>`).join('')}</div>`;
      screen(`${v.gained > 0 ? msg('🎉', `+${v.gained} points!`, head + lock, 'result good') : msg(v.mine.length ? '😅' : '⏰', v.mine.length ? 'No points this time' : "Time's up!", head + lock, 'result bad')}${list}`);
    },

    mostlikely(v) {
      if (v.phase === 'intro') return screen(msg('👉', 'Most Likely To', 'Vote for anyone, even yourself. Then guess how many votes you\'ll get!'));
      const grid = (choices, attr) => `<div class="mlgrid">${choices.map(p => `<button ${attr}="${p.id}" style="--c:${esc(p.color)}">${avatar(p, 'big')}<span>${esc(p.name)}</span></button>`).join('')}</div>`;
      if (v.phase === 'vote') {
        const key = 'ml' + v.round;
        if (mlKey !== key) { mlKey = key; mlPick = null; }
        if (v.voted && v.predict != null) return screen(msg('🗳️', 'Vote in!', `You guessed you'll get ${v.predict} ${v.predict === 1 ? 'vote' : 'votes'}`), timerRow(v));
        const pick = v.voted || mlPick;
        if (!pick) {
          screen(`<h2>${esc(v.prompt)}</h2>${grid(v.choices, 'data-p')}`, timerRow(v));
          $app.querySelectorAll('[data-p]').forEach(b => b.onclick = () => { vib(20); mlPick = b.dataset.p; render(true); });
          return;
        }
        const who = v.choices.find(p => p.id === pick);
        const n = Array.from({ length: v.maxPredict + 1 }, (_, i) => i);
        screen(`<h2>${esc(v.prompt)}</h2><div class="mlpicked">${who ? avatar(who) + ' ' + esc(who.name) : ''}${v.voted ? '' : '<button class="btn ghost small" id="mlre">Change</button>'}</div>
          <h3>🔮 How many votes will <u>you</u> get?</h3><div class="mlnums">${n.map(i => `<button data-n="${i}">${i}</button>`).join('')}</div>`, timerRow(v));
        const re = $app.querySelector('#mlre'); if (re) re.onclick = () => { mlPick = null; render(true); };
        $app.querySelectorAll('[data-n]').forEach(b => b.onclick = () => { vib(30); act({ t: 'vote', pid: pick, predict: +b.dataset.n }); });
        return;
      }
      if (v.phase === 'runoff') {
        if (v.voted) return screen(msg('🗳️', 'Runoff vote in!', ''), timerRow(v));
        screen(`<h2>It's a tie! Pick one</h2><div class="muted">${esc(v.prompt)}</div>${grid(v.choices, 'data-p')}`, timerRow(v));
        $app.querySelectorAll('[data-p]').forEach(b => b.onclick = () => { vib(30); act({ t: 'vote', pid: b.dataset.p }); });
        return;
      }
      if (v.phase === 'wrote') {
        if (v.author) return screen(msg('🤫', 'You wrote this one!', 'Keep a straight face…'), timerRow(v));
        if (v.voted) return screen(msg('✍️', 'Guess in!', ''), timerRow(v));
        screen(`<span class="pill" style="align-self:flex-start">⭐ Bonus: Who wrote this?</span><h2>${esc(v.prompt)}</h2>${grid(v.choices, 'data-w')}`, timerRow(v));
        $app.querySelectorAll('[data-w]').forEach(b => b.onclick = () => { vib(30); act({ t: 'wrote', pid: b.dataset.w }); });
        return;
      }
      if (v.phase === 'wroteReveal') return screen(v.author ? msg('✍️', 'Your prompt!', 'Now everyone knows 😄') : resultMsg(v.gained, `${esc(v.authorName)} wrote it`));
      // Reveal and defend: your points, and how your prediction went. Counts only, never who voted.
      const p = v.parts;
      const lines = [
        v.top.length ? `The room picked <b>${v.top.map(esc).join(' & ')}</b>` : '',
        `You got ${v.myVotes} ${v.myVotes === 1 ? 'vote' : 'votes'}${v.predict != null ? ` (you guessed ${v.predict})` : ''}`,
        p ? [p.match && `🤝 Matched the room +${p.match}`, p.predict && `🔮 Prediction +${p.predict}`, p.picked && `👉 Picked +${p.picked}`].filter(Boolean).join('<br>') : '',
      ].filter(Boolean).join('<br>');
      if (v.phase === 'defend' && v.picked) return screen(msg('🎤', 'Defend yourself!', `You're in the spotlight on the TV.<br>${lines}`, 'result good'), timerHtml(v));
      screen(resultMsg(v.gained, lines));
    },

    // Guesstimate: a slider (kids: scaled to the answer) and, for Teens and Adults, the keypad.
    guesstimate(v) {
      const fmt = n => Number(n).toLocaleString();
      const unit = v.unit ? ' ' + esc(v.unit) : '';
      if (v.phase === 'intro') return screen(msg('🔢', 'Guesstimate', 'Closest guess scores most!'));
      if (v.phase === 'stake') {
        if (v.stake != null) return screen(msg('🎯', `Points set: ${v.stake}`, 'Final question coming up…'), timerHtml(v));
        const steps = [0, Math.round(v.max / 4), Math.round(v.max / 2), v.max];
        screen(`<h2>Confidence Round!</h2>
          <div class="muted">You have ${v.score} points. Put up to ${v.max} on your final guess: within 10% adds them, further off takes them away.</div>
          <div class="stake"><input type="range" id="wr" min="0" max="${v.max}" step="10" value="${steps[2]}"><b id="wn">${steps[2]}</b></div>
          <div class="row wq">${steps.map((n, i) => `<button class="btn ghost" data-w="${n}">${i === 3 ? 'All in' : n}</button>`).join('')}</div>
          <button class="btn primary" id="wb">Confirm my points</button>`, timerHtml(v));
        const r = $app.querySelector('#wr'), n = $app.querySelector('#wn');
        r.oninput = () => { n.textContent = r.value; };
        $app.querySelectorAll('[data-w]').forEach(b => b.onclick = () => { r.value = b.dataset.w; n.textContent = r.value; vib(10); });
        $app.querySelector('#wb').onclick = () => { vib(30); act({ t: 'stake', n: +r.value }); };
        return;
      }
      const kindPill = { range: '↔️ Range round', over: "⛔ Don't go over", confidence: `🎯 On the line: ${v.stake || 0}` }[v.kind];
      const hint = v.hint ? `<div class="pill" style="align-self:flex-start">💡 Between ${fmt(v.hint.lo)} and ${fmt(v.hint.hi)}${unit}</div>` : '';
      if (v.phase === 'guess') {
        if (v.guess != null) return screen(msg('🎯', v.hi != null ? `Your range: ${fmt(v.guess)}–${fmt(v.hi)}` : `You guessed ${fmt(v.guess)}`, 'Waiting for others…'), timerRow(v));
        const max = v.slider.max, step = Math.max(1, Math.pow(10, Math.floor(Math.log10(Math.max(1, max / 200)))));
        const field = (id, label) => `<div class="gs-in">${label ? `<label>${label}</label>` : ''}
          <input type="range" id="${id}r" data-keep="gsr${id}${v.round}" min="0" max="${max}" step="${step}" value="0">
          ${v.keypad ? `<input class="field" id="${id}" data-keep="gsn${id}${v.round}" inputmode="numeric" pattern="[0-9]*" placeholder="Type a number" style="font-size:30px;text-align:center">`
            : `<div class="gs-val" id="${id}v">0</div>`}</div>`;
        const range = v.kind === 'range';
        screen(`${kindPill ? `<span class="pill" style="align-self:flex-start">${kindPill}</span>` : ''}<h2>${esc(v.q)}</h2>${hint}
          ${range ? field('gn', 'Low') + field('gh', 'High') : field('gn', '')}
          <button class="btn primary" id="gs">${range ? 'Submit my range' : 'Submit guess'}</button>`, timerRow(v));
        // Slider and keypad stay in step; kids move the slider, so nothing is sent until it moved.
        const moved = {};
        for (const id of range ? ['gn', 'gh'] : ['gn']) {
          const r = $app.querySelector(`#${id}r`), n = $app.querySelector(`#${id}`), shown = $app.querySelector(`#${id}v`);
          const sync = () => { if (n) n.value = r.value; if (shown) shown.textContent = fmt(r.value); };
          r.oninput = () => { moved[id] = true; sync(); };
          if (n) n.oninput = () => { moved[id] = true; const x = Number(n.value.replace(/[, ]/g, '')); if (Number.isFinite(x)) r.value = x; };
          // render() puts saved values back after this runs: show them once it has.
          setTimeout(() => { if (shown) shown.textContent = fmt(r.value); }, 0);
        }
        const val = id => { const n = $app.querySelector(`#${id}`); return n ? n.value.trim() : $app.querySelector(`#${id}r`).value; };
        const send = () => {
          const a = val('gn'), b = range ? val('gh') : null;
          const ok = x => x !== '' && !isNaN(String(x).replace(/,/g, ''));
          if (!ok(a) || (range && !ok(b))) return alertMsg(range ? 'Set a low and a high number.' : 'Set your guess first.');
          const touched = id => moved[id] || $app.querySelector(`#${id}r`).value !== '0';
          if (!v.keypad && (!touched('gn') || (range && !touched('gh')))) return alertMsg('Slide to your guess first.');
          vib(30); act(range ? { t: 'guess', n: a, hi: b } : { t: 'guess', n: a });
        };
        $app.querySelector('#gs').onclick = send;
        $app.querySelectorAll('input.field').forEach(i => { i.onkeydown = e => { if (e.key === 'Enter') send(); }; });
        return;
      }
      const r = v.res;
      const lines = [`Answer: <b>${fmt(v.answer)}${unit}</b>`];
      if (r) {
        lines.push(r.hi != null ? `Your range: ${fmt(r.n)}–${fmt(r.hi)} (${r.hit ? 'inside!' : 'missed'})` : `You guessed ${fmt(r.n)}${r.exact ? ' 🎯 exact!' : v.kind === 'over' && !r.hit ? ' (over!)' : ''}`);
        if (v.kind === 'confidence') lines.push(r.stake > 0 ? `🎯 Within 10%: +${r.stake}` : r.stake < 0 ? `🎯 More than 10% off: ${r.stake}` : '');
      } else lines.push('No guess this time');
      if (v.note) lines.push(`💡 ${esc(v.note)}`);
      screen(r && r.gained < 0 ? msg('😬', `${r.gained} points`, lines.filter(Boolean).join('<br>'), 'result bad') : resultMsg(v.gained, lines.filter(Boolean).join('<br>')));
    },

    // Finish the Verse (Phase 7c): pick the ending / start, tap word tiles in order, or (Kids) pick the
    // missing word's picture; then name the book for +250 if the reference isn't showing yet.
    verse(v) {
      if (v.phase === 'intro') return screen(msg('📜', 'Finish the Verse', `Get ready… (${esc(v.version)})`));
      if (v.phase === 'stake') {
        if (v.stake != null) return screen(msg('🎯', `Points set: ${v.stake}`, 'Final verse coming up…'), timerHtml(v));
        const steps = [0, Math.round(v.max / 4), Math.round(v.max / 2), v.max];
        screen(`<h2>Confidence Round!</h2>
          <div class="muted">You have ${v.score} points. Put up to ${v.max} on the final verse: right adds them, wrong takes them away.</div>
          <div class="stake"><input type="range" id="wr" min="0" max="${v.max}" step="10" value="${steps[2]}"><b id="wn">${steps[2]}</b></div>
          <div class="row wq">${steps.map((n, i) => `<button class="btn ghost" data-w="${n}">${i === 3 ? 'All in' : n}</button>`).join('')}</div>
          <button class="btn primary" id="wb">Confirm my points</button>`, timerHtml(v));
        const r = $app.querySelector('#wr'), n = $app.querySelector('#wn');
        r.oninput = () => { n.textContent = r.value; };
        $app.querySelectorAll('[data-w]').forEach(b => b.onclick = () => { r.value = b.dataset.w; n.textContent = r.value; vib(10); });
        $app.querySelector('#wb').onclick = () => { vib(30); act({ t: 'stake', n: +r.value }); };
        return;
      }
      if (v.waiting) return screen(msg('📺', 'Look at the big screen!', 'Your verse is coming up.'));
      const pill = { speed: `⚡ Speed round ${v.step}/${v.steps}`, review: '🔁 Review', confidence: `🎯 On the line: ${v.stake || 0}` }[v.kind];
      const head = `${pill ? `<span class="pill" style="align-self:flex-start">${pill}</span>` : ''}${v.ref ? `<span class="pill" style="align-self:flex-start">📖 ${esc(v.ref)}</span>` : ''}`;
      const fmt = t => esc(t).replace(/_{2,}/g, '<b class="v-blank">_____</b>');
      if (v.phase === 'question') {
        if (v.books) {
          return screen(`<h2>📚 Bonus: which book is it in?</h2><div class="muted">+250 if you're right</div>
            <div class="pans">${v.books.map((b, i) => `<button class="ans c${i}" data-book="${i}"><span>${esc(b)}</span></button>`).join('')}</div>`, timerRow(v),
            () => $app.querySelectorAll('[data-book]').forEach(b => b.onclick = () => { vib(30); act({ t: 'book', choice: +b.dataset.book }); }));
        }
        if (v.answered) return screen(msg('📜', 'Locked in!', v.kind === 'confidence' ? `On the line: ${v.stake}` : 'Fingers crossed…'), timerRow(v));
        if (v.tiles) {
          // Tap the words in order; tap a placed word to take it back.
          const placed = (vtiles[v.round + '|' + v.step] = vtiles[v.round + '|' + v.step] || []);
          const draw = () => {
            screen(`${head}<h2 class="vtext">${fmt(v.prompt)} …</h2>
              <div class="vline">${placed.map((i, k) => `<button class="tile on" data-back="${k}">${esc(v.tiles[i])}</button>`).join('') || '<span class="muted">Tap the words in order</span>'}</div>
              <div class="vtiles">${v.tiles.map((w, i) => placed.includes(i) ? '' : `<button class="tile" data-t="${i}">${esc(w)}</button>`).join('')}</div>
              <div class="row" style="gap:10px"><button class="btn ghost" id="tclear">Clear</button><button class="btn primary fj-grow" id="tsub" ${placed.length === v.tiles.length ? '' : 'disabled'}>Submit</button></div>`, timerRow(v));
            $app.querySelectorAll('[data-t]').forEach(b => b.onclick = () => { vib(10); placed.push(+b.dataset.t); draw(); });
            $app.querySelectorAll('[data-back]').forEach(b => b.onclick = () => { placed.splice(+b.dataset.back, 1); draw(); });
            $app.querySelector('#tclear').onclick = () => { placed.length = 0; draw(); };
            $app.querySelector('#tsub').onclick = () => { vib(30); act({ t: 'tiles', order: placed.slice() }); };
          };
          return draw();
        }
        const pic = (w, e) => { const url = FJ.slotUrl && FJ.slotUrl('pic.word.' + w); return url ? `<img class="pa" src="${esc(url)}" alt="${esc(w)}">` : `<span class="vemoji">${e}</span>`; };
        const opts = v.options.map((o, i) => `<button class="ans c${i}" data-ans="${i}">${v.pics ? pic(v.pics[i].w, v.pics[i].e) : `<span class="shape">${FJ.SHAPES[i]}</span>`}<span>${esc(o)}</span></button>`).join('');
        const q = v.mode === 'start' ? `… ${fmt(v.prompt)}` : v.mode === 'blank' ? fmt(v.prompt) : `${fmt(v.prompt)} …`;
        screen(`${head}<h2 class="vtext">${q}</h2><div class="pans">${opts}</div>`, timerRow(v),
          () => $app.querySelectorAll('[data-ans]').forEach(b => b.onclick = () => { vib(30); act({ t: 'answer', choice: +b.dataset.ans }); }));
        return;
      }
      const lines = [`<i>“${esc(v.full)}”</i>`, `<b>${esc(v.ref)}</b> · ${esc(v.version)}`, v.bookOk ? '📚 Book bonus +250' : ''].filter(Boolean).join('<br>');
      if (v.kind === 'confidence' && v.gained < 0) return screen(msg('😬', `${v.gained} points`, lines, 'result bad'));
      screen(v.correct ? msg('✅', `+${v.gained} points!`, lines, 'result good') : msg(v.answered ? '❌' : '⏰', v.answered ? 'Not quite' : "Time's up!", lines, 'result bad'));
    },

    // Who Said It? (Phase 7d): pick the speaker (portraits), the quote, true or false, the odd one out or
    // the listener; in the clue round answer as soon as you know. After a right answer, name who it was
    // said to for +250 (before halfway). Power-ups as in Trivia.
    whosaid(v) {
      if (v.phase === 'intro') return screen(msg('🗣️', 'Who Said It?', `Get ready… (${esc(v.version)})`));
      if (v.phase === 'stake') {
        if (v.stake != null) return screen(msg('🎯', `Points set: ${v.stake}`, 'Final quote coming up…'), timerHtml(v));
        const steps = [0, Math.round(v.max / 4), Math.round(v.max / 2), v.max];
        screen(`<h2>Confidence Round!</h2>
          <div class="muted">You have ${v.score} points. Put up to ${v.max} on the final quote: right adds them, wrong takes them away.</div>
          <div class="stake"><input type="range" id="wr" min="0" max="${v.max}" step="10" value="${steps[2]}"><b id="wn">${steps[2]}</b></div>
          <div class="row wq">${steps.map((n, i) => `<button class="btn ghost" data-w="${n}">${i === 3 ? 'All in' : n}</button>`).join('')}</div>
          <button class="btn primary" id="wb">Confirm my points</button>`, timerHtml(v));
        const r = $app.querySelector('#wr'), n = $app.querySelector('#wn');
        r.oninput = () => { n.textContent = r.value; };
        $app.querySelectorAll('[data-w]').forEach(b => b.onclick = () => { r.value = b.dataset.w; n.textContent = r.value; vib(10); });
        $app.querySelector('#wb').onclick = () => { vib(30); act({ t: 'stake', n: +r.value }); };
        return;
      }
      if (v.waiting) return screen(msg('📺', 'Look at the big screen!', 'Your quote is coming up.'));
      const q = t => `“${esc(t)}”`;
      if (v.phase === 'question') {
        if (v.whom) {
          return screen(`<h2>👂 Bonus: who was it said to?</h2><div class="muted">+250 if you're right</div>
            <div class="pans">${v.whom.map((w, i) => `<button class="ans c${i}" data-whom="${i}"><span>${esc(w)}</span></button>`).join('')}</div>`, timerRow(v),
            () => $app.querySelectorAll('[data-whom]').forEach(b => b.onclick = () => { vib(30); act({ t: 'whom', choice: +b.dataset.whom }); }));
        }
        if (v.answered) return screen(msg('🗣️', 'Locked in!', v.armed ? `${POWER[v.armed].icon} ${POWER[v.armed].name} on` : v.final ? `On the line: ${v.stake}` : 'Fingers crossed…'), timerRow(v));
        const quotes = v.mode === 'quote' || v.mode === 'odd';
        const ask = {
          who: () => `<h2 class="vtext">${q(v.prompt)}</h2><div class="muted">Who said it?</div>`,
          quote: () => `<div class="wsclaim">${FJ.portrait(v.claim.sid, v.claim.text, 'md')}<h2>Which one did ${esc(v.claim.text)} say?</h2></div>`,
          tf: () => `<h2 class="vtext">${q(v.prompt)}</h2><div class="wsclaim">${FJ.portrait(v.claim.sid, v.claim.text, 'md')}<b>Did ${esc(v.claim.text)} say this?</b></div>`,
          odd: () => `<div class="wsclaim">${FJ.portrait(v.claim.sid, v.claim.text, 'md')}<h2>Three were said by ${esc(v.claim.text)}. Which one wasn’t?</h2></div>`,
          whom: () => `<h2 class="vtext">${q(v.prompt)}</h2><div class="muted">${esc(v.claim.text)} said this. To whom?</div>`,
          clue: () => `<div class="muted">Clue ${v.clues.length} of 4 · answer now for ${[1000, 750, 500, 250][v.clues.length - 1]}</div><ol class="wsclues">${v.clues.map(t => `<li>${q(t)}</li>`).join('')}</ol><div class="muted">Who is speaking?</div>`,
        }[v.mode]();
        const opt = (o, i) => v.hidden.includes(i) ? ''
          : quotes ? `<button class="ans wsq c${i}" data-ans="${i}"><span class="shape">${FJ.SHAPES[i]}</span><span>${q(o.text)}</span></button>`
          : `<button class="ans c${i}" data-ans="${i}">${o.sid ? FJ.portrait(o.sid, o.text, 'sm') : `<span class="shape">${FJ.SHAPES[i]}</span>`}<span>${esc(o.text)}</span></button>`;
        const powers = v.powers.length || v.armed ? `<div class="powers">${['fifty', 'double', 'swap'].map(k => {
          const off = !v.powers.includes(k) || !!v.armed;
          return `<button class="pw${v.armed === k ? ' on' : ''}" data-pw="${k}" ${off ? 'disabled' : ''}><span>${POWER[k].icon}</span>${POWER[k].name}</button>`;
        }).join('')}</div>` : '';
        const badge = v.final ? `<span class="pill">🎯 On the line: ${v.stake}</span>` : v.streak > 1 ? `<span class="pill">🔥 ${v.streak} in a row</span>` : '';
        screen(`${badge}${ask}<div class="pans${v.options.length - v.hidden.length === 2 ? ' two' : ''}${quotes ? ' quotes' : ''}">${v.options.map(opt).join('')}</div>${powers}`, timerRow(v),
          () => {
            $app.querySelectorAll('[data-ans]').forEach(b => b.onclick = () => { vib(30); act({ t: 'answer', choice: +b.dataset.ans }); });
            $app.querySelectorAll('[data-pw]:not([disabled])').forEach(b => b.onclick = () => { vib(20); act({ t: 'power', kind: b.dataset.pw }); });
          });
        return;
      }
      const lines = [
        `<b>${esc(v.speaker.text)}</b>${v.to ? ` to ${esc(FJ.toWhom(v.to))}` : ''}`,
        `<b>${esc(v.ref)}</b> · ${esc(v.version)}`, esc(v.context),
        v.whomOk ? '👂 To-whom bonus +250' : '',
        v.swap ? `🔄 Swapped with ${esc(v.swap.name)}: your ${v.swap.before} for their ${v.gained}` : '',
      ].filter(Boolean).join('<br>');
      if (v.final && v.gained < 0) return screen(msg('😬', `${v.gained} points`, lines, 'result bad'));
      screen(v.correct ? msg('✅', `+${v.gained} points!`, lines, 'result good') : msg(v.answered ? '❌' : '⏰', v.answered ? 'Not quite' : "Time's up!", lines, 'result bad'));
    },

    kart(v) {
      // Garage (owner, Phase 8b): pick one of four kart bodies; two are open, two open by playing.
      if (v.phase === 'garage') {
        stopGamepad();
        const open = unlockedBodies(kartProgress()), p = kartProgress();
        const bar = n => `<span class="gbar">${'●'.repeat(n)}${'○'.repeat(5 - n)}</span>`;
        const card = b => {
          const locked = !open.includes(b.id), u = FJ.slotUrl(`kart.body.${b.id}.card`);
          const how = b.unlock && b.unlock.races ? `Finish ${b.unlock.races} races (${Math.min(p.races, b.unlock.races)}/${b.unlock.races})` : 'Win once in any mode';
          return `<button class="gcard${b.id === v.body ? ' on' : ''}${locked ? ' locked' : ''}" data-body="${b.id}" ${locked || v.ready ? 'disabled' : ''}>
            <span class="gpic">${u ? `<img src="${esc(u)}" alt="">` : b.emoji}</span><b>${esc(b.name)}</b>
            ${locked ? `<small>🔒 ${esc(how)}</small>` : `<small>Speed ${bar(b.speed)}</small><small>Handling ${bar(b.handling)}</small><small>Accel ${bar(b.accel)}</small>`}</button>`;
        };
        screen(`<div class="garage-p" style="--me:${esc(v.color)}"><div class="center"><b>${esc(v.modeName)}</b><div class="muted">${esc(v.modeBlurb)}</div></div>
          <div class="gcards">${BODIES.map(card).join('')}</div>
          ${v.ready ? msg('✅', 'Ready!', 'Watch the TV') : `<button class="btn big primary" data-ready>Ready!</button>`}</div>`, timerHtml(v), () => {
          $app.querySelectorAll('[data-body]:not([disabled])').forEach(b => b.onclick = () => { vib(15); act({ t: 'body', body: +b.dataset.body }); });
          const r = $app.querySelector('[data-ready]'); if (r) r.onclick = () => { vib(30); act({ t: 'body', body: v.body, ready: true }); };
        });
        return;
      }
      startGamepad(v);
    },
  };

  // ---------- PartyKart gamepad (src/gamepad.ts) ----------
  function startGamepad(v) {
    if (gp && gp.raceId === v.raceId) return;
    stopGamepad();
    gp = startKartPad($app, v, socket, state.me.id);
  }
  function stopGamepad() {
    if (!gp) return;
    gp.stop();
    gp = null;
  }

  // Keep the screen awake during play where supported.
  async function wake() { try { if ('wakeLock' in navigator && document.visibilityState === 'visible') await navigator.wakeLock.request('screen'); } catch (e) { /* not supported */ } }
  document.addEventListener('visibilitychange', wake); document.addEventListener('click', wake, { once: true });
})();
