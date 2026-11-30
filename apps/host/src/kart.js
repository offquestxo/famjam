// PartyKart: top-down racer that runs on the host screen.
// Each phone sends {l, r, g, b, i} (left, right, gas, brake, item) through the server.
(function () {
  const W = 1600, H = 900, ROAD = 110;
  const TRACKS = [
    { name: 'Sunny Speedway', grass: '#3f9b3a', pts: [[800, 150], [1300, 150], [1480, 300], [1480, 600], [1300, 750], [300, 750], [120, 600], [120, 300], [300, 150]] },
    { name: 'Bean Valley', grass: '#4a8f3c', pts: [[480, 165], [700, 140], [900, 350], [1100, 150], [1450, 250], [1450, 650], [1100, 760], [800, 560], [500, 760], [180, 620], [250, 200]] },
    { name: 'Zig Zag Canyon', grass: '#b07d43', pts: [[800, 150], [1400, 150], [1480, 330], [1000, 400], [1450, 560], [1400, 760], [200, 760], [120, 560], [600, 450], [130, 300], [200, 150]] },
  ];
  const MAX = 430, ACCEL = 520, BRAKE = 900, REV = -140, FRICTION = 260, STEER = 3.0;
  const ITEMS = ['boost', 'banana', 'boost', 'banana', 'triple'];
  const ITEM_EMOJI = { boost: '🚀', banana: '🍌', triple: '🚀🚀' };

  // Catmull-Rom through control points, then resample to even spacing.
  function buildPath(ctrl) {
    const n = ctrl.length, raw = [];
    for (let i = 0; i < n; i++) {
      const p0 = ctrl[(i - 1 + n) % n], p1 = ctrl[i], p2 = ctrl[(i + 1) % n], p3 = ctrl[(i + 2) % n];
      for (let t = 0; t < 1; t += 1 / 40) {
        const t2 = t * t, t3 = t2 * t;
        raw.push([0.5 * (2 * p1[0] + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
          0.5 * (2 * p1[1] + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3)]);
      }
    }
    const out = [raw[0]]; let acc = 0;
    for (let i = 1; i <= raw.length; i++) {
      const a = raw[i - 1], b = raw[i % raw.length];
      acc += Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (acc >= 8) { out.push(b); acc = 0; }
    }
    if (Math.hypot(out[0][0] - out[out.length - 1][0], out[0][1] - out[out.length - 1][1]) < 4) out.pop();
    return out.map((p, i) => { const q = out[(i + 1) % out.length]; const a = Math.atan2(q[1] - p[1], q[0] - p[0]); return { x: p[0], y: p[1], a }; });
  }

  function start(canvas, opts, onDone) {
    const track = TRACKS[opts.track % TRACKS.length];
    const path = buildPath(track.pts), N = path.length;
    const ctx = canvas.getContext('2d');
    const at = (i, side = 0) => { const p = path[((i % N) + N) % N]; return { x: p.x - Math.sin(p.a) * side, y: p.y + Math.cos(p.a) * side, a: p.a }; };
    let running = true, t0 = performance.now(), last = t0, finishedAt = null, doneSent = false;
    const COUNT = 3.2; // countdown seconds

    // Grid start behind the line.
    const karts = opts.racers.map((r, i) => {
      const back = 50 + Math.floor(i / 2) * 50, side = i % 2 ? 26 : -26;
      const p = at(N - Math.round(back / 8), side);
      return { ...r, x: p.x, y: p.y, ang: p.a, v: 0, idx: N - Math.round(back / 8), lap: 0, cp: true, item: null, ammo: 0, boost: 0, spin: 0, done: null, inp: {}, seen: 0 };
    });
    const objs = { boxes: [], pads: [], bananas: [] };
    for (const f of [0.28, 0.55, 0.82]) for (const s of [-34, 0, 34]) objs.boxes.push({ ...at(Math.round(N * f), s), off: 0 });
    for (const f of [0.14, 0.68]) objs.pads.push(at(Math.round(N * f), 0));
    const decor = []; // trees/rocks placed away from the road
    let seed = 7 + opts.track; const rand = () => (seed = (seed * 9301 + 49297) % 233280) / 233280;
    for (let k = 0; k < 220 && decor.length < 46; k++) {
      const x = rand() * W, y = rand() * H;
      if (path.every(p => Math.hypot(p.x - x, p.y - y) > ROAD)) decor.push({ x, y, r: 14 + rand() * 16, kind: rand() < 0.75 ? 'tree' : 'rock' });
    }

    function nearest(k) {
      let best = k.idx, bd = Infinity;
      for (let d = -40; d <= 40; d++) {
        const i = ((k.idx + d) % N + N) % N, p = path[i];
        const dd = (p.x - k.x) ** 2 + (p.y - k.y) ** 2;
        if (dd < bd) { bd = dd; best = i; }
      }
      return { i: best, dist: Math.sqrt(bd) };
    }
    const progress = k => k.done ? 1e9 - k.done : k.lap * N + ((k.idx % N) + N) % N;
    const standings = () => karts.slice().sort((a, b) => progress(b) - progress(a));

    function useItem(k) {
      if (!k.item) return;
      if (k.item === 'boost' || k.item === 'triple') { k.boost = 1.3; opts.sfx && opts.sfx('go'); }
      else if (k.item === 'banana') objs.bananas.push({ x: k.x - Math.cos(k.ang) * 30, y: k.y - Math.sin(k.ang) * 30, by: k.id, t: 0 });
      k.ammo--; if (k.ammo <= 0) k.item = null;
    }

    function step(dt, time) {
      const racing = time > COUNT;
      for (const k of karts) {
        let inp = (time - k.seen < 4) ? k.inp : {};
        if (opts.autopilot && !inp.g) { // demo mode: steer toward a point ahead on the road
          const tgt = path[(k.idx + 14) % N];
          let d = Math.atan2(tgt.y - k.y, tgt.x - k.x) - k.ang; d = Math.atan2(Math.sin(d), Math.cos(d));
          inp = { g: 1, l: d < -0.08, r: d > 0.08, i: k.item && Math.random() < 0.01 };
        }
        if (k.spin > 0) { k.spin -= dt; k.ang += 12 * dt; k.v *= 0.9; continue; }
        if (racing && !k.done) {
          if (inp.g) k.v += ACCEL * dt;
          else if (inp.b) k.v -= BRAKE * dt;
          else k.v -= Math.sign(k.v) * Math.min(Math.abs(k.v), FRICTION * dt);
          if (inp.i && !k.lastI) useItem(k);
          k.lastI = inp.i;
        } else k.v *= 0.96;
        const near = nearest(k);
        const offroad = near.dist > ROAD / 2 + 6;
        let top = MAX * (offroad ? 0.42 : 1) * (k.boost > 0 ? 1.55 : 1);
        if (k.boost > 0) { k.boost -= dt; k.v = Math.max(k.v, top * 0.95); }
        k.v = Math.max(REV, Math.min(top, k.v));
        const steer = (inp.r ? 1 : 0) - (inp.l ? 1 : 0);
        k.ang += steer * STEER * dt * Math.min(1, Math.abs(k.v) / 160) * Math.sign(k.v || 1);
        k.x += Math.cos(k.ang) * k.v * dt; k.y += Math.sin(k.ang) * k.v * dt;
        // Hard wall far from the road: push back toward it.
        if (near.dist > ROAD * 1.6) { const p = path[near.i]; k.x += (p.x - k.x) * 0.08; k.y += (p.y - k.y) * 0.08; k.v *= 0.9; }
        k.x = Math.max(10, Math.min(W - 10, k.x)); k.y = Math.max(10, Math.min(H - 10, k.y));
        // Lap counting across the start line, with a halfway checkpoint.
        const prev = k.idx, ni = nearest(k).i; k.idx = ni;
        if (prev > N * 0.8 && ni < N * 0.2) { if (k.cp) { k.lap++; k.cp = false; if (k.lap > opts.laps && !k.done) { k.done = time; opts.sfx && opts.sfx('win'); } else if (k.lap === opts.laps) opts.sfx && opts.sfx('ding'); } }
        else if (prev < N * 0.2 && ni > N * 0.8) { k.lap--; k.cp = true; }
        if (ni > N * 0.4 && ni < N * 0.6) k.cp = true;
        // Pickups
        for (const b of objs.boxes) if (b.off <= 0 && Math.hypot(b.x - k.x, b.y - k.y) < 26) { b.off = 3; if (!k.item) { k.item = ITEMS[Math.floor(Math.random() * ITEMS.length)]; k.ammo = k.item === 'triple' ? 3 : 1; } }
        for (const p of objs.pads) if (Math.hypot(p.x - k.x, p.y - k.y) < 34) k.boost = Math.max(k.boost, 0.7);
        for (let j = objs.bananas.length - 1; j >= 0; j--) { const b = objs.bananas[j]; if ((b.t > 0.5 || b.by !== k.id) && Math.hypot(b.x - k.x, b.y - k.y) < 22) { objs.bananas.splice(j, 1); k.spin = 1.0; opts.sfx && opts.sfx('buzz'); } }
      }
      // Bump karts apart.
      for (let a = 0; a < karts.length; a++) for (let b = a + 1; b < karts.length; b++) {
        const A = karts[a], B = karts[b], dx = B.x - A.x, dy = B.y - A.y, d = Math.hypot(dx, dy);
        if (d > 0 && d < 30) { const push = (30 - d) / 2; A.x -= dx / d * push; A.y -= dy / d * push; B.x += dx / d * push; B.y += dy / d * push; A.v *= 0.97; B.v *= 0.97; }
      }
      for (const b of objs.boxes) b.off -= dt;
      for (const b of objs.bananas) b.t += dt;
      // Finish: everyone done, or 20s after the first finisher.
      const doneCount = karts.filter(k => k.done).length;
      if (doneCount && finishedAt == null) finishedAt = time;
      if (!doneSent && (doneCount === karts.length || (finishedAt != null && time - finishedAt > 20) || time > 360)) {
        doneSent = true; results = standings();
        setTimeout(() => { if (running) onDone(results.map(k => k.id)); }, 4500);
      }
    }
    let results = null;

    function draw(time) {
      const dpr = window.devicePixelRatio || 1;
      const cw = canvas.clientWidth, ch = canvas.clientHeight;
      if (canvas.width !== Math.round(cw * dpr)) { canvas.width = Math.round(cw * dpr); canvas.height = Math.round(ch * dpr); }
      const s = Math.min(cw / W, ch / H) * dpr;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.fillStyle = track.grass; ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.setTransform(s, 0, 0, s, (canvas.width - W * s) / 2, (canvas.height - H * s) / 2);
      // decor
      for (const d of decor) {
        if (d.kind === 'tree') { ctx.fillStyle = 'rgba(0,0,0,.18)'; ctx.beginPath(); ctx.arc(d.x + 4, d.y + 5, d.r, 0, 7); ctx.fill(); ctx.fillStyle = '#2d6a2e'; ctx.beginPath(); ctx.arc(d.x, d.y, d.r, 0, 7); ctx.fill(); ctx.fillStyle = '#3d8b3d'; ctx.beginPath(); ctx.arc(d.x - d.r * .3, d.y - d.r * .3, d.r * .55, 0, 7); ctx.fill(); }
        else { ctx.fillStyle = '#8d8d8d'; ctx.beginPath(); ctx.ellipse(d.x, d.y, d.r * .8, d.r * .55, 0.3, 0, 7); ctx.fill(); }
      }
      const line = (w, c, dash) => { ctx.beginPath(); path.forEach((p, i) => i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)); ctx.closePath(); ctx.lineWidth = w; ctx.strokeStyle = c; ctx.setLineDash(dash || []); ctx.lineJoin = 'round'; ctx.stroke(); ctx.setLineDash([]); };
      line(ROAD + 18, '#ffffff'); line(ROAD + 18, '#e63946', [22, 22]); line(ROAD, '#55565e'); line(3, 'rgba(255,255,255,.35)', [26, 30]);
      // start line (checkered)
      const sp = path[0]; ctx.save(); ctx.translate(sp.x, sp.y); ctx.rotate(sp.a);
      for (let r = 0; r < 2; r++) for (let c = 0; c < 11; c++) { ctx.fillStyle = (r + c) % 2 ? '#111' : '#fff'; ctx.fillRect(-10 + r * 10, -ROAD / 2 + c * ROAD / 11, 10, ROAD / 11); }
      ctx.restore();
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      for (const p of objs.pads) { ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.a); ctx.fillStyle = '#ff8c42'; ctx.fillRect(-26, -26, 52, 52); ctx.fillStyle = '#ffd23f'; for (const o of [-12, 6]) { ctx.beginPath(); ctx.moveTo(o, -16); ctx.lineTo(o + 14, 0); ctx.lineTo(o, 16); ctx.lineTo(o + 6, 0); ctx.fill(); } ctx.restore(); }
      for (const b of objs.boxes) if (b.off <= 0) { ctx.save(); ctx.translate(b.x, b.y); ctx.rotate(time * 1.5); const g = ctx.createLinearGradient(-14, -14, 14, 14); g.addColorStop(0, '#ff4d6d'); g.addColorStop(.5, '#ffd23f'); g.addColorStop(1, '#4d96ff'); ctx.fillStyle = g; ctx.fillRect(-14, -14, 28, 28); ctx.rotate(-time * 1.5); ctx.fillStyle = '#fff'; ctx.font = 'bold 20px sans-serif'; ctx.fillText('?', 0, 1); ctx.restore(); }
      ctx.font = '26px sans-serif';
      for (const b of objs.bananas) ctx.fillText('🍌', b.x, b.y);
      // karts
      for (const k of karts) {
        ctx.save(); ctx.translate(k.x, k.y); ctx.rotate(k.ang);
        ctx.fillStyle = 'rgba(0,0,0,.3)'; ctx.fillRect(-17, -11, 38, 26);
        if (k.boost > 0) { ctx.fillStyle = '#ffb627'; ctx.beginPath(); ctx.moveTo(-18, -7); ctx.lineTo(-34 - Math.random() * 10, 0); ctx.lineTo(-18, 7); ctx.fill(); }
        ctx.fillStyle = '#222'; for (const [x, y] of [[-12, -14], [8, -14], [-12, 10], [8, 10]]) ctx.fillRect(x, y, 10, 5);
        ctx.fillStyle = k.color; roundRect(ctx, -18, -11, 36, 22, 7); ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,.55)'; ctx.fillRect(8, -7, 6, 14);
        ctx.restore();
        ctx.font = '22px sans-serif'; ctx.fillText(k.emoji, k.x, k.y - 1);
        ctx.font = 'bold 15px Fredoka, sans-serif'; ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(0,0,0,.7)'; ctx.strokeText(k.name, k.x, k.y - 28); ctx.fillStyle = '#fff'; ctx.fillText(k.name, k.x, k.y - 28);
        if (k.item) { ctx.font = '16px sans-serif'; ctx.fillText(ITEM_EMOJI[k.item] + (k.ammo > 1 ? '×' + k.ammo : ''), k.x + 30, k.y - 28); }
      }
      // HUD (screen space)
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      // Standings strip along the bottom edge (the tracks leave that band clear).
      const st = standings().slice(0, 8);
      ctx.font = 'bold 17px Fredoka, sans-serif'; ctx.textBaseline = 'middle';
      const chips = st.map((k, i) => `${i + 1}. ${k.emoji} ${k.name}  ${k.done ? '🏁' : `L${Math.max(1, Math.min(k.lap, opts.laps))}/${opts.laps}`}`);
      const widths = chips.map(c => ctx.measureText(c).width + 26);
      let x = Math.max(8, (cw - widths.reduce((a, b) => a + b + 8, 0)) / 2);
      st.forEach((k, i) => {
        ctx.fillStyle = 'rgba(20,11,41,.82)'; roundRect(ctx, x, ch - 46, widths[i], 34, 17); ctx.fill();
        ctx.fillStyle = k.color; roundRect(ctx, x, ch - 46, 8, 34, 4); ctx.fill();
        ctx.fillStyle = i === 0 ? '#ffd23f' : '#fff'; ctx.textAlign = 'left'; ctx.fillText(chips[i], x + 14, ch - 29);
        x += widths[i] + 8;
      });
      ctx.textAlign = 'left'; ctx.fillStyle = 'rgba(20,11,41,.7)'; roundRect(ctx, 12, 12, ctx.measureText(track.name).width + 60, 34, 17); ctx.fill();
      ctx.fillStyle = '#ffd23f'; ctx.fillText('🏁 ' + track.name, 24, 30);
      ctx.textAlign = 'center';
      if (time < COUNT + 0.8) {
        const n = Math.ceil(COUNT - time);
        const txt = n > 0 ? String(n) : 'GO!';
        ctx.font = `bold ${Math.round(ch * 0.22)}px Fredoka, sans-serif`; ctx.lineWidth = 12; ctx.strokeStyle = '#1b1035'; ctx.strokeText(txt, cw / 2, ch / 2); ctx.fillStyle = n > 0 ? '#ffd23f' : '#22c55e'; ctx.fillText(txt, cw / 2, ch / 2);      }
      if (results) {
        ctx.fillStyle = 'rgba(20,11,41,.88)'; roundRect(ctx, cw / 2 - 260, ch / 2 - 60 - results.length * 20, 520, 110 + results.length * 40, 22); ctx.fill();
        ctx.fillStyle = '#ffd23f'; ctx.font = 'bold 40px Fredoka, sans-serif'; ctx.fillText('🏁 Race over!', cw / 2, ch / 2 - 20 - results.length * 20);
        results.forEach((k, i) => { ctx.fillStyle = '#fff'; ctx.font = 'bold 26px Fredoka, sans-serif'; ctx.fillText(`${['🥇', '🥈', '🥉'][i] || i + 1 + '.'} ${k.emoji} ${k.name}${k.done ? '' : ' (DNF)'}`, cw / 2, ch / 2 + 30 - results.length * 20 + i * 40); });
      }
    }
    function roundRect(c, x, y, w, h, r) { c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r); c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath(); }

    let lastCount = 4;
    function frame(now) {
      if (!running) return;
      const dt = Math.min(0.05, (now - last) / 1000); last = now;
      const time = (now - t0) / 1000;
      const n = Math.ceil(COUNT - time); if (n !== lastCount && n >= 0) { opts.sfx && opts.sfx(n === 0 ? 'go' : 'tick'); lastCount = n; }
      step(dt, time); draw(time);
      requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);

    return {
      id: opts.id,
      input(pid, s) { const k = karts.find(x => x.id === pid); if (k && s) { k.inp = { l: !!s.l, r: !!s.r, g: !!s.g, b: !!s.b, i: !!s.i }; k.seen = (performance.now() - t0) / 1000; } },
      stop() { running = false; },
    };
  }
  window.FJKart = { start, TRACKS };
})();
