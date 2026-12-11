// PartyKart Balloon Pop on the TV (owner approved, Phase 8b): runs the arena sim (@famjam/kart arena.ts) at
// 60 Hz and draws it with one camera that always fits the whole arena. Three balloons float over each
// kart; a kart that is out fades to a ghost and watches. Phones get the same ~10 Hz private relay as a race.
// Art: kart.arena.{theme} (glb) replaces the placeholder walls and pillars; kart.body.<n> the kart bodies.
import * as T from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import {
  ARENA_BOXES, ARENA_R, POP_T, DT, PILLARS, arenaStandings, arenaStep, createArena, getTrack, setArenaInput,
  type ArenaEvent, type ArenaKart, type ArenaState, type Input, type TrackId,
} from '@famjam/kart';
import { artUrl } from '@famjam/ui/react';
import { THEMES, placeholderBody, scenery } from './kartlook.ts';
import type { KartCallbacks, KartRacer } from './kart3d.ts';

export interface BalloonPopOpts { id: string; racers: KartRacer[]; theme: TrackId; seed: number; sfx?: (k: string) => void; autopilot?: boolean }
const esc = (s: string) => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));
const ARENA_NAME: Record<TrackId, string> = { meadow: 'Meadow Arena', beach: 'Cove Arena', snow: 'Frosty Arena', candy: 'Candy Arena', desert: 'Dune Arena', space: 'Star Arena' };

export function startBalloonPop(el: HTMLElement, o: BalloonPopOpts, cb: KartCallbacks) {
  const sfx = o.sfx || (() => {});
  const st: ArenaState = createArena({ theme: o.theme, racers: o.racers, seed: o.seed, autopilot: o.autopilot });
  const th = THEMES[o.theme];
  const human = new Set(o.racers.map(r => r.id));
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  void getTrack;

  el.innerHTML = `<div class="k3 k3-pop"><div class="k3-stage"></div><div class="k3-tags"></div>
    <div class="k3-chip k3-stand"></div>
    <div class="k3-chip k3-title"><b>${esc(ARENA_NAME[o.theme])}</b><span>🎈 Balloon Pop</span></div>
    <div class="k3-chip k3-lap">⏱️ <b class="g">3:00</b></div>
    <div class="k3-count"></div><div class="k3-banner"></div><div class="k3-results"></div></div>`;
  const $ = (c: string) => el.querySelector(c) as HTMLElement;
  const stage = $('.k3-stage'), tagsEl = $('.k3-tags'), standEl = $('.k3-stand'), timeEl = $('.k3-lap b'), countEl = $('.k3-count'), bannerEl = $('.k3-banner'), resultsEl = $('.k3-results');

  const renderer = new T.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(1.5, devicePixelRatio || 1));
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = T.PCFSoftShadowMap;
  renderer.outputColorSpace = T.SRGBColorSpace;
  stage.appendChild(renderer.domElement);
  const scene = new T.Scene();
  scene.background = new T.Color(th.sky); scene.fog = new T.Fog(th.fog, 220, 520);
  scene.add(new T.HemisphereLight(0xffffff, th.ground, 0.62 * Math.PI));
  const sun = new T.DirectionalLight(th.sun, 0.95 * Math.PI);
  sun.position.set(-60, 120, 50); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -80, right: 80, top: 80, bottom: -80, near: 10, far: 300 });
  sun.shadow.normalBias = 0.6; scene.add(sun);
  const camera = new T.PerspectiveCamera(45, 1, 1, 1200);

  // ---------- Arena ----------
  const world = new T.Group(); scene.add(world);
  const ground = new T.Mesh(new T.CircleGeometry(400, 64), new T.MeshStandardMaterial({ color: th.ground2, roughness: 1 }));
  ground.rotation.x = -Math.PI / 2; ground.position.y = -0.05; ground.receiveShadow = true; world.add(ground);
  const floor = new T.Mesh(new T.CircleGeometry(ARENA_R, 64), new T.MeshStandardMaterial({ color: th.road, roughness: 0.85 }));
  floor.rotation.x = -Math.PI / 2; floor.position.y = 0.05; floor.receiveShadow = true; world.add(floor);
  for (const [r0, r1, c] of [[ARENA_R * 0.32, ARENA_R * 0.34, 0xffffff], [ARENA_R - 1.6, ARENA_R, th.curbA]] as [number, number, number][]) {
    const ring = new T.Mesh(new T.RingGeometry(r0, r1, 64), new T.MeshStandardMaterial({ color: c, roughness: 0.6 }));
    ring.rotation.x = -Math.PI / 2; ring.position.y = 0.08; world.add(ring);
  }
  const placeholder = new T.Group(); world.add(placeholder);
  {
    // Wall: striped blocks in the curb colours.
    const segs = 48;
    for (let i = 0; i < segs; i++) {
      const a = (i / segs) * Math.PI * 2, b = new T.Mesh(new T.BoxGeometry(2 * Math.PI * ARENA_R / segs + 0.1, 1.6, 1.2), new T.MeshStandardMaterial({ color: i % 2 ? th.curbA : th.curbB, roughness: 0.5 }));
      b.position.set(Math.cos(a) * (ARENA_R + 0.6), 0.8, Math.sin(a) * (ARENA_R + 0.6)); b.rotation.y = -a + Math.PI / 2; b.castShadow = true; placeholder.add(b);
    }
    for (const [x, z, r] of PILLARS) {
      const p = new T.Mesh(new T.CylinderGeometry(r, r * 1.08, 4, 32), new T.MeshStandardMaterial({ color: th.bumper, roughness: 0.4 }));
      p.position.set(x, 2, z); p.castShadow = p.receiveShadow = true; placeholder.add(p);
      const cap = new T.Mesh(new T.CylinderGeometry(r * 1.1, r * 1.1, 0.5, 32), new T.MeshStandardMaterial({ color: th.curbB, roughness: 0.4 }));
      cap.position.set(x, 4.2, z); placeholder.add(cap);
    }
  }
  const scen = new T.Group(); world.add(scen);
  scenery(scen, o.theme, 0, 0, (x, z) => Math.hypot(x, z) > ARENA_R + 8 && Math.hypot(x, z) < 160, [320, 320], 90);
  if (th.stars) {
    const sv: number[] = []; let q = 7; const r = () => (q = (q * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < 700; i++) { const a = r() * Math.PI * 2, e = 0.05 + r() * 1.4, R = 600; sv.push(Math.cos(a) * Math.cos(e) * R, Math.sin(e) * R, Math.sin(a) * Math.cos(e) * R); }
    const sg = new T.BufferGeometry(); sg.setAttribute('position', new T.Float32BufferAttribute(sv, 3));
    world.add(new T.Points(sg, new T.PointsMaterial({ color: 0xffffff, size: 2.2, sizeAttenuation: false, fog: false })));
  }
  const loader = new GLTFLoader();
  const arenaArt = artUrl(`kart.arena.${o.theme}`);
  if (arenaArt) loader.load(arenaArt, gl => { if (stopped) return; placeholder.clear(); scen.clear(); gl.scene.traverse(x => { if ((x as T.Mesh).isMesh) x.castShadow = x.receiveShadow = true; }); world.add(gl.scene); });

  const boxes = ARENA_BOXES.map(([x, z], i) => {
    const g = new T.Group();
    g.add(new T.Mesh(new T.BoxGeometry(2.2, 2.2, 2.2), new T.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.1, transparent: true, opacity: 0.55, clearcoat: 1 })));
    g.add(new T.Mesh(new T.IcosahedronGeometry(0.75, 1), new T.MeshStandardMaterial({ color: 0xffd23f, emissive: 0xff8c42, emissiveIntensity: 0.6 })));
    g.position.set(x, 1.8, z); g.userData.i = i; scene.add(g); return g;
  });

  // ---------- Karts and balloons ----------
  interface View { k: ArenaKart; mesh: T.Group; body: T.Group; balloons: T.Mesh[]; bubble: T.Mesh; flame: T.Mesh; tag: HTMLElement }
  const balloonG = new T.SphereGeometry(0.75, 16, 12);
  function makeKart(k: ArenaKart): View {
    const g = new T.Group(), body = new T.Group(); g.add(body);
    body.add(placeholderBody(k.color, k.body));
    const dark = new T.MeshStandardMaterial({ color: 0x1d1d24, roughness: 0.6 });
    for (const [x, z, r] of [[-1.25, 1.35, 0.5], [1.25, 1.35, 0.5], [-1.3, -1.35, 0.62], [1.3, -1.35, 0.62]]) {
      const w = new T.Mesh(new T.CylinderGeometry(r, r, 0.55, 20), dark); w.rotation.z = Math.PI / 2; w.position.set(x, r, z); g.add(w);
    }
    const bm = new T.MeshPhysicalMaterial({ color: k.color, roughness: 0.2, clearcoat: 1 });
    const balloons = [-1, 0, 1].map(i => { const b = new T.Mesh(balloonG, bm); b.scale.y = 1.2; b.position.set(i * 0.9, 4.6 + (i === 0 ? 0.5 : 0), -0.6); g.add(b); return b; });
    const bubble = new T.Mesh(new T.SphereGeometry(2.9, 24, 16), new T.MeshPhysicalMaterial({ color: 0x8fd8ff, transparent: true, opacity: 0.28, roughness: 0.1, clearcoat: 1, depthWrite: false }));
    bubble.position.y = 1.4; bubble.visible = false; g.add(bubble);
    const flame = new T.Mesh(new T.ConeGeometry(0.45, 2.2, 14), new T.MeshBasicMaterial({ color: 0xffa62b, transparent: true, opacity: 0.85 }));
    flame.rotation.x = -Math.PI / 2; flame.position.set(0, 0.95, -3.0); flame.visible = false; g.add(flame);
    g.traverse(x => { if ((x as T.Mesh).isMesh && x !== bubble) x.castShadow = true; });
    scene.add(g);
    const tag = document.createElement('div'); tag.className = 'k3-tag'; tag.style.borderColor = k.color; tag.textContent = k.name; tagsEl.appendChild(tag);
    return { k, mesh: g, body, balloons, bubble, flame, tag };
  }
  const views = st.karts.map(makeKart);
  for (const body of new Set(views.map(v => v.k.body))) {
    const url = artUrl(`kart.body.${body}`) || artUrl('kart.body.default');
    if (url) loader.load(url, gl => {
      if (stopped) return;
      for (const v of views) if (v.k.body === body) {
        const c = gl.scene.clone(true);
        c.traverse(x => { const m = x as T.Mesh; if (!m.isMesh) return; m.castShadow = true; if (/paint/i.test(m.name)) { m.material = (m.material as T.MeshStandardMaterial).clone(); (m.material as T.MeshStandardMaterial).color.set(v.k.color); } });
        v.body.clear(); v.body.add(c);
      }
    });
  }
  const trapMeshes = new Map<number, T.Object3D>(), bonkMeshes = new Map<number, T.Object3D>();
  const trapMat = new T.MeshStandardMaterial({ color: th.trap, roughness: 0.6 }), bonkMat = new T.MeshStandardMaterial({ color: th.bonk, roughness: 0.5, emissive: 0x220000 });
  const capMat = new T.MeshStandardMaterial({ color: th.bumper, roughness: 0.35 }), stemMat = new T.MeshStandardMaterial({ color: 0xfff4e0, roughness: 0.6 });
  function pool<E extends { id: number; x: number; z: number }>(list: E[], m: Map<number, T.Object3D>, make: (e: E) => T.Object3D, spin: number) {
    const live = new Set(list.map(e => e.id));
    for (const [id, o3] of m) if (!live.has(id)) { scene.remove(o3); m.delete(id); }
    for (const e of list) { let o3 = m.get(e.id); if (!o3) { o3 = make(e); scene.add(o3); m.set(e.id, o3); } o3.position.set(e.x, 0, e.z); o3.rotation.y += spin; }
  }
  const trapMesh = (t: { kind: string }) => {
    const g = new T.Group();
    if (t.kind === 'bumper') { const s = new T.Mesh(new T.CylinderGeometry(1, 1.3, 1.4, 20), stemMat); s.position.y = 0.7; const c = new T.Mesh(new T.SphereGeometry(2.1, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), capMat); c.position.y = 1.3; g.add(s, c); }
    else { const c = new T.Mesh(new T.SphereGeometry(0.75, 16, 12), trapMat); c.position.y = 0.7; g.add(c); }
    g.traverse(x => { x.castShadow = true; }); return g;
  };
  const bonkMesh = () => { const g = new T.Group(); const m = new T.Mesh(new T.SphereGeometry(0.8, 16, 12), bonkMat); m.position.y = 1; g.add(m); g.traverse(x => { x.castShadow = true; }); return g; };

  // ---------- Effects ----------
  const fxs: { m: T.Mesh; t: number; life: number; grow: number }[] = [];
  function ring(x: number, z: number, color: number, grow = 6, life = 0.45, y = 1.2) {
    const m = new T.Mesh(new T.RingGeometry(0.8, 1.2, 32), new T.MeshBasicMaterial({ color, transparent: true, opacity: 0.9, side: T.DoubleSide, depthWrite: false }));
    m.rotation.x = -Math.PI / 2; m.position.set(x, y, z); scene.add(m); fxs.push({ m, t: 0, life, grow });
  }

  // ---------- Camera: fits the whole arena ----------
  let vw = 1, vh = 1;
  function resize() {
    vw = stage.clientWidth || innerWidth; vh = stage.clientHeight || innerHeight; renderer.setSize(vw, vh, false);
    camera.aspect = vw / vh;
    // Far enough back that the arena (plus the wall) fits both ways, looking down at about 55°.
    const fitH = (ARENA_R + 6) / Math.tan((camera.fov * Math.PI) / 360), fitW = fitH / Math.min(1, camera.aspect);
    const d = Math.max(fitH * 1.05, fitW * 1.02);
    camera.position.set(0, d * 0.82, d * 0.6); camera.lookAt(0, 0, 4); camera.updateProjectionMatrix();
  }
  const ro = new ResizeObserver(resize); ro.observe(stage); resize();

  // ---------- HUD ----------
  let bannerT = 0;
  function banner(text: string, secs = 2) { bannerEl.textContent = text; bannerEl.classList.add('show'); bannerT = secs; }
  const nameOf = (id: string) => st.karts.find(k => k.id === id)?.name || '';
  const balloonsHtml = (k: ArenaKart) => k.out !== null ? '👻 out' : '🎈'.repeat(k.balloons);
  function drawStandings() {
    standEl.innerHTML = arenaStandings(st).map((k, i) => `<div class="row${i === 0 ? ' lead' : ''}${k.out !== null ? ' out' : ''}"><span>${i + 1}</span><i style="background:${k.color}"></i>${esc(k.name)}${k.cpu ? '<small>CPU</small>' : ''}<em>${balloonsHtml(k)}</em></div>`).join('');
    const left = Math.max(0, Math.ceil(POP_T - Math.max(0, st.t)));
    timeEl.textContent = `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`;
  }
  const v3 = new T.Vector3();
  function placeTags() {
    for (const v of views) {
      v3.copy(v.mesh.position).setY(6.4).project(camera);
      v.tag.style.transform = `translate(${((v3.x + 1) / 2) * vw}px, ${((1 - v3.y) / 2) * vh}px) translate(-50%, -100%)`;
      v.tag.classList.toggle('out', v.k.out !== null);
    }
  }

  // ---------- Phone relay ----------
  const pending = new Map<string, string[]>();
  const note = (id: string, e: string) => { if (!human.has(id)) return; const l = pending.get(id) || []; l.push(e); pending.set(id, l); };
  function relay() {
    const me: Record<string, unknown> = {}, n = st.karts.length;
    const left = Math.max(0, Math.ceil(POP_T - Math.max(0, st.t)));
    for (const k of st.karts) {
      if (!human.has(k.id)) continue;
      me[k.id] = { mode: 'balloon', place: k.place, n, item: k.item, roll: k.roll > 0, shield: k.shield > 0, ink: false, balloons: k.balloons, out: k.out !== null,
        done: st.phase === 'done' || k.out !== null, final: st.phase === 'done', ev: pending.get(k.id) || [], charges: k.item ? 1 : 0, drift: 0, shoveCd: k.shoveCd > 0, rocket: false, left };
    }
    pending.clear();
    const map = st.karts.filter(k => k.out === null).map(k => [k.id, Math.round(k.x), Math.round(k.z), k.color]);
    cb.tick({ t: 'tick', phase: st.phase === 'play' ? 'race' : st.phase, go: st.t, me, map, arena: ARENA_R });
  }
  const say = (id: string) => (window as any).FJ?.announce?.(id);
  const posOf = (id: string) => st.karts.find(k => k.id === id);

  function onEvent(e: ArenaEvent) {
    switch (e.t) {
      case 'go': sfx('go'); countEl.textContent = 'GO!'; countEl.className = 'k3-count show go'; break;
      case 'firstPop': say('announcer_kart_005'); break;
      case 'pop': {
        note(e.id, 'pop'); const k = posOf(e.id); if (k) ring(k.x, k.z, 0xff4d6d, 5, 0.4, 4.6); sfx('pop');
        if (e.left > 0 && human.has(e.id)) banner(`🎈 ${nameOf(e.id)}: ${e.left} left`, 1.4);
        break;
      }
      case 'out': note(e.id, 'out'); banner(`👻 ${nameOf(e.id)} is out!`, 1.8); sfx('buzz'); break;
      case 'lastStanding': banner(`🏆 ${nameOf(e.id)}: last kart standing!`, 3); say('announcer_kart_006'); sfx('win'); break;
      case 'timeLeft': banner('30 seconds left!', 2); break;
      case 'incoming': note(e.id, 'incoming'); break;
      case 'blocked': note(e.id, 'blocked'); break;
      case 'item': note(e.id, 'item'); break;
      case 'honked': note(e.id, 'honked'); break;
      case 'shove': note(e.id, 'shove'); sfx('whoosh'); break;
      case 'bump': { note(e.id, 'bump'); if (e.with && e.with !== 'bumper') note(e.with, 'bump'); const k = posOf(e.id); if (k && e.with) { ring(k.x, k.z, e.with === 'bumper' ? 0xff4d6d : 0xffffff, 3, 0.3); sfx(e.with === 'bumper' ? 'boing' : 'thud'); } break; }
      case 'use': { const k = posOf(e.id); if (e.item === 'honk' && k) { ring(k.x, k.z, 0xffd23f, 9, 0.6, 0.6); sfx('honk'); } break; }
      case 'end': finish(); break;
    }
  }

  let finished = false, doneTimer = 0;
  function finish() {
    if (finished) return; finished = true;
    say('announcer_kart_004');
    const order = arenaStandings(st);
    resultsEl.innerHTML = `<div class="k3-card"><h2>🎈 Balloon Pop</h2>${order.map((k, i) => `<div class="row${i === 0 ? ' lead' : ''}"><span>${['🥇', '🥈', '🥉'][i] || i + 1}</span><i style="background:${k.color}"></i>${esc(k.name)}${k.cpu ? '<small>CPU</small>' : ''}<em>${balloonsHtml(k)} · ${k.pops} popped</em></div>`).join('')}</div>`;
    resultsEl.classList.add('show');
    relay();
    const stats: Record<string, { hits: number; pops: number }> = {}, names: Record<string, string> = {};
    for (const k of st.karts) { names[k.id] = k.name; if (human.has(k.id)) stats[k.id] = { hits: k.pops, pops: k.pops }; }
    doneTimer = window.setTimeout(() => { if (!stopped) cb.done({ order: order.map(k => k.id), names, stats }); }, 5000);
  }

  // ---------- Loop ----------
  let stopped = false, raf = 0, last = performance.now(), acc = 0, clock = 0, standAt = 0, relayAt = 0, countSaid = false;
  function frame(now: number) {
    if (stopped) return;
    raf = requestAnimationFrame(frame);
    const dt = Math.min(0.1, (now - last) / 1000); last = now; clock += dt; acc += dt;
    let steps = 0;
    while (acc >= DT && steps < 8) { arenaStep(st); acc -= DT; steps++; for (const e of st.events) onEvent(e); st.events.length = 0; }
    if (steps === 8) acc = 0;
    if (st.phase === 'countdown') {
      const n = Math.ceil(-st.t);
      if (!countSaid) { countSaid = true; say('announcer_kart_001'); }
      if (countEl.dataset.n !== String(n)) { countEl.dataset.n = String(n); countEl.textContent = String(n); countEl.className = 'k3-count show'; sfx('tick'); }
    } else if (st.t > 1 && countEl.classList.contains('show')) countEl.className = 'k3-count';
    for (const v of views) {
      const k = v.k, out = k.out !== null;
      v.mesh.position.set(k.x, out ? 0 : Math.sin(clock * 9 + k.x) * 0.04, k.z);
      v.mesh.rotation.set(0, Math.PI / 2 - k.yaw, 0);
      v.balloons.forEach((b, i) => { b.visible = i < k.balloons; b.position.y = 4.6 + (i === 1 ? 0.5 : 0) + (reduce ? 0 : Math.sin(clock * 2 + i) * 0.15); });
      v.bubble.visible = k.shield > 0;
      v.flame.visible = k.boost > 0;
      v.mesh.traverse(x => { const m = x as T.Mesh; if (m.isMesh && m.material && !Array.isArray(m.material)) { (m.material as T.Material).transparent = out || m === v.bubble; if (m !== v.bubble) (m.material as T.Material).opacity = out ? 0.3 : 1; } });
    }
    boxes.forEach((b, i) => { b.scale.setScalar(st.boxes[i] > 0 ? 0.001 : Math.min(1, b.scale.x + dt * 3)); b.rotation.y += dt * 1.2; b.position.y = 1.8 + Math.sin(clock * 2 + i) * 0.25; });
    pool(st.traps, trapMeshes, trapMesh, 0);
    pool(st.bonks, bonkMeshes, bonkMesh, dt * 8);
    for (let i = fxs.length - 1; i >= 0; i--) { const f = fxs[i]; f.t += dt; const a = f.t / f.life; f.m.scale.setScalar(1 + a * f.grow); (f.m.material as T.MeshBasicMaterial).opacity = 0.9 * (1 - a); if (a >= 1) { scene.remove(f.m); fxs.splice(i, 1); } }
    renderer.render(scene, camera);
    placeTags();
    if (bannerT > 0) { bannerT -= dt; if (bannerT <= 0) bannerEl.classList.remove('show'); }
    if (now - standAt > 250) { standAt = now; drawStandings(); }
    if (now - relayAt > 100 && !finished) { relayAt = now; relay(); }
  }
  raf = requestAnimationFrame(frame);

  return {
    id: o.id,
    input(pid: string, s: Partial<Input>) { if (s && typeof s === 'object') setArenaInput(st, pid, s); },
    setCam() { /* one camera in Balloon Pop */ },
    state: st,
    stop() {
      stopped = true; cancelAnimationFrame(raf); clearTimeout(doneTimer); ro.disconnect();
      scene.traverse(x => { const m = x as T.Mesh; if (m.geometry) m.geometry.dispose(); });
      renderer.dispose(); renderer.forceContextLoss(); el.innerHTML = '';
    },
  };
}
