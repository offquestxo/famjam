// Phone / iPad controller.
(function () {
  const { esc, avatar, timerHtml, store } = FJ;
  const socket = FJ.net.player(); // opens the room connection on join (see packages/ui/src/net.ts)
  const $app = document.getElementById('app');
  const params = new URLSearchParams(location.search);
  let profile = store.get('profile', { name: '', age: 'adult', emoji: FJ.AVATARS[Math.floor(Math.random() * FJ.AVATARS.length)] });
  let session = store.get('session', null); // {code, pid}
  let joined = false, state = null, lastSig = '', games = [];
  const pads = {}; // persistent drawing pads by key
  let tlPick = []; let tlKey = '';
  let gp = null; // gamepad state

  fetch('/api/games').then(r => r.json()).then(g => { games = g; if (state && state.view.type === 'lobby') render(true); });

  const roomFromUrl = (params.get('room') || '').toUpperCase();
  if (roomFromUrl && (!session || session.code !== roomFromUrl)) session = { code: roomFromUrl, pid: null };

  socket.on('connect', () => { if (joined || (session && session.pid && profile.name)) join(true); else showJoin(); });
  socket.on('roomError', d => { joined = false; store.set('session', null); session = null; showJoin(d.error); });
  socket.on('kicked', () => { joined = false; store.set('session', null); session = null; showJoin('You were removed from the room.'); });
  socket.on('view', v => {
    FJ.offset = v.serverNow - Date.now();
    state = v;
    render();
  });

  function join(silent) {
    const code = (session && session.code) || '';
    socket.emit('player:join', { code, name: profile.name, age: profile.age, emoji: profile.emoji, pid: session && session.pid }, res => {
      if (res.error) { joined = false; if (silent && session) session.pid = null; showJoin(silent ? '' : res.error); return; }
      joined = true; session = { code: res.code, pid: res.pid }; store.set('session', session);
    });
  }

  function showJoin(err) {
    state = null; lastSig = '';
    const code = (session && session.code) || '';
    $app.innerHTML = `<div class="body" style="gap:18px">
      <div class="center" style="padding-top:8px"><div class="logo" style="font-size:40px">🎉 Fam<b>Jam</b></div><div class="muted">Join the party on the big screen</div></div>
      <div><div class="lbl">Room code</div><input class="field code" id="code" maxlength="4" autocomplete="off" autocapitalize="characters" value="${esc(code)}" placeholder="ABCD"></div>
      <div><div class="lbl">Your name</div><input class="field" id="name" maxlength="14" autocomplete="off" value="${esc(profile.name)}" placeholder="Name"></div>
      <div><div class="lbl">I am a… (for age-matched questions)</div><div class="choices" id="age">${[['kid', '👶 Kid'], ['teen', '🧑 Teen'], ['adult', '🧓 Adult']].map(([k, l]) => `<button class="choice ${profile.age === k ? 'on' : ''}" data-age="${k}">${l}</button>`).join('')}</div></div>
      <div><div class="lbl">Pick your avatar</div><div class="emojis" id="emo">${FJ.AVATARS.map(e => `<button class="${profile.emoji === e ? 'on' : ''}" data-e="${e}">${e}</button>`).join('')}</div></div>
      ${err ? `<div class="pill" style="background:var(--bad);align-self:center">${esc(err)}</div>` : ''}
      <button class="btn primary" id="go" style="font-size:24px;padding:18px">Join game</button></div>`;
    $app.querySelector('#age').onclick = e => { const b = e.target.closest('[data-age]'); if (!b) return; profile.age = b.dataset.age; $app.querySelectorAll('[data-age]').forEach(x => x.classList.toggle('on', x === b)); };
    $app.querySelector('#emo').onclick = e => { const b = e.target.closest('[data-e]'); if (!b) return; profile.emoji = b.dataset.e; $app.querySelectorAll('[data-e]').forEach(x => x.classList.toggle('on', x === b)); };
    $app.querySelector('#go').onclick = () => {
      const c = $app.querySelector('#code').value.trim().toUpperCase();
      profile.name = $app.querySelector('#name').value.trim();
      store.set('profile', profile);
      if (!session || session.code !== c) session = { code: c, pid: null };
      join(false);
    };
  }

  const act = msg => socket.emit('act', msg);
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
    if (!state || !joined && !state.me) return;
    const v = state.view;
    const sig = JSON.stringify([v, state.me, state.state, v.type === 'lobby' ? state.players.length + state.leaderId : 0]);
    if (!force && sig === lastSig) return;
    lastSig = sig;
    if (v.type !== 'kart') stopGamepad();
    const saved = {};
    $app.querySelectorAll('input[data-keep]').forEach(i => { saved[i.dataset.keep] = i.value; });
    const hadFocus = document.activeElement && document.activeElement.dataset && document.activeElement.dataset.keep;
    (V[v.type] || V.wait)(v);
    $app.querySelectorAll('input[data-keep]').forEach(i => { if (saved[i.dataset.keep] != null) i.value = saved[i.dataset.keep]; if (hadFocus === i.dataset.keep) i.focus(); });
  }
  function screen(inner, timer) {
    $app.innerHTML = `${top()}${leaderBar()}<div class="body">${timer ? `<div class="row" style="justify-content:space-between">${timer}</div>` : ''}${inner}</div>`;
  }
  const msg = (e, t, s, cls = '') => `<div class="bigmsg ${cls}"><div class="e">${e}</div><div class="t">${t}</div>${s ? `<div class="s">${s}</div>` : ''}</div>`;
  const resultMsg = (gained, extra = '') => gained > 0 ? msg('🎉', `+${gained} points!`, extra, 'result good') : msg('😅', 'No points this time', extra, 'result bad');
  const roundLine = v => `<span class="pill">Round ${v.round}/${v.rounds}</span>`;
  const timerRow = v => `${roundLine(v)}${timerHtml(v)}`;

  const V = {
    wait(v) { screen(msg('📺', 'Look at the big screen!', esc(v.msg || ''))); },

    lobby() {
      if (state.me.isLeader && games.length) {
        const groups = ['Family', 'Bible'].map(c => `<div class="lbl" style="margin-top:6px">${c === 'Family' ? '🏠 Family' : '📖 Bible'} games</div><div class="vlist">${games.filter(g => g.category === c).map(g => `<button data-ctl="start" data-game="${g.key}">${g.emoji} ${esc(g.name)}</button>`).join('')}</div>`).join('');
        screen(`<div class="center"><h2>You're the party leader 👑</h2><div class="muted">Pick a game (or let the host choose on the TV)</div></div>${groups}`);
      } else screen(msg(state.me.emoji, "You're in!", `${state.players.filter(p => p.connected).length} players in room ${esc(state.code)}.<br>Waiting for a game to start…`));
    },

    final(v) {
      const medal = ['🥇', '🥈', '🥉'][v.rank - 1] || '🎮';
      screen(msg(medal, `You placed #${v.rank} of ${v.total}`, `${v.score} points in ${esc(v.game)}`));
    },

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

    bluff(v) {
      if (v.phase === 'intro') return screen(msg('🦊', 'Time to bluff!', 'Write fakes that sound real.'));
      if (v.phase === 'write') {
        if (v.submitted) return screen(msg('✍️', 'Fake submitted!', `"${esc(v.submitted)}"`), timerRow(v));
        screen(`<h2>${esc(v.prompt)}</h2><div class="lbl">Write a FAKE answer that sounds real:</div>
          <input class="field" id="bt" data-keep="bluff${v.round}" maxlength="40" autocomplete="off" placeholder="Your fake answer">
          ${v.rejected ? `<div class="pill" style="background:var(--good);color:#052e14">😮 That's actually the real answer! Write a fake one.</div>` : ''}
          <button class="btn primary" id="bs">Submit</button>`, timerRow(v));
        const send = () => { const t = $app.querySelector('#bt').value.trim(); if (t) act({ t: 'write', text: t }); };
        $app.querySelector('#bs').onclick = send;
        $app.querySelector('#bt').onkeydown = e => { if (e.key === 'Enter') send(); };
        return;
      }
      if (v.phase === 'vote') {
        if (v.voted) return screen(msg('🗳️', 'Vote in!', 'Look at the big screen…'), timerRow(v));
        screen(`<h2>${esc(v.prompt)}</h2><div class="lbl">Which one is the TRUTH?</div><div class="vlist">${v.options.map(o => `<button data-v="${o.id}">${esc(o.text)}</button>`).join('')}</div>`, timerRow(v));
        $app.querySelectorAll('[data-v]').forEach(b => b.onclick = () => { vib(30); act({ t: 'vote', id: b.dataset.v }); });
        return;
      }
      screen(resultMsg(v.gained, `The truth: <b>${esc(v.truth)}</b>`));
    },

    doodle(v) {
      if (v.phase === 'intro') return screen(msg('🎨', 'Doodle Duel', 'Get your drawing finger ready!'));
      if (v.phase === 'draw') {
        if (v.submitted) return screen(msg('🖼️', 'Masterpiece sent!', 'Waiting for the other artists…'), timerRow(v));
        const key = 'doodle' + v.round;
        const pad = pads[key] || (pads[key] = FJ.createPad({}));
        screen(`<h2>Draw: ${esc(v.prompt)}</h2><div id="padbox"></div><button class="btn primary" id="ds">I'm done!</button>`, timerRow(v));
        $app.querySelector('#padbox').appendChild(pad.el);
        $app.querySelector('#ds').onclick = () => { if (pad.isEmpty()) return alertMsg('Draw something first!'); act({ t: 'submit', img: pad.toImage() }); };
        // Auto-submit right before time runs out.
        clearTimeout(V._auto);
        V._auto = setTimeout(() => { if (!pad.isEmpty() && state.view.type === 'doodle' && state.view.phase === 'draw' && !state.view.submitted) act({ t: 'submit', img: pad.toImage() }); }, Math.max(0, v.endsAt - (Date.now() + FJ.offset) - 1200));
        return;
      }
      if (v.phase === 'vote') {
        if (v.voted) return screen(msg('❤️', 'Vote in!', ''), timerRow(v));
        screen(`<h2>Vote for your favorite!</h2><div class="muted">Match the number on the TV</div><div class="numgrid">${v.choices.map(c => `<button data-p="${c.pid}" ${c.mine ? 'disabled style="opacity:.3"' : ''}>${c.num}${c.mine ? '<div style="font-size:12px">yours</div>' : ''}</button>`).join('')}</div>`, timerRow(v));
        $app.querySelectorAll('[data-p]:not([disabled])').forEach(b => b.onclick = () => { vib(30); act({ t: 'vote', pid: b.dataset.p }); });
        return;
      }
      screen(resultMsg(v.gained, v.gained ? `${v.gained / 500} vote${v.gained > 500 ? 's' : ''} for your drawing` : ''));
    },

    sketch(v) {
      if (v.phase === 'intro') return screen(msg('✏️', 'Sketch & Guess', 'Watch the TV and guess fast!'));
      if (v.phase === 'reveal') return screen(msg('💡', `It was: ${esc(v.word)}`, v.role === 'guesser' ? (v.correct ? `You got it! +${v.gained}` : 'Better luck next round') : `${v.correctCount} player(s) guessed it`));
      if (v.role === 'drawer') {
        const key = 'sketch' + v.round;
        const pad = pads[key] || (pads[key] = FJ.createPad({ onStroke: s => socket.emit('fast', { t: 'stroke', s }), onClear: () => socket.emit('fast', { t: 'clear' }) }));
        // Patch in place while drawing so a re-render never interrupts a stroke.
        const cc = $app.querySelector('#cc');
        if (pad.el.isConnected && cc) { cc.textContent = `✅ ${v.correctCount} guessed so far`; return; }
        screen(`<div class="lbl">Draw this — no letters or numbers!</div><h2 style="color:var(--gold)">${esc(v.word)}</h2><div id="padbox"></div><div class="muted" id="cc">✅ ${v.correctCount} guessed so far</div>`, timerRow(v));
        $app.querySelector('#padbox').appendChild(pad.el);
        return;
      }
      if (v.correct) return screen(msg('🎯', 'You got it!', `+${v.gained} points`, 'result good'), timerRow(v));
      screen(`<div class="center"><div class="muted">${esc(v.drawerName)} is drawing…</div><div class="hint" style="font-size:30px;letter-spacing:6px">${esc(v.hint)}</div></div>
        <input class="field" id="gt" data-keep="guess" maxlength="30" autocomplete="off" autocorrect="off" placeholder="Type your guess">
        <button class="btn primary" id="gs">Guess</button>
        <div class="vlist">${v.mine.slice().reverse().map(g => `<div class="pill" style="background:rgba(239,68,68,.35)">❌ ${esc(g)}</div>`).join('')}</div>`, timerRow(v));
      const send = () => { const i = $app.querySelector('#gt'); const t = i.value.trim(); if (t) { act({ t: 'guess', text: t }); i.value = ''; i.focus(); } };
      $app.querySelector('#gs').onclick = send;
      $app.querySelector('#gt').onkeydown = e => { if (e.key === 'Enter') send(); };
    },

    timeline(v) {
      if (v.phase === 'intro') return screen(msg('⏳', 'Bible Timeline', 'Earliest event first!'));
      if (v.phase === 'order') {
        if (v.submitted) return screen(msg('📜', 'Order locked in!', ''), timerRow(v));
        const key = v.round + v.items.map(i => i.id).join();
        if (tlKey !== key) { tlKey = key; tlPick = []; }
        const draw = () => {
          screen(`<h2>${esc(v.setTitle)}</h2><div class="lbl">Tap from FIRST to LAST. Tap again to undo.</div>
            <div class="vlist">${v.items.map(it => { const n = tlPick.indexOf(it.id); return `<button class="tlbtn ${n >= 0 ? 'on' : ''}" data-id="${it.id}"><b>${n >= 0 ? n + 1 : ''}</b>${esc(it.text)}</button>`; }).join('')}</div>
            <button class="btn primary" id="ts" ${tlPick.length === v.items.length ? '' : 'disabled'}>Lock it in</button>`, timerRow(v));
          $app.querySelectorAll('[data-id]').forEach(b => b.onclick = () => {
            const id = b.dataset.id, n = tlPick.indexOf(id);
            if (n >= 0) tlPick = tlPick.slice(0, n); else tlPick.push(id);
            vib(15); draw();
          });
          $app.querySelector('#ts').onclick = () => act({ t: 'order', ids: tlPick });
        };
        return draw();
      }
      screen(`${resultMsg(v.gained)}<div class="lbl">Correct order</div><div class="vlist">${v.correct.map((t, i) => `<div class="tlbtn on"><b>${i + 1}</b>${esc(t)}${v.mine[i] === t ? ' ✅' : ''}</div>`).join('')}</div>`);
    },

    mostlikely(v) {
      if (v.phase === 'intro') return screen(msg('👉', 'Most Likely To', 'Be honest… 😏'));
      if (v.phase === 'vote') {
        if (v.voted) return screen(msg('🗳️', 'Vote in!', ''), timerRow(v));
        screen(`<h2>${esc(v.prompt)}…</h2><div class="vlist">${v.choices.map(p => `<button data-p="${p.id}">${avatar(p)} ${esc(p.name)}</button>`).join('')}</div>`, timerRow(v));
        $app.querySelectorAll('[data-p]').forEach(b => b.onclick = () => { vib(30); act({ t: 'vote', pid: b.dataset.p }); });
        return;
      }
      screen(resultMsg(v.gained, v.top.length ? `The room picked <b>${v.top.map(esc).join(' & ')}</b>` : ''));
    },

    guesstimate(v) {
      if (v.phase === 'intro') return screen(msg('🔢', 'Guesstimate', 'Closest guess wins!'));
      if (v.phase === 'guess') {
        if (v.guess != null) return screen(msg('🎯', `You guessed ${Number(v.guess).toLocaleString()}`, 'Waiting for others…'), timerRow(v));
        screen(`<h2>${esc(v.q)}</h2><input class="field" id="gn" data-keep="num${v.round}" inputmode="numeric" pattern="[0-9]*" placeholder="Your guess" style="font-size:34px;text-align:center">
          <button class="btn primary" id="gs">Submit guess</button>`, timerRow(v));
        const send = () => { const n = $app.querySelector('#gn').value.trim(); if (n !== '' && !isNaN(n.replace(/,/g, ''))) act({ t: 'guess', n }); };
        $app.querySelector('#gs').onclick = send;
        $app.querySelector('#gn').onkeydown = e => { if (e.key === 'Enter') send(); };
        return;
      }
      screen(resultMsg(v.gained, `Answer: <b>${Number(v.answer).toLocaleString()} ${esc(v.unit)}</b>${v.place ? ` · you placed #${v.place}` : ''}`));
    },

    kart(v) { startGamepad(v); },
  };

  // ---------- PartyKart gamepad ----------
  function startGamepad(v) {
    if (gp && gp.raceId === v.raceId) return;
    stopGamepad();
    gp = { raceId: v.raceId, s: { l: 0, r: 0, g: 0, b: 0, i: 0 }, timer: null };
    $app.innerHTML = `<div class="gamepad">
      <div class="badge">${avatar({ color: v.color, emoji: v.emoji })} <span>Your kart</span><span class="tip"> · turn sideways for best grip</span></div>
      <div class="side left"><button class="gpb steer" data-k="l">◀<small>LEFT</small></button><button class="gpb steer" data-k="r">▶<small>RIGHT</small></button></div>
      <div class="side right"><button class="gpb gas" data-k="g">⏩<small>GAS</small></button><button class="gpb item" data-k="i">🎁<small>ITEM</small></button><button class="gpb brake" data-k="b">⏪<small>BRAKE</small></button></div>
    </div>`;
    const pad = $app.querySelector('.gamepad');
    const held = new Map(); // pointerId -> key
    const send = () => socket.emit('fast', { t: 'in', s: gp.s });
    const sync = () => {
      const keys = new Set(held.values());
      let changed = false;
      for (const k of ['l', 'r', 'g', 'b', 'i']) { const on = keys.has(k) ? 1 : 0; if (gp.s[k] !== on) { gp.s[k] = on; changed = true; if (on) vib(k === 'i' ? 40 : 12); } }
      pad.querySelectorAll('[data-k]').forEach(b => b.classList.toggle('on', keys.has(b.dataset.k)));
      if (changed) send();
    };
    // Track each finger separately so you can steer and hold gas at the same time.
    // Sliding a finger between buttons switches which one is held.
    const keyAt = (x, y) => { const el = document.elementFromPoint(x, y); const b = el && el.closest('[data-k]'); return b ? b.dataset.k : null; };
    pad.addEventListener('pointerdown', e => { e.preventDefault(); const k = keyAt(e.clientX, e.clientY); if (k) { held.set(e.pointerId, k); sync(); } });
    pad.addEventListener('pointermove', e => { if (!held.has(e.pointerId)) return; const k = keyAt(e.clientX, e.clientY); if (k && k !== held.get(e.pointerId)) { held.set(e.pointerId, k); sync(); } });
    const up = e => { if (held.delete(e.pointerId)) sync(); };
    pad.addEventListener('pointerup', up); pad.addEventListener('pointercancel', up); pad.addEventListener('lostpointercapture', up);
    pad.addEventListener('contextmenu', e => e.preventDefault());
    // Keyboard fallback for testing on a laptop.
    gp.kd = e => { const k = { ArrowLeft: 'l', ArrowRight: 'r', ArrowUp: 'g', ArrowDown: 'b', ' ': 'i' }[e.key]; if (k) { held.set('key' + k, k); sync(); e.preventDefault(); } };
    gp.ku = e => { const k = { ArrowLeft: 'l', ArrowRight: 'r', ArrowUp: 'g', ArrowDown: 'b', ' ': 'i' }[e.key]; if (k) { held.delete('key' + k); sync(); } };
    window.addEventListener('keydown', gp.kd); window.addEventListener('keyup', gp.ku);
    gp.timer = setInterval(send, 250); // heartbeat so the host knows we're still here
    send();
  }
  function stopGamepad() {
    if (!gp) return;
    clearInterval(gp.timer);
    window.removeEventListener('keydown', gp.kd); window.removeEventListener('keyup', gp.ku);
    gp = null;
  }

  // Keep the screen awake during play where supported.
  async function wake() { try { if ('wakeLock' in navigator && document.visibilityState === 'visible') await navigator.wakeLock.request('screen'); } catch (e) { /* not supported */ } }
  document.addEventListener('visibilitychange', wake); document.addEventListener('click', wake, { once: true });
})();
