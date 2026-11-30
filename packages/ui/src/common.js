// Shared helpers for the host screen and the phone controller.
(function () {
  const FJ = (window.FJ = {});
  FJ.offset = 0; // serverNow - Date.now()
  FJ.esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  FJ.SHAPES = ['▲', '◆', '●', '■'];
  FJ.AVATARS = ['😀', '😎', '🤠', '🥳', '🤓', '😺', '🐶', '🦊', '🐼', '🦁', '🐸', '🐵', '🦄', '🐙', '🦖', '👑', '🚀', '⚽'];
  FJ.store = {
    get(k, d) { try { const v = localStorage.getItem('fj_' + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem('fj_' + k, JSON.stringify(v)); } catch (e) { /* storage unavailable */ } },
  };
  // Character art when the slot has it (FJ.avatarArt is set by the app), else the slot's glyph.
  FJ.avatar = (p, extra = '') => {
    if (!p) return '';
    const url = FJ.avatarArt && FJ.avatarArt(p);
    const inner = url ? `<img src="${FJ.esc(url)}" alt="" style="width:100%;height:100%;object-fit:cover;border-radius:50%">` : FJ.esc(p.emoji);
    return `<span class="avatar ${extra}" style="background:${FJ.esc(p.color)};overflow:hidden">${inner}</span>`;
  };
  FJ.timerHtml = v => v && v.endsAt ? `<div class="timer" data-ends="${v.endsAt}" data-dur="${v.duration}"><span></span></div>` : '';

  // One animation loop keeps every countdown ring in sync with the server clock.
  const tickers = new Set();
  FJ.onTick = fn => tickers.add(fn);
  function loop() {
    const now = Date.now() + FJ.offset;
    document.querySelectorAll('.timer[data-ends]').forEach(el => {
      const ends = +el.dataset.ends, dur = +el.dataset.dur || 1;
      const left = Math.max(0, ends - now);
      const secs = Math.ceil(left / 1000);
      el.style.setProperty('--p', Math.min(1, left / dur));
      el.classList.toggle('low', secs <= 5);
      const sp = el.firstElementChild; if (sp && sp.textContent !== String(secs)) sp.textContent = secs;
    });
    tickers.forEach(fn => fn(now));
    requestAnimationFrame(loop);
  }
  requestAnimationFrame(loop);

  // Tiny synth for host sound effects (no audio files needed).
  let ac = null;
  FJ.unlockAudio = () => { try { ac = ac || new (window.AudioContext || window.webkitAudioContext)(); ac.resume(); } catch (e) { /* no audio */ } };
  FJ.sfx = (kind) => {
    if (!ac || FJ.muted) return;
    const notes = { tick: [[880, 0.05]], ding: [[660, 0.12], [990, 0.25]], join: [[520, 0.08], [780, 0.12]], go: [[440, .15], [660, .15], [880, .3]], buzz: [[160, 0.3]], win: [[523, .15], [659, .15], [784, .15], [1046, .4]] }[kind] || [];
    let t = ac.currentTime;
    for (const [f, d] of notes) {
      const o = ac.createOscillator(), g = ac.createGain();
      o.type = kind === 'buzz' ? 'sawtooth' : 'triangle'; o.frequency.value = f;
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.25, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + d);
      o.connect(g).connect(ac.destination); o.start(t); o.stop(t + d + 0.02); t += d * 0.9;
    }
  };

  // Drawing pad. Coordinates are normalized 0..1 so any screen can replay them.
  // onStroke(segment) is called every ~50ms while drawing (for live streaming).
  FJ.createPad = function (opts = {}) {
    const wrap = document.createElement('div');
    const canvas = document.createElement('canvas');
    canvas.className = 'pad';
    const colors = ['#111111', '#ef4444', '#f97316', '#facc15', '#22c55e', '#3b82f6', '#a855f7', '#8b5a2b', '#ffffff'];
    const sizes = [4, 10, 22];
    let color = colors[0], size = sizes[0];
    const tools = document.createElement('div');
    tools.className = 'tools';
    tools.innerHTML = colors.map(c => `<button class="sw${c === color ? ' on' : ''}" data-c="${c}" style="background:${c}" aria-label="color"></button>`).join('') +
      sizes.map(s => `<button class="sz${s === size ? ' on' : ''}" data-s="${s}" aria-label="size"><i style="width:${s / 2 + 4}px;height:${s / 2 + 4}px"></i></button>`).join('') +
      `<button class="btn ghost" data-clear style="padding:8px 12px;font-size:15px">Clear</button>`;
    tools.addEventListener('click', e => {
      const b = e.target.closest('button'); if (!b) return;
      if (b.dataset.c) { color = b.dataset.c; tools.querySelectorAll('.sw').forEach(x => x.classList.toggle('on', x === b)); }
      if (b.dataset.s) { size = +b.dataset.s; tools.querySelectorAll('.sz').forEach(x => x.classList.toggle('on', x === b)); }
      if (b.hasAttribute('data-clear')) { pad.clear(); opts.onClear && opts.onClear(); }
    });
    wrap.append(canvas, tools);
    wrap.style.display = 'flex'; wrap.style.flexDirection = 'column'; wrap.style.gap = '10px';
    const ctx = canvas.getContext('2d');
    const strokes = [];
    let cur = null, pending = [], lastSent = null, sid = 0;
    function resize() {
      const r = canvas.getBoundingClientRect(); if (!r.width) return;
      const d = window.devicePixelRatio || 1;
      if (canvas.width === Math.round(r.width * d)) return;
      canvas.width = Math.round(r.width * d); canvas.height = Math.round(r.width * d);
      redraw();
    }
    function drawSeg(s) { FJ.drawStroke(ctx, s, canvas.width); }
    function redraw() { ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, canvas.width, canvas.height); strokes.forEach(drawSeg); }
    const pt = e => { const r = canvas.getBoundingClientRect(); return [+((e.clientX - r.left) / r.width).toFixed(4), +((e.clientY - r.top) / r.height).toFixed(4)]; };
    function flush() {
      if (!cur || !pending.length) return;
      const seg = { id: cur.id, c: cur.c, w: cur.w, p: (lastSent ? [lastSent] : []).concat(pending) };
      lastSent = pending[pending.length - 1]; pending = [];
      opts.onStroke && opts.onStroke(seg);
    }
    let flushT = null;
    canvas.addEventListener('pointerdown', e => {
      e.preventDefault(); canvas.setPointerCapture(e.pointerId); resize();
      cur = { id: 's' + (sid++), c: color, w: size, p: [pt(e)] }; strokes.push(cur);
      pending = [cur.p[0]]; lastSent = null; drawSeg({ ...cur, p: [cur.p[0], cur.p[0]] });
      flushT = setInterval(flush, 50);
    });
    canvas.addEventListener('pointermove', e => {
      if (!cur) return; e.preventDefault();
      const p = pt(e); const last = cur.p[cur.p.length - 1];
      if (Math.hypot(p[0] - last[0], p[1] - last[1]) < 0.003) return;
      cur.p.push(p); pending.push(p);
      drawSeg({ c: cur.c, w: cur.w, p: [last, p] });
    });
    const end = () => { if (!cur) return; flush(); clearInterval(flushT); if (pending.length === 0 && cur.p.length === 1) opts.onStroke && opts.onStroke({ id: cur.id, c: cur.c, w: cur.w, p: [cur.p[0], cur.p[0]] }); cur = null; };
    canvas.addEventListener('pointerup', end); canvas.addEventListener('pointercancel', end);
    const pad = {
      el: wrap, canvas, strokes,
      clear() { strokes.length = 0; redraw(); },
      fit: resize,
      toImage() { const out = document.createElement('canvas'); out.width = out.height = 400; const c = out.getContext('2d'); c.fillStyle = '#fff'; c.fillRect(0, 0, 400, 400); strokes.forEach(s => FJ.drawStroke(c, s, 400)); return out.toDataURL('image/jpeg', 0.72); },
      isEmpty: () => strokes.length === 0,
    };
    new ResizeObserver(resize).observe(canvas);
    return pad;
  };

  // Stroke width is relative to a 500px canvas so drawings look the same everywhere.
  FJ.drawStroke = function (ctx, s, size) {
    if (!s.p || !s.p.length) return;
    ctx.strokeStyle = s.c; ctx.fillStyle = s.c; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.lineWidth = Math.max(1, s.w * size / 500);
    ctx.beginPath();
    ctx.moveTo(s.p[0][0] * size, s.p[0][1] * size);
    if (s.p.length === 1) ctx.lineTo(s.p[0][0] * size + 0.01, s.p[0][1] * size);
    for (let i = 1; i < s.p.length; i++) ctx.lineTo(s.p[i][0] * size, s.p[i][1] * size);
    ctx.stroke();
  };
})();
