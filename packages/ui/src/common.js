// Shared helpers for the host screen and the phone controller.
(function () {
  const FJ = (window.FJ = {});
  FJ.offset = 0; // serverNow - Date.now()
  FJ.esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  FJ.SHAPES = ['▲', '◆', '●', '■'];
  FJ.AVATARS = ['🐻', '🐧', '🦊', '🐰', '🐶', '🦒', '🐨', '🦝', '🦁', '🐘', '🐢', '🐱', '🐼', '🦦', '🦔', '🦩'];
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
    const notes = { tick: [[880, 0.05]], ding: [[660, 0.12], [990, 0.25]], join: [[520, 0.08], [780, 0.12]], go: [[440, .15], [660, .15], [880, .3]], buzz: [[160, 0.3]], tock: [[330, 0.03]], win: [[523, .15], [659, .15], [784, .15], [1046, .4]], boing: [[300, .05], [540, .1]], pop: [[980, .04]], honk: [[233, .22]], thud: [[95, .07]], whoosh: [[400, .05], [700, .05], [1000, .08]] }[kind] || [];
    let t = ac.currentTime;
    for (const [f, d] of notes) {
      const o = ac.createOscillator(), g = ac.createGain();
      o.type = kind === 'buzz' ? 'sawtooth' : 'triangle'; o.frequency.value = f;
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.25, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + d);
      o.connect(g).connect(ac.destination); o.start(t); o.stop(t + d + 0.02); t += d * 0.9;
    }
  };

  // ─── Drawing kit ────────────────────────────────────────────────────────────────────────────
  // Coordinates are normalized 0..1 so any screen can replay a drawing. A stroke is
  //   { id, c: color, w: size, p: points, k?: kind, key?: sticker slot }
  // kinds: pen (default), erase, line, rect, oval (p = two corners) and stk (sticker: p = centre,
  // w = size in % of the canvas, key = sticker slot). Canvases are transparent: the paper (white
  // or parchment) is the element's CSS background, so the eraser cuts back to the paper.
  FJ.PEN_KINDS = ['pen', 'erase'];
  FJ.SHAPE_KINDS = ['line', 'rect', 'oval'];

  // Who Said It? portraits: slot bible.portrait.<speaker id>. Until the owner's art exists, a stand-in:
  // symbols for God and Jesus (never a face), an emoji for the animals, otherwise the speaker's initial.
  const PORTRAIT_STANDIN = { god: '✨', jesus: '🐑', serpent: '🐍', donkey: '🫏', satan: '🌑' };
  // "to The sailors" reads "to the sailors" mid-sentence.
  FJ.toWhom = t => String(t).replace(/^(The|His|Her|A|An) /, m => m.toLowerCase());
  FJ.portrait = function (sid, name, cls) {
    const url = sid && FJ.slotUrl && FJ.slotUrl('bible.portrait.' + sid);
    if (url) return `<img class="portrait ${cls || ''}" src="${FJ.esc(url)}" alt="${FJ.esc(name || '')}">`;
    const n = String(name || '?').replace(/^(King|Governor|A|The|Pontius)\s+/, '');
    return `<span class="portrait ph ${cls || ''}" aria-hidden="true">${PORTRAIT_STANDIN[sid] || FJ.esc(n.charAt(0).toUpperCase())}</span>`;
  };

  // Sticker art: slot keys come from the art manifest (FJ.stickers, set by each app). Until a
  // file exists the sticker draws its emoji stand-in. When art finishes loading, canvases redraw.
  const stickerImgs = {};
  FJ.stickerEmoji = key => { for (const set of Object.values(FJ.stickers || {})) for (const s of set) if (s.key === key) return s.emoji; return '⭐'; };
  function stickerImg(key) {
    if (key in stickerImgs) return stickerImgs[key];
    const url = FJ.slotUrl && FJ.slotUrl(key);
    if (!url) return (stickerImgs[key] = null);
    const img = new Image();
    img.onload = () => window.dispatchEvent(new Event('fj-art'));
    img.src = url;
    return (stickerImgs[key] = img);
  }

  // Stroke width is relative to a 500px canvas so drawings look the same everywhere.
  FJ.drawStroke = function (ctx, s, size) {
    if (!s || !s.p || !s.p.length) return;
    const k = s.k || 'pen';
    const X = q => q[0] * size, Y = q => q[1] * size;
    ctx.save();
    if (k === 'stk') {
      const px = Math.max(8, (s.w || 18) / 100 * size), img = stickerImg(s.key);
      if (img && img.complete && img.naturalWidth) ctx.drawImage(img, X(s.p[0]) - px / 2, Y(s.p[0]) - px / 2, px, px);
      else { ctx.font = `${Math.round(px * 0.85)}px "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(FJ.stickerEmoji(s.key), X(s.p[0]), Y(s.p[0])); }
      ctx.restore(); return;
    }
    ctx.globalCompositeOperation = k === 'erase' ? 'destination-out' : 'source-over';
    ctx.strokeStyle = k === 'erase' ? '#000' : s.c; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.lineWidth = Math.max(1, s.w * size / 500);
    ctx.beginPath();
    const a = s.p[0], b = s.p[s.p.length - 1];
    if (k === 'rect') ctx.rect(Math.min(X(a), X(b)), Math.min(Y(a), Y(b)), Math.abs(X(b) - X(a)), Math.abs(Y(b) - Y(a)));
    else if (k === 'oval') ctx.ellipse((X(a) + X(b)) / 2, (Y(a) + Y(b)) / 2, Math.abs(X(b) - X(a)) / 2 + 0.5, Math.abs(Y(b) - Y(a)) / 2 + 0.5, 0, 0, Math.PI * 2);
    else {
      ctx.moveTo(X(a), Y(a));
      if (s.p.length === 1) ctx.lineTo(X(a) + 0.01, Y(a));
      for (let i = 1; i < s.p.length; i++) ctx.lineTo(X(s.p[i]), Y(s.p[i]));
    }
    ctx.stroke();
    ctx.restore();
  };
  /** Clear a canvas and draw a whole list of strokes. */
  FJ.drawAll = function (canvas, strokes) {
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    (strokes || []).forEach(s => FJ.drawStroke(ctx, s, canvas.width));
  };
  /** Strokes with live segments joined back into whole strokes (same id = same stroke). */
  FJ.joinStrokes = function (list) {
    const out = [], byId = {};
    for (const s of list || []) {
      const k = s.k || 'pen';
      if (FJ.PEN_KINDS.includes(k) && byId[s.id]) { const t = byId[s.id]; t.p = t.p.concat(s.p.slice(t.p.length && s.p.length > 1 ? 1 : 0)); continue; }
      const c = { ...s, p: s.p.slice() }; out.push(c); if (FJ.PEN_KINDS.includes(k)) byId[s.id] = c;
    }
    return out;
  };
  /** Time-lapse: replays the drawing on `canvas` over `ms`. Returns a stop function. */
  FJ.timelapse = function (canvas, strokes, ms = 4000, done) {
    const list = FJ.joinStrokes(strokes);
    const total = list.reduce((n, s) => n + Math.max(1, s.p.length), 0) || 1;
    const t0 = performance.now(); let raf = 0, stopped = false;
    const frame = now => {
      if (stopped) return;
      const upto = Math.min(total, Math.ceil(total * (now - t0) / ms));
      const ctx = canvas.getContext('2d'); ctx.clearRect(0, 0, canvas.width, canvas.height);
      let n = 0;
      for (const s of list) {
        const len = Math.max(1, s.p.length);
        if (n + len <= upto) FJ.drawStroke(ctx, s, canvas.width);
        else { if (FJ.PEN_KINDS.includes(s.k || 'pen') && upto > n) FJ.drawStroke(ctx, { ...s, p: s.p.slice(0, upto - n) }, canvas.width); break; }
        n += len;
      }
      if (upto < total) raf = requestAnimationFrame(frame); else if (done) done();
    };
    raf = requestAnimationFrame(frame);
    return () => { stopped = true; cancelAnimationFrame(raf); };
  };

  // The pad on a phone. opts:
  //   onStroke(seg)  live pen/eraser segments every ~50 ms; shapes and stickers once, when placed
  //   onUndo(id), onClear()
  //   stickers: 'family' | 'bible'   which sticker set the tray shows
  //   paper: 'white' | 'parchment'
  //   base: strokes drawn first that can't be undone or cleared (Doodle Duel's "finish the doodle" squiggle)
  FJ.createPad = function (opts = {}) {
    const wrap = document.createElement('div');
    wrap.className = 'padwrap';
    const canvas = document.createElement('canvas');
    canvas.className = 'pad' + (opts.paper === 'parchment' ? ' parchment' : '');
    const paperUrl = opts.paper === 'parchment' && FJ.slotUrl && FJ.slotUrl('frame.parchment');
    if (paperUrl) canvas.style.backgroundImage = `url("${paperUrl}")`;
    const colors = ['#111111', '#ef4444', '#f97316', '#facc15', '#22c55e', '#3b82f6', '#a855f7', '#8b5a2b', '#ffffff'];
    const sizes = [4, 10, 22];
    const STK_SIZE = 18;
    const set = (FJ.stickers && FJ.stickers[opts.stickers || 'family']) || [];
    let color = colors[0], size = sizes[0], tool = 'pen', sticker = set[0] && set[0].key;
    const TOOLS = [['pen', '✏️', 'Pen'], ['erase', '🧽', 'Eraser'], ['line', '╱', 'Line'], ['rect', '▭', 'Box'], ['oval', '◯', 'Circle'], ['stk', '⭐', 'Stickers']];
    const bar = document.createElement('div');
    bar.className = 'tools kit';
    bar.innerHTML = TOOLS.map(([k, ic, name]) => `<button class="tool${k === tool ? ' on' : ''}" data-tool="${k}" aria-label="${name}" title="${name}">${ic}</button>`).join('') +
      `<button class="tool" data-undo aria-label="Undo" title="Undo">↶</button><button class="tool" data-clear aria-label="Clear" title="Clear">🗑️</button>`;
    const pal = document.createElement('div');
    pal.className = 'tools';
    pal.innerHTML = colors.map(c => `<button class="sw${c === color ? ' on' : ''}" data-c="${c}" style="background:${c}" aria-label="color"></button>`).join('') +
      `<label class="sw picker" aria-label="Any color" title="Any color"><input type="color" value="#111111"></label>` +
      sizes.map(s => `<button class="sz${s === size ? ' on' : ''}" data-s="${s}" aria-label="size"><i style="width:${s / 2 + 4}px;height:${s / 2 + 4}px"></i></button>`).join('');
    const tray = document.createElement('div');
    tray.className = 'tools stickers';
    tray.hidden = true;
    tray.innerHTML = set.map(s => `<button class="stk${s.key === sticker ? ' on' : ''}" data-stk="${s.key}" aria-label="${FJ.esc(s.name)}">${(FJ.slotUrl && FJ.slotUrl(s.key)) ? `<img src="${FJ.esc(FJ.slotUrl(s.key))}" alt="">` : s.emoji}</button>`).join('');
    const pick = (box, sel, el) => box.querySelectorAll(sel).forEach(x => x.classList.toggle('on', x === el));
    function onTools(e) {
      const b = e.target.closest('button'); if (!b) return;
      if (b.dataset.tool) { tool = b.dataset.tool; pick(bar, '[data-tool]', b); tray.hidden = tool !== 'stk'; pal.hidden = tool === 'stk'; }
      if (b.dataset.c) { color = b.dataset.c; pick(pal, '.sw', b); if (tool === 'erase' || tool === 'stk') selectTool('pen'); }
      if (b.dataset.s) { size = +b.dataset.s; pick(pal, '.sz', b); }
      if (b.dataset.stk) { sticker = b.dataset.stk; pick(tray, '.stk', b); }
      if (b.hasAttribute('data-undo')) pad.undo();
      if (b.hasAttribute('data-clear')) { pad.clear(); opts.onClear && opts.onClear(); }
    }
    function selectTool(k) { const b = bar.querySelector(`[data-tool="${k}"]`); if (b) onTools({ target: b }); }
    [bar, pal, tray].forEach(x => x.addEventListener('click', onTools));
    const picker = pal.querySelector('input[type=color]');
    picker.addEventListener('input', () => { color = picker.value; const l = picker.parentElement; l.style.background = color; pick(pal, '.sw', l); if (tool === 'erase' || tool === 'stk') selectTool('pen'); });
    wrap.append(canvas, bar, pal, tray);
    wrap.style.display = 'flex'; wrap.style.flexDirection = 'column'; wrap.style.gap = '8px';

    const ctx = canvas.getContext('2d');
    const base = (opts.base || []).map(s => ({ ...s, base: true }));
    const strokes = base.slice();
    let cur = null, pending = [], lastSent = null, sid = 0, flushT = null;
    function resize() {
      const r = canvas.getBoundingClientRect(); if (!r.width) return;
      const d = window.devicePixelRatio || 1;
      if (canvas.width === Math.round(r.width * d)) return;
      canvas.width = Math.round(r.width * d); canvas.height = Math.round(r.width * d);
      redraw();
    }
    function redraw(extra) { FJ.drawAll(canvas, extra ? strokes.concat([extra]) : strokes); }
    window.addEventListener('fj-art', () => redraw());
    const clamp = v => Math.min(1, Math.max(0, v));
    const pt = e => { const r = canvas.getBoundingClientRect(); return [+clamp((e.clientX - r.left) / r.width).toFixed(4), +clamp((e.clientY - r.top) / r.height).toFixed(4)]; };
    const out = s => { const o = { id: s.id, c: s.c, w: s.w, p: s.p }; if (s.k && s.k !== 'pen') o.k = s.k; if (s.key) o.key = s.key; return o; };
    function flush() {
      if (!cur || !pending.length) return;
      const seg = { ...out(cur), p: (lastSent ? [lastSent] : []).concat(pending) };
      lastSent = pending[pending.length - 1]; pending = [];
      opts.onStroke && opts.onStroke(seg);
    }
    canvas.addEventListener('pointerdown', e => {
      e.preventDefault(); canvas.setPointerCapture(e.pointerId); resize();
      const p = pt(e), id = 's' + (sid++) + Math.random().toString(36).slice(2, 5);
      if (tool === 'stk') {
        if (!sticker) return;
        const s = { id, c: '#000', w: STK_SIZE, p: [p], k: 'stk', key: sticker };
        strokes.push(s); redraw(); opts.onStroke && opts.onStroke(out(s));
        return;
      }
      cur = { id, c: tool === 'erase' ? '#000' : color, w: tool === 'erase' ? Math.max(size, 14) : size, p: [p], k: tool };
      if (FJ.SHAPE_KINDS.includes(tool)) { cur.p = [p, p]; return; }
      strokes.push(cur);
      pending = [cur.p[0]]; lastSent = null; FJ.drawStroke(ctx, { ...cur, p: [cur.p[0], cur.p[0]] }, canvas.width);
      flushT = setInterval(flush, 50);
    });
    canvas.addEventListener('pointermove', e => {
      if (!cur) return; e.preventDefault();
      const p = pt(e);
      if (FJ.SHAPE_KINDS.includes(cur.k)) { cur.p[1] = p; redraw(cur); return; }
      const last = cur.p[cur.p.length - 1];
      if (Math.hypot(p[0] - last[0], p[1] - last[1]) < 0.003) return;
      cur.p.push(p); pending.push(p);
      FJ.drawStroke(ctx, { ...cur, p: [last, p] }, canvas.width);
    });
    const end = () => {
      if (!cur) return;
      if (FJ.SHAPE_KINDS.includes(cur.k)) {
        const [a, b] = cur.p;
        if (Math.hypot(a[0] - b[0], a[1] - b[1]) > 0.01) { strokes.push(cur); redraw(); opts.onStroke && opts.onStroke(out(cur)); } else redraw();
        cur = null; return;
      }
      flush(); clearInterval(flushT);
      if (pending.length === 0 && cur.p.length === 1) opts.onStroke && opts.onStroke({ ...out(cur), p: [cur.p[0], cur.p[0]] });
      cur = null;
    };
    canvas.addEventListener('pointerup', end); canvas.addEventListener('pointercancel', end);
    const own = () => strokes.filter(s => !s.base);
    const pad = {
      el: wrap, canvas,
      get strokes() { return strokes; },
      undo() {
        if (cur) return;
        for (let i = strokes.length - 1; i >= 0; i--) if (!strokes[i].base) { const [s] = strokes.splice(i, 1); redraw(); opts.onUndo && opts.onUndo(s.id); return; }
      },
      clear() { strokes.length = 0; strokes.push(...base); redraw(); },
      fit: resize,
      /** The player's own strokes (not the base squiggle), for submitting a whole drawing. */
      toStrokes() { return own().map(out); },
      isEmpty: () => own().length === 0,
    };
    new ResizeObserver(resize).observe(canvas);
    return pad;
  };
})();
