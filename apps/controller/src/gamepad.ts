// PartyKart phone gamepad (landscape, or drawn sideways when the phone is rotation-locked).
//
//   ┌──────────────────────────── top strip ─────────────────────────────┐
//   │ 2nd/6 · Lap 2/3          [ mini-map ]          Auto-gas · Tilt      │
//   ├───────────────────────┬──────────────┬──────────────────────────────┤
//   │   ◀ LEFT  │  RIGHT ▶  │  item slot   │            GAS               │
//   │  (one zone: slide     │  (tap to use)│ ──────────────────────────── │
//   │   between them)       │              │           brake              │
//   └───────────────────────┴──────────────┴──────────────────────────────┘
//
// Every finger is tracked on its own (touch identifier). A finger keeps the side it
// landed on: a steering thumb slides between left and right, a gas thumb slides
// between gas and brake, and neither can trigger the other side by accident.
// The zone a finger is in comes from cached rectangles, not from DOM hit-testing, so
// overlays (ink, warnings) never get in the way. The zoom guard cancels the browser's
// own touch handling while the gamepad is up (see zoomguard.ts).
//
// Rotation lock: a phone held sideways with rotation lock on keeps the page in
// portrait. Then the pad is drawn turned 90° (class .rot, top of the pad on the right
// edge of the screen) so it reads as landscape, and touches are mapped back into the
// pad's own coordinates. Without the lock the page rotates and .rot goes away.
import { getTrack, outline, bounds, skin, itemArtKey, unlockedBodies, ITEM_KINDS, type ItemKind, type TrackId } from '@famjam/kart';
import { artUrl } from '@famjam/ui/react';
import { guardZoom, unstickZoom } from './zoomguard.ts';
import { inkOn } from '@famjam/engine/constants';

export interface KartView { raceId: string; track: TrackId; laps: number; color: string; emoji?: string; name?: string; mode?: 'race' | 'balloon' | 'coins' }
export interface KartTick {
  place: number; n: number; lap: number; laps: number; item: ItemKind | null; roll: boolean; shield: boolean; ink: boolean; done: boolean;
  ev: string[]; phase: 'countdown' | 'race' | 'done'; go: number; map: [string, number, number, string][];
  /** Phase 8a: uses left (Triple boost), drift spark level (0.5 starting, 1 blue, 2 orange), shove cooling down, Rocket ride on. */
  charges?: number; drift?: number; shoveCd?: boolean; rocket?: boolean;
  /** Phase 8b: Balloon Pop balloons and out; Coin rush coins; seconds left; the game is over (final place). */
  mode?: 'race' | 'balloon' | 'coins'; balloons?: number; out?: boolean; coins?: number; left?: number; final?: boolean;
}

// Unlocks (owner, Phase 8b): kept on this phone only, no accounts. Body 3 after 3 finished races,
// body 4 after a first win, in any mode. Each race counts once (by its id).
const PROGRESS_KEY = 'fj_kart_progress';
export interface KartProgress { races: number; wins: number; ids: string[] }
export function kartProgress(): KartProgress {
  try { const p = JSON.parse(localStorage.getItem(PROGRESS_KEY) || 'null'); if (p && typeof p === 'object') return { races: +p.races || 0, wins: +p.wins || 0, ids: Array.isArray(p.ids) ? p.ids : [] }; } catch { /* private mode */ }
  return { races: 0, wins: 0, ids: [] };
}
/** Count a finished race once; returns the bodies this result just opened. */
export function recordKartResult(raceId: string, place: number): number[] {
  const p = kartProgress();
  if (p.ids.includes(raceId)) return [];
  const before = unlockedBodies(p);
  p.races++; if (place === 1) p.wins++;
  p.ids = [...p.ids, raceId].slice(-20);
  try { localStorage.setItem(PROGRESS_KEY, JSON.stringify(p)); } catch { /* private mode */ }
  return unlockedBodies(p).filter(b => !before.includes(b));
}
/** Two taps on the same steering side within this many ms: a side-shove (owner, Phase 8a). */
export const SHOVE_TAP_MS = 280;
interface Socket { emit(evt: string, data?: unknown): void; on(evt: string, fn: (d: any) => void): unknown; off?(evt: string, fn: (d: any) => void): unknown }

type Zone = 'L' | 'R' | 'G' | 'B' | 'I';
const AUTO_KEY = 'fj_autogas', TILT_KEY = 'fj_tilt';
const ord = (n: number) => n + (n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th');
const vib = (p: number | number[]) => { try { navigator.vibrate?.(p); } catch { /* iOS: no vibration */ } };
const store = { get: (k: string) => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* private mode */ } } };

export function startGamepad(root: HTMLElement, v: KartView, socket: Socket, meId: string) {
  const tr = getTrack(v.track);
  root.innerHTML = `<div class="kp" style="--me:${v.color};--me-ink:${inkOn(v.color)}">
    <div class="kp-top">
      <div class="kp-place"><b>–</b><span>${v.mode === 'balloon' ? '🎈 <i>3</i> · <u>3:00</u>' : v.mode === 'coins' ? '🪙 <i>0</i> · <u>2:00</u>' : `Lap <i>1</i>/${v.laps}`}</span></div>
      <canvas class="kp-map" aria-label="Mini-map"></canvas>
      <div class="kp-opts">
        <button class="kp-opt" data-opt="auto" aria-pressed="false">Auto-gas</button>
        <button class="kp-opt" data-opt="tilt" aria-pressed="false">Tilt</button>
      </div>
    </div>
    <div class="kp-pad">
      <div class="kp-steer" data-zone="steer"><div class="kp-btn" data-k="L">◀<small>LEFT</small></div><div class="kp-btn" data-k="R">▶<small>RIGHT</small></div></div>
      <div class="kp-mid"><div class="kp-item" data-k="I"><div class="kp-slot"></div><small>ITEM</small></div></div>
      <div class="kp-drive" data-zone="drive"><div class="kp-btn kp-gas" data-k="G">GAS</div><div class="kp-btn kp-brake" data-k="B">BRAKE</div></div>
    </div>
    <div class="kp-ink"></div><div class="kp-flash"></div><div class="kp-warn"></div><div class="kp-big"></div>
    <button class="kp-fixzoom" hidden>🔍 Fix zoom<small>then pinch out with two fingers</small></button>
  </div>`;
  const $ = <T extends HTMLElement>(c: string) => root.querySelector(c) as T;
  const pad = $('.kp'), steerEl = $('.kp-steer'), driveEl = $('.kp-drive'), itemEl = $('.kp-item'), slot = $('.kp-slot');
  const placeEl = $('.kp-place b'), lapEl = $('.kp-place i'), leftEl = root.querySelector('.kp-place u') as HTMLElement | null, map = $<HTMLCanvasElement>('.kp-map');
  const inkEl = $('.kp-ink'), flashEl = $('.kp-flash'), warnEl = $('.kp-warn'), bigEl = $('.kp-big'), fixBtn = $<HTMLButtonElement>('.kp-fixzoom');
  const btn = (k: Zone) => root.querySelector(`[data-k="${k}"]`) as HTMLElement;

  // ---------- input state ----------
  const s = { steer: 0, gas: false, brake: false, use: 0, shove: 0, shoveDir: 1 };
  let lastTap: { z: Zone; t: number } | null = null;
  const shoveTap = (z: Zone) => {
    const now = performance.now();
    if (lastTap && lastTap.z === z && now - lastTap.t < SHOVE_TAP_MS) { s.shove++; s.shoveDir = z === 'L' ? -1 : 1; vib(35); lastTap = null; }
    else lastTap = { z, t: now };
  };
  let auto = store.get(AUTO_KEY) === '1', tilt = false, tiltSteer = 0, tiltZero: number | null = null;
  const fingers = new Map<number | string, { side: 'steer' | 'drive' | 'item'; zone: Zone | null }>();
  // Pad coordinates: the screen's own unless the pad is drawn turned (see the top).
  let rot = false;
  const layout = () => {
    rot = innerHeight > innerWidth;
    pad.classList.toggle('rot', rot);
    pad.style.width = rot ? `${innerHeight}px` : ''; pad.style.height = rot ? `${innerWidth}px` : '';
  };
  const loc = (x: number, y: number) => (rot ? { x: y, y: innerWidth - x } : { x, y });
  const lrect = (el: Element) => { const r = el.getBoundingClientRect(); return rot ? new DOMRect(r.top, innerWidth - r.right, r.height, r.width) : r; };
  let rects = { steer: new DOMRect(), drive: new DOMRect(), item: new DOMRect() };
  const measure = () => { rects = { steer: lrect(steerEl), drive: lrect(driveEl), item: lrect(itemEl) }; };
  const relayout = () => { layout(); measure(); };

  const inside = (r: DOMRect, x: number, y: number, pad = 0) => x >= r.left - pad && x <= r.right + pad && y >= r.top - pad && y <= r.bottom + pad;
  function sideAt(x: number, y: number): 'steer' | 'drive' | 'item' | null {
    if (inside(rects.item, x, y, 6)) return 'item';
    if (inside(rects.steer, x, y, 24)) return 'steer';
    if (inside(rects.drive, x, y, 24)) return 'drive';
    // Anywhere else on the bottom area: whichever half of the screen it is in.
    if (y > rects.steer.top - 10) return x < pad.offsetWidth / 2 ? 'steer' : 'drive';
    return null;
  }
  function zoneFor(side: 'steer' | 'drive' | 'item', x: number, y: number): Zone | null {
    if (side === 'item') return 'I';
    if (side === 'steer') return x < rects.steer.left + rects.steer.width / 2 ? 'L' : 'R';
    // Gas on top, brake below (the brake row is the smaller one).
    const bt = lrect(btn('B')).top;
    return y < bt ? 'G' : 'B';
  }

  let lastSent = '', sendTimer = 0;
  function send(force = false) {
    const msg = { steer: Math.round(s.steer * 20) / 20, gas: s.gas, brake: s.brake, use: s.use, shove: s.shove, shoveDir: s.shoveDir };
    const sig = JSON.stringify(msg);
    if (!force && sig === lastSent) return;
    lastSent = sig;
    socket.emit('fast', { t: 'in', s: msg });
  }
  function apply() {
    const zones = new Set([...fingers.values()].map(f => f.zone));
    const l = zones.has('L'), r = zones.has('R');
    s.steer = l && !r ? -1 : r && !l ? 1 : tilt ? tiltSteer : 0;
    s.brake = zones.has('B');
    s.gas = !s.brake && (zones.has('G') || auto);
    for (const k of ['L', 'R', 'G', 'B'] as Zone[]) btn(k).classList.toggle('on', zones.has(k) || (k === 'G' && s.gas));
    send();
  }
  function down(id: number | string, x: number, y: number) {
    const side = sideAt(x, y);
    if (!side) return;
    const zone = zoneFor(side, x, y);
    fingers.set(id, { side, zone });
    if (zone === 'I') { s.use++; itemEl.classList.add('on'); vib(30); }
    else { if (zone === 'L' || zone === 'R') shoveTap(zone); vib(8); }
    apply();
  }
  function move(id: number | string, x: number, y: number) {
    const f = fingers.get(id);
    if (!f || f.side === 'item') return;
    const z = zoneFor(f.side, x, y);
    if (z !== f.zone) { f.zone = z; vib(6); apply(); }
  }
  function up(id: number | string) {
    const f = fingers.get(id);
    if (!f) return;
    fingers.delete(id);
    if (f.side === 'item') itemEl.classList.remove('on');
    apply();
  }

  // Options and Fix zoom are handled here too (the zoom guard cancels clicks).
  function optionAt(x: number, y: number): HTMLElement | null {
    for (const b of root.querySelectorAll<HTMLElement>('.kp-opt, .kp-fixzoom:not([hidden])')) if (inside(lrect(b), x, y, 4)) return b;
    return null;
  }
  function tapOption(b: HTMLElement) {
    if (b.classList.contains('kp-fixzoom')) { unstickZoom(); fixBtn.hidden = true; return; }
    if (b.dataset.opt === 'auto') { auto = !auto; store.set(AUTO_KEY, auto ? '1' : '0'); drawOpts(); apply(); }
    if (b.dataset.opt === 'tilt') void toggleTilt();
  }
  function drawOpts() {
    const a = root.querySelector('[data-opt="auto"]')!, t = root.querySelector('[data-opt="tilt"]')!;
    a.setAttribute('aria-pressed', String(auto)); a.classList.toggle('on', auto);
    t.setAttribute('aria-pressed', String(tilt)); t.classList.toggle('on', tilt);
    if (!window.isSecureContext) { t.classList.add('off'); t.textContent = 'Tilt (https)'; }
  }

  const onTouchStart = (e: TouchEvent) => {
    measure();
    for (const t of Array.from(e.changedTouches)) {
      const p = loc(t.clientX, t.clientY), o = optionAt(p.x, p.y);
      if (o) { fingers.set(t.identifier, { side: 'item', zone: null }); o.dataset.tap = String(t.identifier); continue; }
      down(t.identifier, p.x, p.y);
    }
  };
  const onTouchMove = (e: TouchEvent) => { for (const t of Array.from(e.changedTouches)) { const p = loc(t.clientX, t.clientY); move(t.identifier, p.x, p.y); } };
  const onTouchEnd = (e: TouchEvent) => {
    for (const t of Array.from(e.changedTouches)) {
      const o = root.querySelector<HTMLElement>(`[data-tap="${t.identifier}"]`);
      if (o) { delete o.dataset.tap; fingers.delete(t.identifier); const p = loc(t.clientX, t.clientY); if (inside(lrect(o), p.x, p.y, 12)) tapOption(o); continue; }
      up(t.identifier);
    }
  };
  // Mouse (testing on a laptop). Touch devices use the touch handlers above.
  const onMouseDown = (e: MouseEvent) => { measure(); const p = loc(e.clientX, e.clientY), o = optionAt(p.x, p.y); if (o) { tapOption(o); return; } down('mouse', p.x, p.y); };
  const onMouseMove = (e: MouseEvent) => { if (e.buttons) { const p = loc(e.clientX, e.clientY); move('mouse', p.x, p.y); } };
  const onMouseUp = () => up('mouse');
  const KEYS: Record<string, Zone> = { ArrowLeft: 'L', ArrowRight: 'R', ArrowUp: 'G', ArrowDown: 'B', ' ': 'I', a: 'L', d: 'R', w: 'G', s: 'B' };
  const onKeyDown = (e: KeyboardEvent) => {
    const z = KEYS[e.key]; if (!z || e.repeat) return; e.preventDefault();
    fingers.set('key' + z, { side: z === 'I' ? 'item' : z === 'L' || z === 'R' ? 'steer' : 'drive', zone: z });
    if (z === 'I') s.use++;
    if (z === 'L' || z === 'R') shoveTap(z);
    apply();
  };
  const onKeyUp = (e: KeyboardEvent) => { const z = KEYS[e.key]; if (z) { fingers.delete('key' + z); apply(); } };
  const onBlur = () => { fingers.clear(); apply(); }; // app switched away: release everything

  pad.addEventListener('touchstart', onTouchStart, { passive: false });
  pad.addEventListener('touchmove', onTouchMove, { passive: false });
  pad.addEventListener('touchend', onTouchEnd, { passive: false });
  pad.addEventListener('touchcancel', onTouchEnd, { passive: false });
  const touchy = 'ontouchstart' in window;
  if (!touchy) { pad.addEventListener('mousedown', onMouseDown); addEventListener('mousemove', onMouseMove); addEventListener('mouseup', onMouseUp); }
  addEventListener('keydown', onKeyDown); addEventListener('keyup', onKeyUp); addEventListener('blur', onBlur);
  pad.addEventListener('contextmenu', e => e.preventDefault());
  layout();
  addEventListener('resize', relayout);

  // ---------- tilt steering (needs https; iOS asks permission) ----------
  const orientAngle = () => (screen.orientation?.angle ?? (window as any).orientation ?? 90) as number;
  const onOrient = (e: DeviceOrientationEvent) => {
    if (e.beta == null) return;
    // Held sideways, turning the phone like a wheel changes beta; which way is "right"
    // depends on which side the top of the phone is on.
    const raw = e.beta * (rot || orientAngle() === 90 ? 1 : -1);
    if (tiltZero === null) tiltZero = raw;
    tiltSteer = Math.max(-1, Math.min(1, (raw - tiltZero) / 22));
    if (Math.abs(tiltSteer) < 0.12) tiltSteer = 0;
    apply();
  };
  async function toggleTilt() {
    if (!window.isSecureContext) return;
    if (!tilt) {
      const D = DeviceOrientationEvent as unknown as { requestPermission?: () => Promise<string> };
      try { if (D.requestPermission && (await D.requestPermission()) !== 'granted') return; } catch { return; }
      tilt = true; tiltZero = null; addEventListener('deviceorientation', onOrient);
    } else { tilt = false; tiltSteer = 0; removeEventListener('deviceorientation', onOrient); }
    store.set(TILT_KEY, tilt ? '1' : '0'); drawOpts(); apply();
  }
  drawOpts();

  // ---------- zoom guard ----------
  // While zoomed, only a small window of the page is on screen, so the button follows
  // that window (visual viewport) and scales itself back to its normal size.
  const placeFix = () => {
    const vv = window.visualViewport; if (!vv || fixBtn.hidden) return;
    const c = loc(vv.offsetLeft + vv.width / 2, vv.offsetTop + vv.height / 2);
    fixBtn.style.left = `${c.x}px`; fixBtn.style.top = `${c.y}px`;
    fixBtn.style.transform = `translate(-50%, -50%) scale(${1 / vv.scale})`;
  };
  window.visualViewport?.addEventListener('resize', placeFix); window.visualViewport?.addEventListener('scroll', placeFix);
  const unguard = guardZoom(stuck => { fixBtn.hidden = !stuck; placeFix(); });

  // ---------- state from the TV ----------
  const pop = v.mode === 'balloon';
  const pts = outline(tr, 120), scPts = tr.sc ? outline(tr.sc, 40) : null;
  const bb = pop ? { minX: -58, maxX: 58, minZ: -58, maxZ: 58 } : bounds(tr);
  function drawMap(m: KartTick['map'] | null) {
    const dpr = Math.min(2, devicePixelRatio || 1), w = map.clientWidth, h = map.clientHeight;
    if (!w || !h) return;
    if (map.width !== Math.round(w * dpr)) { map.width = Math.round(w * dpr); map.height = Math.round(h * dpr); }
    const c = map.getContext('2d')!; c.setTransform(dpr, 0, 0, dpr, 0, 0); c.clearRect(0, 0, w, h);
    const sx = bb.maxX - bb.minX, sz = bb.maxZ - bb.minZ, k = Math.min((w - 16) / sx, (h - 12) / sz);
    const ox = (w - sx * k) / 2 - bb.minX * k, oz = (h - sz * k) / 2 - bb.minZ * k;
    c.lineJoin = 'round';
    if (pop) {
      // The arena: a ring.
      c.beginPath(); c.arc(ox, oz, 56 * k, 0, Math.PI * 2); c.strokeStyle = 'rgba(255,255,255,.85)'; c.lineWidth = 2; c.stroke();
    } else {
      const line = (p: [number, number][], closed: boolean, wide: number) => {
        c.beginPath(); p.forEach(([x, z], i) => (i ? c.lineTo(x * k + ox, z * k + oz) : c.moveTo(x * k + ox, z * k + oz))); if (closed) c.closePath();
        c.strokeStyle = 'rgba(255,255,255,.35)'; c.lineWidth = wide; c.stroke(); c.strokeStyle = 'rgba(255,255,255,.85)'; c.lineWidth = 2; c.stroke();
      };
      line(pts, true, 7);
      if (scPts) { c.setLineDash([4, 3]); line(scPts, false, 4); c.setLineDash([]); }
      const sx0 = pts[0][0] * k + ox, sz0 = pts[0][1] * k + oz; c.fillStyle = '#fff'; c.fillRect(sx0 - 1, sz0 - 5, 3, 10);
    }
    if (!m) return;
    for (const [id, x, z, col] of [...m].sort(a => (a[0] === meId ? 1 : -1))) {
      const me = id === meId;
      c.beginPath(); c.arc(x * k + ox, z * k + oz, me ? 6 : 4, 0, Math.PI * 2); c.fillStyle = col; c.fill();
      c.lineWidth = me ? 2.5 : 1; c.strokeStyle = me ? '#fff' : 'rgba(0,0,0,.5)'; c.stroke();
    }
  }
  drawMap(null);

  let warnT = 0, bigT = 0, inkT = 0;
  const warn = (text: string, cls = '') => { warnEl.textContent = text; warnEl.className = 'kp-warn show ' + cls; clearTimeout(warnT); warnT = window.setTimeout(() => (warnEl.className = 'kp-warn'), 1600); };
  const big = (text: string, ms = 1400) => { bigEl.textContent = text; bigEl.className = 'kp-big show'; clearTimeout(bigT); if (ms) bigT = window.setTimeout(() => (bigEl.className = 'kp-big'), ms); };
  const flash = () => { flashEl.classList.remove('show'); void flashEl.offsetWidth; flashEl.classList.add('show'); };
  let lastItem: string | null = '-', lastCount = '', spinT = 0;
  // Item roulette: the slot spins through this track's items until the box lands (owner, Phase 8a).
  const spinItems = ITEM_KINDS.map(k => skin(v.track, k).emoji);
  const spin = (on: boolean) => {
    clearInterval(spinT);
    if (!on) return;
    let i = 0;
    spinT = window.setInterval(() => { slot.innerHTML = `<span class="kp-roll">${spinItems[i++ % spinItems.length]}</span>`; vib(4); }, 80);
  };
  let recorded = false;
  const clock = (sec: number) => `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
  function onTick(t: KartTick) {
    placeEl.textContent = t.place ? `${ord(t.place)}/${t.n}` : '–';
    if (t.mode === 'balloon') { lapEl.textContent = String(t.balloons ?? 0); pad.classList.toggle('out', !!t.out); }
    else if (t.mode === 'coins') lapEl.textContent = String(t.coins ?? 0);
    else lapEl.textContent = String(t.lap);
    if (leftEl && t.left != null) leftEl.textContent = clock(t.left);
    // Unlocks: a race counts at its finish line; Balloon Pop and Coin rush when the game ends.
    const over = t.mode === 'race' || !t.mode ? t.ev.includes('finish') : !!t.final;
    if (over && !recorded && t.place) {
      recorded = true;
      for (const b of recordKartResult(v.raceId, t.place)) window.setTimeout(() => big(`🔓 New kart unlocked!`, 2200), 1500 + b);
    }
    // Item slot: only this phone knows what it holds.
    const key = t.roll ? 'roll' : t.item;
    if (key !== lastItem) {
      lastItem = key;
      spin(t.roll);
      if (t.roll) { /* spinning */ }
      else if (t.item) { const sk = skin(v.track, t.item), url = artUrl(itemArtKey(v.track, t.item)); slot.innerHTML = url ? `<img src="${url}" alt="${sk.name}">` : `<span>${sk.emoji}</span><em>${sk.name}</em>`; }
      else slot.innerHTML = '';
      itemEl.classList.toggle('full', !!t.item);
    }
    itemEl.dataset.charges = t.item && (t.charges || 0) > 1 ? `×${t.charges}` : '';
    btn('B').dataset.drift = t.drift === 2 ? '2' : t.drift === 1 ? '1' : t.drift ? '0' : '';
    pad.classList.toggle('rocket', !!t.rocket);
    steerEl.classList.toggle('cooling', !!t.shoveCd);
    pad.classList.toggle('shield', t.shield);
    // Countdown and finish.
    if (t.final && t.mode && t.mode !== 'race' && lastCount !== 'end') { lastCount = 'end'; big(`🏁 ${ord(t.place)}!`, 0); }
    if (t.phase === 'countdown') {
      const n = String(Math.ceil(-t.go));
      if (n !== lastCount && +n > 0) { lastCount = n; big(n, 0); if (n === '3') warn('Double-tap ◀ or ▶ to shove · Hold BRAKE while steering to drift', 'hint'); }
    }
    else if (lastCount !== 'go' && t.phase === 'race') { lastCount = 'go'; big('GO!', 900); vib(60); }
    for (const e of t.ev) {
      if (e === 'hit') { flash(); vib([90, 40, 90]); warn('Ouch!', 'hit'); }
      else if (e === 'incoming') { warn('⚠️ Incoming!', 'incoming'); vib([30, 30, 30, 30, 30]); }
      else if (e === 'ink') { pad.classList.add('inked'); clearTimeout(inkT); inkT = window.setTimeout(() => pad.classList.remove('inked'), 4000); vib(50); }
      else if (e === 'blocked') warn('🛡️ Blocked!', 'good');
      else if (e === 'item') vib(25);
      else if (e === 'bump') vib(25);
      else if (e === 'shove') vib([20, 20, 40]);
      else if (e === 'honked') { warn('📯 Honked!'); vib([40, 30, 40]); }
      else if (e === 'bubbled') { warn('🫧 Bubbled!'); vib(40); }
      else if (e === 'popped') { warn('🛡️ Popped it!', 'good'); vib(20); }
      else if (e === 'mini1' || e === 'mini2') { warn(e === 'mini2' ? '🔥 Super drift boost!' : '💨 Drift boost!', 'good'); vib(e === 'mini2' ? [30, 20, 60] : 30); }
      else if (e === 'rocket') { big('☄️ Rocket ride!'); vib([40, 20, 40, 20, 80]); }
      else if (e === 'unstick') warn('Back on the road!', 'good');
      else if (e === 'final') big('Final lap!');
      else if (e === 'finish') { big(`🏁 ${ord(t.place)}!`, 0); vib([60, 40, 120]); }
      else if (e === 'pop') { flash(); vib([90, 40, 90]); warn(`🎈 Pop! ${t.balloons} left`, 'hit'); }
      else if (e === 'out') { big('👻 Out! Watch the TV', 0); vib([120, 60, 120]); }
      else if (e === 'coin') vib(12);
      else if (e === 'dropCoins') { flash(); vib([90, 40, 90]); warn('🪙 Dropped coins!', 'hit'); }
      else if (e === 'shortcut') { warn('✨ Shortcut!', 'good'); vib(20); }
    }
    drawMap(t.map);
  }
  const onKart = (d: KartTick) => { if (d && typeof d === 'object') onTick(d); };
  socket.on('kart', onKart);

  // Heartbeat so the TV keeps our input even if a message is lost.
  const hb = window.setInterval(() => send(true), 300);
  requestAnimationFrame(() => { measure(); drawMap(null); });
  send(true);

  return {
    raceId: v.raceId,
    stop() {
      clearInterval(hb); clearInterval(spinT); clearTimeout(warnT); clearTimeout(bigT); clearTimeout(inkT);
      unguard();
      socket.off?.('kart', onKart);
      if (!touchy) { removeEventListener('mousemove', onMouseMove); removeEventListener('mouseup', onMouseUp); }
      removeEventListener('keydown', onKeyDown); removeEventListener('keyup', onKeyUp); removeEventListener('blur', onBlur);
      removeEventListener('resize', relayout); removeEventListener('deviceorientation', onOrient);
      window.visualViewport?.removeEventListener('resize', placeFix); window.visualViewport?.removeEventListener('scroll', placeFix);
      root.innerHTML = '';
    },
  };
}
