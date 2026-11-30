// Host (TV) screen.
(function () {
  const { esc, avatar, timerHtml } = FJ;
  const socket = FJ.net.host(); // creates or reclaims the room (see packages/ui/src/net.ts)
  const $main = document.getElementById('main');
  const $header = document.getElementById('header');
  const $footer = document.getElementById('footer');
  let state = null, games = [], tab = FJ.store.get('tab', 'Family');
  let lastKey = '', lastPlayers = 0;
  let sketch = { canvas: null, round: -1, strokes: [] };
  let doodles = { round: -1, imgs: {} };
  let race = null;

  fetch('/api/games').then(r => r.json()).then(g => { games = g; render(); });

  socket.on('view', v => {
    FJ.offset = v.serverNow - Date.now();
    const prev = state; state = v;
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
    render();
  });
  // Drawings arrive one per message; merge those for the same round.
  socket.on('doodles', d => { if (d.round !== doodles.round) doodles = { round: d.round, imgs: {} }; for (const x of d.imgs) doodles.imgs[x.pid] = x.img; render(); });
  socket.on('sketchSync', d => { sketch.round = d.round; sketch.strokes = d.strokes.slice(); redrawSketch(); });
  socket.on('sketch', m => {
    if (m.t === 'clear') { sketch.strokes = []; redrawSketch(); return; }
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
    else if (a === 'tab') { tab = b.dataset.tab; FJ.store.set('tab', tab); render(); }
    else if (a === 'kick') control({ t: 'kick', pid: b.dataset.pid });
    else if (a === 'fullscreen') { (document.documentElement.requestFullscreen || function () {}).call(document.documentElement); }
    else if (a === 'mute') { FJ.muted = !FJ.muted; render(); }
    else control({ t: a });
  });

  const joinUrl = () => `${location.origin}/play?room=${state.code}`;
  // QR code is made in the browser.
  const qr = { url: '', src: '' };
  function qrSrc() {
    const u = joinUrl();
    if (qr.url !== u) { qr.url = u; qr.src = ''; FJ.qr(u).then(src => { if (qr.url === u) { qr.src = src; render(); } }); }
    return qr.src;
  }

  function render() {
    if (!state) return;
    const v = state.view;
    if (v.type !== 'kart' && race) { race.stop(); race = null; }
    renderFooter(v);
    const r = R[v.type] || R.unknown;
    r(v);
  }

  function header(v, extra = '') {
    $header.innerHTML = `<span style="font-size:34px">${esc(v.emoji || '')}</span><span class="title">${esc(v.title || '')}</span>
      ${v.round ? `<span class="pill">Round ${v.round} / ${v.rounds}</span>` : ''}<span class="grow"></span>${extra}${v.phase && v.phase !== 'reveal' && v.phase !== 'intro' ? timerHtml(v) : ''}`;
  }

  function renderFooter(v) {
    const inGame = state.state === 'game';
    $footer.innerHTML = `<span class="logo">Fam<b>Jam</b></span>
      <span class="muted">Join at <b style="color:#fff">${esc(location.host)}/play</b> · code</span><span class="code">${esc(state.code)}</span>
      <span class="pill">👥 ${state.players.filter(p => p.connected).length}</span><span class="grow"></span>
      ${inGame ? `<button class="btn ghost" data-act="next">Skip ▶</button><button class="btn ghost" data-act="end">End game</button>` : ''}
      ${state.state === 'final' ? `<button class="btn ghost" data-act="lobby">Back to games</button>` : ''}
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

  const R = {
    unknown(v) { header({}); $main.innerHTML = `<div class="center grow big">Loading…</div>`; },

    lobby() {
      $header.innerHTML = `<span class="logo" style="font-size:34px">🎉 Fam<b>Jam</b></span><span class="grow"></span><span class="muted" style="font-size:20px">Pick a game to start</span>`;
      const players = state.players.filter(p => p.connected);
      const list = games.filter(g => g.category === tab);
      $main.innerHTML = `<div class="lobby">
        <div class="joinbox">
          <div class="url">On your phone or iPad, go to<br><b>${esc(location.host)}/play</b></div>
          <div class="muted">and enter the code</div>
          <div class="roomcode">${esc(state.code)}</div>
          <img src="${qrSrc()}" alt="QR code to join">
          <div class="muted">or scan to join</div>
          <div class="players">${players.length ? players.map(p => `<span class="pchip">${avatar(p)}${esc(p.name)}${state.leaderId === p.id ? ' 👑' : ''}<button data-act="kick" data-pid="${p.id}" title="Remove player" style="background:none;opacity:.5;font-size:14px;padding:0 0 0 6px">✕</button></span>`).join('') : '<span class="muted">Waiting for players…</span>'}</div>
        </div>
        <div class="gamepick">
          <div class="tabs">${['Family', 'Bible'].map(t => `<button class="${t === tab ? 'on' : ''}" data-act="tab" data-tab="${t}">${t === 'Family' ? '🏠 Family' : '📖 Bible'} games</button>`).join('')}</div>
          <div class="ggrid">${list.map(g => `<button class="gcard" data-act="start" data-game="${g.key}"><span class="ge">${g.emoji}</span><span class="gn">${esc(g.name)}</span><span class="gb">${esc(g.blurb)}</span><span class="gm">${g.minPlayers > 1 ? g.minPlayers + '+ players' : '1+ players'}</span></button>`).join('')}</div>
        </div></div>`;
    },

    final(v) {
      $header.innerHTML = `<span style="font-size:34px">${esc(v.emoji)}</span><span class="title">${esc(v.game)} · Final results</span>`;
      const b = v.board || [];
      const order = [b[1], b[0], b[2]];
      const heights = [150, 210, 110];
      $main.innerHTML = `<div class="center grow">
        <div class="podium">${order.map((p, i) => p ? `<div class="step">${avatar(p)}<div class="nm">${esc(p.name)}</div><div class="pts">${p.score}</div><div class="block" style="height:${heights[i]}px;${i === 1 ? 'background:var(--gold);color:var(--bg1)' : ''}">${[2, 1, 3][i]}</div></div>` : '').join('')}</div>
        <div class="row" style="flex-wrap:wrap;justify-content:center;max-width:1000px">${b.slice(3).map((p, i) => `<span class="pchip">${i + 4}. ${avatar(p)}${esc(p.name)} · ${p.score}</span>`).join('')}</div>
        <div class="row" style="margin-top:26px"><button class="btn primary" data-act="start" data-game="${esc(state.gameKey || '')}">Play again</button><button class="btn" data-act="lobby">Pick another game</button></div>
      </div>`;
      // "Play again" needs the key of the game that just ended.
      const again = $main.querySelector('[data-act="start"]');
      const g = games.find(x => x.name === v.game); if (g) again.dataset.game = g.key; else again.remove();
    },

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

    bluff(v) {
      header(v);
      if (v.phase === 'intro') { $main.innerHTML = introHtml(v, '✍️ Write a convincing fake · 🗳️ Vote for the truth · 🦊 Score when others fall for your lie'); return; }
      const prompt = `<div class="prompt">${esc(v.prompt).replace('____', '<span style="color:var(--gold)">_____</span>')}</div>`;
      if (v.phase === 'write') $main.innerHTML = `<div class="center grow" style="gap:30px">${prompt}<div class="big muted">Write a fake answer on your device!</div>${doneChips(v)}</div>`;
      else if (v.phase === 'vote') $main.innerHTML = `<div class="center grow" style="gap:24px">${prompt}<div class="blist" style="width:100%">${v.options.map((o, i) => `<div class="bopt" style="animation-delay:${i * 60}ms">${esc(o.text)}</div>`).join('')}</div><div class="big muted" style="font-size:24px">Which one is real? Vote on your device.</div>${doneChips(v)}</div>`;
      else $main.innerHTML = `<div class="split"><div style="display:flex;flex-direction:column;gap:16px;overflow:auto">${prompt}<div class="blist">${v.options.map((o, i) => `<div class="bopt ${o.truth ? 'truth' : ''}" style="animation-delay:${i * 120}ms">${o.truth ? '✅ ' : ''}${esc(o.text)}
          <div class="who">${o.truth ? '<b>THE TRUTH</b>' : o.authors.length ? `Written by ${o.authors.map(a => avatar(a) + ' ' + esc(a.name)).join(', ')}` : ''}</div>${o.voters.length ? `<div class="who">${o.truth ? 'Found it:' : 'Fooled:'} ${o.voters.map(a => avatar(a)).join('')}</div>` : ''}</div>`).join('')}</div></div>${boardHtml(v.board)}</div>`;
    },

    doodle(v) {
      header(v);
      if (v.phase === 'intro') { $main.innerHTML = introHtml(v, '🎨 Draw on your device · 🗳️ Vote for your favorite (not your own!)'); return; }
      const prompt = `<div class="prompt">${esc(v.prompt)}</div>`;
      if (v.phase === 'draw') { $main.innerHTML = `<div class="center grow" style="gap:30px"><div class="big muted">Everyone draw:</div>${prompt}${doneChips(v)}</div>`; return; }
      const max = Math.max(0, ...(v.order || []).map(o => o.votes || 0));
      const figs = (v.order || []).map((o, i) => `<figure class="${v.phase === 'reveal' && max && o.votes === max ? 'win' : ''}" style="animation-delay:${i * 80}ms"><span class="num">${o.num}</span>
          ${doodles.imgs[o.pid] ? `<img src="${doodles.imgs[o.pid]}" alt="">` : '<div style="aspect-ratio:1"></div>'}
          ${v.phase === 'reveal' && o.by ? `<figcaption>${avatar(o.by)} ${esc(o.by.name)} <span style="margin-left:auto">❤️ ${o.votes}</span></figcaption>` : ''}</figure>`).join('');
      if (v.phase === 'vote') $main.innerHTML = `<div style="display:flex;flex-direction:column;gap:14px;flex:1;min-height:0">${prompt}<div class="gallery">${figs}</div><div class="center">${doneChips(v)}</div></div>`;
      else $main.innerHTML = `<div class="split"><div style="display:flex;flex-direction:column;gap:14px;min-height:0">${prompt}<div class="gallery">${figs || '<div class="big muted">Not enough drawings this round.</div>'}</div></div>${boardHtml(v.board)}</div>`;
    },

    sketch(v) {
      header(v, v.phase === 'draw' ? `<span class="pill" style="font-size:20px">✅ ${v.correctCount}/${v.guessers} guessed</span>` : '');
      if (v.phase === 'intro') { $main.innerHTML = introHtml(v, '✏️ One player draws · ⌨️ Everyone else types guesses · ⚡ Faster = more points'); return; }
      if (!sketch.canvas) { sketch.canvas = document.createElement('canvas'); sketch.canvas.width = sketch.canvas.height = 900; }
      const side = v.phase === 'reveal'
        ? `<div class="center" style="gap:10px"><div class="muted">The word was</div><div class="big" style="color:var(--gold)">${esc(v.word)}</div></div>${boardHtml(v.board)}`
        : `<div class="center" style="gap:8px">${avatar(v.drawer)}<div style="font-size:22px"><b>${esc(v.drawer && v.drawer.name)}</b> is drawing</div>${v.category ? `<span class="pill">${esc(v.category)}</span>` : ''}</div>
           <div class="hint">${esc(v.hint)}</div><div class="muted center">${v.letters} letters · guess on your device</div>
           <div class="feed">${v.feed.slice().reverse().map(f => f.correct ? `<div class="ok">${esc(f.emoji)} ${esc(f.name)} got it!</div>` : `<div>${esc(f.emoji)} <b>${esc(f.name)}</b>: ${esc(f.text)}</div>`).join('')}</div>`;
      $main.innerHTML = `<div class="sketchwrap"><div class="canvasbox" id="cbox"></div><div style="display:flex;flex-direction:column;gap:16px;min-height:0;overflow:hidden">${side}</div></div>`;
      const box = document.getElementById('cbox');
      box.appendChild(sketch.canvas);
      if (sketch.round !== v.round && v.phase === 'draw') { sketch.round = v.round; sketch.strokes = []; redrawSketch(); }
    },

    timeline(v) {
      header(v);
      if (v.phase === 'intro') { $main.innerHTML = introHtml(v, '👆 Tap the events on your device from FIRST to LAST'); return; }
      if (v.phase === 'order') $main.innerHTML = `<div class="center grow" style="gap:22px"><div class="big">${esc(v.setTitle)}</div><div class="muted" style="font-size:22px">Put these in order on your device — earliest first</div>
          <div class="tl">${v.items.map((it, i) => `<div class="ev" style="animation-delay:${i * 80}ms"><b>?</b>${esc(it.text)}</div>`).join('')}</div>${doneChips(v)}</div>`;
      else {
        const gains = Object.fromEntries(v.results.map(r => [r.id, r.gained]));
        $main.innerHTML = `<div class="split"><div class="center" style="gap:18px"><div class="big">${esc(v.setTitle)}</div><div class="tl">${v.correct.map((t, i) => `<div class="ev" style="animation-delay:${i * 200}ms"><b>${i + 1}</b>${esc(t)}</div>`).join('')}</div>
          <div class="row" style="flex-wrap:wrap;justify-content:center">${v.results.map(r => `<span class="pchip">${avatar(r)} ${esc(r.name)}: ${r.right}/4${r.right === 4 ? ' 🎯' : ''}</span>`).join('')}</div></div>${boardHtml(v.board, 'Leaderboard', gains)}</div>`;
      }
    },

    mostlikely(v) {
      header(v);
      if (v.phase === 'intro') { $main.innerHTML = introHtml(v, '👉 Vote for a player · 🤝 Match the majority to score'); return; }
      const prompt = `<div class="prompt">${esc(v.prompt)}…</div>`;
      if (v.phase === 'vote') { $main.innerHTML = `<div class="center grow" style="gap:30px">${prompt}<div class="big muted" style="font-size:26px">Vote on your device</div>${doneChips(v)}</div>`; return; }
      const max = Math.max(1, ...v.tally.map(t => t.votes));
      $main.innerHTML = `<div class="split"><div class="center" style="gap:22px">${prompt}<div class="bars">${v.tally.map(t => `<div class="bar ${t.top ? 'top' : ''}">${avatar(t)}<span style="width:150px">${esc(t.name)}${t.top ? ' 👑' : ''}</span><div class="track"><div class="fill" style="width:${t.votes / max * 100}%;background:${esc(t.color)}"></div></div><span style="width:40px">${t.votes}</span></div>`).join('')}</div></div>${boardHtml(v.board)}</div>`;
    },

    guesstimate(v) {
      header(v);
      if (v.phase === 'intro') { $main.innerHTML = introHtml(v, '🔢 Type a number · 🎯 Closest gets 1000 · exact = +500 bonus'); return; }
      const q = `<div class="prompt">${esc(v.q)}</div>`;
      if (v.phase === 'guess') { $main.innerHTML = `<div class="center grow" style="gap:30px">${q}<div class="big muted" style="font-size:26px">Enter your guess on your device</div>${doneChips(v)}</div>`; return; }
      const gains = Object.fromEntries(v.ranked.map(r => [r.id, r.gained]));
      $main.innerHTML = `<div class="split"><div class="center" style="gap:20px">${q}<div class="huge" style="color:var(--gold)">${Number(v.answer).toLocaleString()} <span style="font-size:.4em">${esc(v.unit)}</span></div>
        <div class="bars">${v.ranked.map((r, i) => `<div class="brow" style="font-size:24px;animation:pop .3s ${i * 100}ms backwards"><span style="width:34px">${['🥇', '🥈', '🥉'][r.place] || r.place + 1}</span>${avatar(r)}<span>${esc(r.name)}</span><span class="grow"></span><span>${Number(r.n).toLocaleString()}</span>${r.gained ? `<span class="gain">+${r.gained}</span>` : ''}</div>`).join('')}</div></div>${boardHtml(v.board, 'Leaderboard', gains)}</div>`;
    },

    kart(v) {
      $header.innerHTML = '';
      if (race && race.id === v.raceId) return;
      if (race) race.stop();
      $main.innerHTML = `<div class="kartstage"><canvas id="kartc"></canvas></div>`;
      race = FJKart.start(document.getElementById('kartc'), { id: v.raceId, racers: v.racers, laps: v.laps, track: v.track, sfx: FJ.sfx, autopilot: new URLSearchParams(location.search).has('autopilot') },
        order => socket.emit('hostact', { t: 'kartDone', order }));
    },
  };

  function redrawSketch() {
    const c = sketch.canvas; if (!c) return;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height);
    sketch.strokes.forEach(s => FJ.drawStroke(ctx, s, c.width));
  }
})();
