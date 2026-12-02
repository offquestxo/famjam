// PartyKart on the TV: runs the race sim (@famjam/kart) at a fixed 60 Hz and draws it
// with Three.js in the look of docs/mockups/partykart-3d.html. Phones send inputs
// through the room; ~10 times a second this sends each phone its private state
// (place, lap, held item, hits, ink) plus every kart's position for the mini-map.
//
// Art: kart.body.default (glb) replaces the placeholder kart body (meshes whose name
// contains "paint" take the racer's colour); kart.track.{id} (glb) is added as the
// track's scenery in place of the placeholder trees. The road itself is always drawn
// from the sim's centre line, so what you see matches where karts can drive.
import * as T from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import {
  AIR_T, BOX_LANES, DT, PAD_HALF, ROAD_W, VMAX, WALL, DRIFT_L1, DRIFT_L2, bounds, createRace, getTrack, kartPose, pose, setInput, skin, standings, step,
  type Input, type Kart, type RaceEvent, type RaceState, type TrackId, type Trap,
} from '@famjam/kart';
import { artUrl } from '@famjam/ui/react';

export interface KartRacer { id: string; name: string; color: string; avatar?: number }
export interface KartOpts {
  id: string; racers: KartRacer[]; laps: number; track: TrackId; seed: number;
  sfx?: (k: string) => void; autopilot?: boolean;
}
export interface KartResult { order: string[]; names: Record<string, string>; stats: Record<string, { hits: number; climb: number; time: number | null }> }
export interface KartCallbacks {
  /** Private phone state + mini-map, about 10 times a second. */
  tick(msg: unknown): void;
  /** The race is over (after the results card). */
  done(r: KartResult): void;
}

interface Theme { sky: number; fog: number; ground: number; ground2: number; road: number; curbA: number; curbB: number; sun: number }
const THEMES: Record<TrackId, Theme> = {
  meadow: { sky: 0x9fd4ff, fog: 0xc8e6ff, ground: 0x5c9a43, ground2: 0x4e8a39, road: 0x4b4d57, curbA: 0xe63946, curbB: 0xffffff, sun: 0xfff1d6 },
  beach: { sky: 0x7fd0ff, fog: 0xbfe8ff, ground: 0xead39b, ground2: 0xdcc184, road: 0x6b6258, curbA: 0xff8c42, curbB: 0xffffff, sun: 0xfff0cc },
};

const CAM_KEY = 'fj_kart_cam';
/** Split cam (owner, Phase 8a): a chase camera per group of karts, so last place is always on screen.
 *  Overview: a straight-down map that always fits the whole track. */
type CamMode = 'split' | 'map';
/** A kart this far (m) behind the one ahead starts a new group; groups rejoin under MERGE_GAP. */
export const SPLIT_GAP = 60, MERGE_GAP = 40, MAX_PANES = 3;

const esc = (s: string) => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));

export function startKart(el: HTMLElement, o: KartOpts, cb: KartCallbacks) {
  const sfx = o.sfx || (() => {});
  const st: RaceState = createRace({ track: o.track, laps: o.laps, racers: o.racers, seed: o.seed, autopilot: o.autopilot });
  const tr = getTrack(o.track);
  const th = THEMES[o.track];
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const human = new Set(o.racers.map(r => r.id));

  // ---------- DOM ----------
  el.innerHTML = `<div class="k3"><div class="k3-stage"></div><div class="k3-tags"></div><div class="k3-arrows"></div>
    <div class="k3-chip k3-stand"></div>
    <div class="k3-chip k3-title"><b>${esc(tr.name)}</b><span>${o.laps} laps</span></div>
    <div class="k3-chip k3-lap">Lap <b class="g">1</b> / ${o.laps}</div>
    <div class="k3-chip k3-cam" role="group" aria-label="Camera"><span>Camera (C)</span><button data-cam="split">Split cam</button><button data-cam="map">Overview</button></div>
    <div class="k3-panes"></div>
    <div class="k3-count"></div><div class="k3-banner"></div><div class="k3-results"></div></div>`;
  const $ = (c: string) => el.querySelector(c) as HTMLElement;
  const stage = $('.k3-stage'), tagsEl = $('.k3-tags'), arrowsEl = $('.k3-arrows'), standEl = $('.k3-stand'), lapEl = $('.k3-lap b'),
    countEl = $('.k3-count'), bannerEl = $('.k3-banner'), resultsEl = $('.k3-results'), camEl = $('.k3-cam');

  let cam: CamMode = 'split';
  try { const c = localStorage.getItem(CAM_KEY); if (c === 'map' || c === 'whole') cam = 'map'; } catch { /* private mode */ }
  const setCam = (m: CamMode) => {
    cam = m;
    camEl.querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.cam === m));
    try { localStorage.setItem(CAM_KEY, m); } catch { /* private mode */ }
  };
  setCam(cam);
  camEl.addEventListener('click', e => { const b = (e.target as HTMLElement).closest('button'); if (b) setCam(b.dataset.cam as CamMode); });
  const onKey = (e: KeyboardEvent) => { if (e.key === 'c' || e.key === 'C') setCam(cam === 'split' ? 'map' : 'split'); };
  addEventListener('keydown', onKey);

  // ---------- Three.js scene ----------
  const renderer = new T.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(1.5, devicePixelRatio || 1));
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = T.PCFSoftShadowMap;
  renderer.toneMapping = T.NoToneMapping;
  renderer.outputColorSpace = T.SRGBColorSpace;
  stage.appendChild(renderer.domElement);
  const scene = new T.Scene();
  // One chase camera per pane (split cam) and a top-down camera for the overview.
  const cams = Array.from({ length: MAX_PANES }, () => new T.PerspectiveCamera(55, 1, 0.5, 1200));
  const camera = cams[0];
  const mapCam = new T.OrthographicCamera(-1, 1, 1, -1, 1, 1000);
  const hemi = new T.HemisphereLight(0xffffff, th.ground, 0.62 * Math.PI); scene.add(hemi);
  const sun = new T.DirectionalLight(th.sun, 0.95 * Math.PI);
  sun.position.set(-80, 140, 60); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -170, right: 170, top: 150, bottom: -150, near: 10, far: 420 });
  sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.6;
  scene.add(sun);
  scene.background = new T.Color(th.sky);
  scene.fog = new T.Fog(th.fog, 200, 560);

  const N = tr.N;
  const P = Array.from({ length: N }, (_, i) => new T.Vector3(tr.x[i], 0, tr.z[i]));
  const NR = Array.from({ length: N }, (_, i) => new T.Vector3(-tr.tz[i], 0, tr.tx[i]));
  const at = (s: number, d = 0) => { const p = pose(tr, s, d); return { p: new T.Vector3(p.x, 0, p.z), t: new T.Vector3(p.tx, 0, p.tz), n: new T.Vector3(p.nx, 0, p.nz) }; };
  const U = (u: number) => u * tr.L;
  const yawOf = (t: T.Vector3) => Math.atan2(t.x, t.z);

  function ribbon(off0: number, off1: number, y: number, colorFn: (i: number) => T.ColorRepresentation) {
    const pos: number[] = [], col: number[] = [], idx: number[] = [];
    const c = new T.Color();
    for (let i = 0; i <= N; i++) {
      const k = i % N, p = P[k], n = NR[k];
      pos.push(p.x + n.x * off0, y, p.z + n.z * off0, p.x + n.x * off1, y, p.z + n.z * off1);
      c.set(colorFn(i)); col.push(c.r, c.g, c.b, c.r, c.g, c.b);
      if (i < N) { const q = i * 2; idx.push(q, q + 1, q + 2, q + 1, q + 3, q + 2); }
    }
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new T.Float32BufferAttribute(col, 3));
    g.setIndex(idx); g.computeVertexNormals();
    const m = new T.Mesh(g, new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, side: T.DoubleSide }));
    m.receiveShadow = true; return m;
  }

  const W = ROAD_W;
  const world = new T.Group(); scene.add(world);
  // Ground with gentle colour variation.
  {
    const gg = new T.PlaneGeometry(1000, 1000, 100, 100); gg.rotateX(-Math.PI / 2);
    const gc: number[] = []; const c1 = new T.Color(th.ground), c2 = new T.Color(th.ground2);
    for (let i = 0; i < gg.attributes.position.count; i++) {
      const x = gg.attributes.position.getX(i), z = gg.attributes.position.getZ(i);
      const k = (Math.sin(x * 0.05) + Math.cos(z * 0.07) + Math.sin((x + z) * 0.02)) / 6 + 0.5;
      const c = c1.clone().lerp(c2, k); gc.push(c.r, c.g, c.b);
    }
    gg.setAttribute('color', new T.Float32BufferAttribute(gc, 3));
    const ground = new T.Mesh(gg, new T.MeshStandardMaterial({ vertexColors: true, roughness: 1 }));
    ground.position.y = -0.05; ground.receiveShadow = true; world.add(ground);
    if (o.track === 'beach') {
      const sea = new T.Mesh(new T.RingGeometry(185, 700, 72), new T.MeshStandardMaterial({ color: 0x2bb3d6, roughness: 0.25, metalness: 0.1 }));
      sea.rotation.x = -Math.PI / 2; sea.position.y = 0.05; world.add(sea);
    }
  }
  // Road, shoulders, curbs, centre dashes.
  world.add(ribbon(-W / 2 - 1.6, W / 2 + 1.6, 0.03, () => new T.Color(th.ground2).multiplyScalar(0.92)));
  world.add(ribbon(-W / 2, W / 2, 0.08, i => new T.Color(th.road).offsetHSL(0, 0, (i % 2) * 0.006)));
  world.add(ribbon(W / 2, W / 2 + 1.3, 0.12, i => (Math.floor(i / 6) % 2 ? th.curbA : th.curbB)));
  world.add(ribbon(-W / 2 - 1.3, -W / 2, 0.12, i => (Math.floor(i / 6) % 2 ? th.curbA : th.curbB)));
  world.add(ribbon(-0.18, 0.18, 0.1, i => (Math.floor(i / 8) % 2 ? th.road : 0xffffff)));
  // Rails (owner, Phase 8a): where the sim's WALL is, in the track's curb colours, on posts.
  {
    const railM = new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, side: T.DoubleSide });
    const postM = new T.MeshStandardMaterial({ color: 0xdfe3ea, roughness: 0.4, metalness: 0.4 });
    const c = new T.Color();
    for (const side of [-1, 1]) {
      const off = side * (WALL + 0.5), pos: number[] = [], col: number[] = [], idx: number[] = [];
      for (let i = 0; i <= N; i++) {
        const k = i % N, p = P[k], n = NR[k];
        const x = p.x + n.x * off, z = p.z + n.z * off;
        pos.push(x, 0.45, z, x, 1.25, z);
        c.set(Math.floor(i / 6) % 2 ? th.curbA : th.curbB); col.push(c.r, c.g, c.b, c.r, c.g, c.b);
        if (i < N) { const q = i * 2; idx.push(q, q + 1, q + 2, q + 1, q + 3, q + 2); }
      }
      const g = new T.BufferGeometry();
      g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new T.Float32BufferAttribute(col, 3));
      g.setIndex(idx); g.computeVertexNormals();
      const rail = new T.Mesh(g, railM); rail.castShadow = true; world.add(rail);
      const postG = new T.CylinderGeometry(0.16, 0.16, 1.3, 8);
      for (let i = 0; i < N; i += 6) {
        const post = new T.Mesh(postG, postM); post.position.set(P[i].x + NR[i].x * off, 0.65, P[i].z + NR[i].z * off); world.add(post);
      }
    }
  }

  // Start gate and checkered line.
  {
    const s = at(0); const gate = new T.Group();
    const postM = new T.MeshStandardMaterial({ color: 0x2b2440, roughness: 0.5 });
    for (const side of [-1, 1]) { const post = new T.Mesh(new T.CylinderGeometry(0.5, 0.6, 9, 16), postM); post.position.set(side * (W / 2 + 1.8), 4.5, 0); post.castShadow = true; gate.add(post); }
    const cv = document.createElement('canvas'); cv.width = 512; cv.height = 96; const bx = cv.getContext('2d')!;
    for (let i = 0; i < 32; i++) for (let j = 0; j < 6; j++) { bx.fillStyle = (i + j) % 2 ? '#111' : '#fff'; bx.fillRect(i * 16, j * 16, 16, 16); }
    bx.fillStyle = '#16102e'; bx.fillRect(96, 14, 320, 68); bx.fillStyle = '#ffd23f'; bx.font = "bold 46px 'Fredoka Variable', Fredoka, sans-serif"; bx.textAlign = 'center'; bx.textBaseline = 'middle'; bx.fillText('PARTYKART', 256, 50);
    const tex = new T.CanvasTexture(cv); tex.colorSpace = T.SRGBColorSpace;
    const ban = new T.Mesh(new T.BoxGeometry(W + 4.4, 2.4, 0.6), [postM, postM, postM, postM, new T.MeshStandardMaterial({ map: tex }), new T.MeshStandardMaterial({ map: tex })]);
    ban.position.y = 8.6; ban.castShadow = true; gate.add(ban);
    gate.position.copy(s.p); gate.rotation.y = yawOf(s.t); world.add(gate);
    const lc = document.createElement('canvas'); lc.width = 448; lc.height = 64; const lx = lc.getContext('2d')!;
    for (let i = 0; i < 28; i++) for (let j = 0; j < 4; j++) { lx.fillStyle = (i + j) % 2 ? '#111' : '#fff'; lx.fillRect(i * 16, j * 16, 16, 16); }
    const lt = new T.CanvasTexture(lc); lt.colorSpace = T.SRGBColorSpace;
    const line = new T.Mesh(new T.PlaneGeometry(W, 2), new T.MeshStandardMaterial({ map: lt, roughness: 0.8 }));
    line.rotation.order = 'YXZ'; line.rotation.set(-Math.PI / 2, yawOf(s.t), 0); line.position.copy(s.p).setY(0.14); line.receiveShadow = true; world.add(line);
  }

  // Item boxes (one per sim box, same order), boost pads and ramps.
  const boxes: T.Group[] = [];
  {
    const boxM = new T.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.1, transparent: true, opacity: 0.55, clearcoat: 1 });
    const coreM = new T.MeshStandardMaterial({ color: 0xffd23f, emissive: 0xff8c42, emissiveIntensity: 0.6 });
    for (const u of tr.boxes) for (const lane of BOX_LANES) {
      const g = new T.Group(); const shell = new T.Mesh(new T.BoxGeometry(2.2, 2.2, 2.2), boxM); shell.castShadow = true;
      g.add(shell, new T.Mesh(new T.IcosahedronGeometry(0.75, 1), coreM));
      const a = at(U(u), lane); g.position.copy(a.p).setY(1.8); g.userData.base = 1.8; world.add(g); boxes.push(g);
    }
  }
  const pads: T.Mesh[] = [];
  for (const u of tr.pads) {
    const a = at(U(u));
    const pad = new T.Mesh(new T.PlaneGeometry(PAD_HALF * 2, 4.4), new T.MeshStandardMaterial({ color: 0xff8c42, emissive: 0xff6a00, emissiveIntensity: 0.7 }));
    pad.rotation.order = 'YXZ'; pad.rotation.set(-Math.PI / 2, yawOf(a.t), 0); pad.position.copy(a.p).setY(0.15); world.add(pad); pads.push(pad);
    for (const off of [-1, 0.4]) {
      const ch = new T.Mesh(new T.ConeGeometry(1.1, 1.4, 3), new T.MeshStandardMaterial({ color: 0xffe15a, emissive: 0xffb300, emissiveIntensity: 0.8 }));
      ch.scale.set(1, 1, 0.12); ch.position.copy(a.p).add(a.t.clone().multiplyScalar(off)).setY(0.2);
      ch.rotation.set(0, yawOf(a.t), 0); ch.rotateX(Math.PI / 2); world.add(ch);
    }
  }
  for (const u of tr.ramps) {
    const a = at(U(u));
    const ramp = new T.Mesh(new T.BoxGeometry(7, 0.6, 8), new T.MeshStandardMaterial({ color: 0x3a86ff, roughness: 0.5 }));
    ramp.position.copy(a.p).setY(0.6); ramp.rotation.y = yawOf(a.t); ramp.rotateX(-0.18); ramp.castShadow = ramp.receiveShadow = true; world.add(ramp);
  }

  // Scenery: placeholder trees, rocks and palms, or the owner's track model.
  const scenery = new T.Group(); world.add(scenery);
  {
    let seed = 11; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const far = (x: number, z: number) => { for (let i = 0; i < N; i += 3) if ((P[i].x - x) ** 2 + (P[i].z - z) ** 2 < (W + 6) ** 2) return false; return true; };
    const leafM = new T.MeshStandardMaterial({ color: 0x3f8f45, roughness: 0.8 });
    const trunkM = new T.MeshStandardMaterial({ color: 0x7a5233, roughness: 0.9 });
    const rockM = new T.MeshStandardMaterial({ color: o.track === 'beach' ? 0xbfa77a : 0x9aa0a8, roughness: 0.95 });
    const b = bounds(tr), cx = (b.minX + b.maxX) / 2, cz = (b.minZ + b.maxZ) / 2;
    for (let k = 0, made = 0; k < 900 && made < 110; k++) {
      const x = cx + (rnd() - 0.5) * 360, z = cz + (rnd() - 0.5) * 280;
      if (!far(x, z) || (o.track === 'beach' && x * x + z * z > 180 * 180)) continue;
      made++; const g = new T.Group(); const s = 0.8 + rnd() * 0.8;
      if (rnd() < 0.18) { const r = new T.Mesh(new T.DodecahedronGeometry(1.4 * s, 1), rockM); r.scale.y = 0.6; r.position.y = 0.5; r.castShadow = true; g.add(r); }
      else if (o.track === 'beach') {
        const trunk = new T.Mesh(new T.CylinderGeometry(0.28, 0.42, 7 * s, 8), trunkM); trunk.position.y = 3.5 * s; trunk.rotation.z = 0.15; trunk.castShadow = true; g.add(trunk);
        for (let f = 0; f < 6; f++) { const leaf = new T.Mesh(new T.SphereGeometry(1, 12, 6), leafM); leaf.scale.set(2.6 * s, 0.18, 0.7 * s); leaf.position.set(Math.cos(f) * 1.6 * s + 0.5, 7 * s, Math.sin(f) * 1.6 * s); leaf.rotation.y = -f; leaf.rotation.z = -0.35; leaf.castShadow = true; g.add(leaf); }
      } else {
        const trunk = new T.Mesh(new T.CylinderGeometry(0.35, 0.5, 2.4 * s, 8), trunkM); trunk.position.y = 1.2 * s; trunk.castShadow = true; g.add(trunk);
        for (let q = 0; q < 3; q++) { const blob = new T.Mesh(new T.SphereGeometry((1.6 + rnd() * 0.6) * s, 16, 12), leafM); blob.position.set((rnd() - 0.5) * 1.6 * s, (3.2 + q * 0.8) * s, (rnd() - 0.5) * 1.6 * s); blob.castShadow = true; g.add(blob); }
      }
      g.position.set(x, 0, z); g.rotation.y = rnd() * 6.28; scenery.add(g);
    }
  }
  const loader = new GLTFLoader();
  const trackArt = artUrl(`kart.track.${o.track}`);
  if (trackArt) loader.load(trackArt, gl => { if (stopped) return; scenery.clear(); gl.scene.traverse(x => { if ((x as T.Mesh).isMesh) { x.castShadow = x.receiveShadow = true; } }); scenery.add(gl.scene); });

  // ---------- Karts ----------
  interface KView { k: Kart; mesh: T.Group; tag: HTMLElement; arrow: HTMLElement; wheels: T.Group[]; flame: T.Mesh; bubble: T.Mesh; ink: T.Mesh; body: T.Group; sparks: T.Mesh[]; airMax: number }
  function placeholderBody(color: string) {
    const g = new T.Group();
    const paint = new T.MeshPhysicalMaterial({ color, roughness: 0.32, metalness: 0.15, clearcoat: 0.8, clearcoatRoughness: 0.2 });
    const dark = new T.MeshStandardMaterial({ color: 0x1d1d24, roughness: 0.6 });
    const add = (m: T.Mesh, x: number, y: number, z: number) => { m.position.set(x, y, z); g.add(m); return m; };
    add(new T.Mesh(new T.SphereGeometry(1, 32, 20), paint), 0, 0.95, 0).scale.set(1.25, 0.5, 2.0);
    add(new T.Mesh(new T.SphereGeometry(0.7, 24, 16), paint), 0, 0.8, 1.9).scale.set(1.3, 0.45, 1);
    add(new T.Mesh(new T.CylinderGeometry(0.7, 0.75, 0.5, 20), dark), 0, 1.35, -0.3);
    add(new T.Mesh(new T.CylinderGeometry(0.45, 0.55, 0.9, 16), new T.MeshStandardMaterial({ color: 0xf4f4f8, roughness: 0.7 })), 0, 1.85, -0.2);
    add(new T.Mesh(new T.SphereGeometry(0.62, 24, 18), paint), 0, 2.6, -0.15);
    add(new T.Mesh(new T.SphereGeometry(0.63, 24, 12, -0.9, 1.8, 1.1, 0.7), new T.MeshStandardMaterial({ color: 0x111827, roughness: 0.05, metalness: 0.6 })), 0, 2.6, -0.15);
    add(new T.Mesh(new T.BoxGeometry(2.4, 0.12, 0.6), paint), 0, 1.75, -2.0);
    for (const x of [-0.7, 0.7]) add(new T.Mesh(new T.BoxGeometry(0.12, 0.6, 0.2), dark), x, 1.45, -1.95);
    return g;
  }
  const bodyArt = artUrl('kart.body.default');
  let bodyModel: T.Object3D | null = null;
  function makeKart(k: Kart): KView {
    const g = new T.Group();
    const body = new T.Group(); g.add(body);
    body.add(placeholderBody(k.color));
    const dark = new T.MeshStandardMaterial({ color: 0x1d1d24, roughness: 0.6 });
    const chrome = new T.MeshStandardMaterial({ color: 0xdde3ea, roughness: 0.2, metalness: 0.9 });
    const wheels: T.Group[] = [];
    for (const [x, z, r] of [[-1.25, 1.35, 0.5], [1.25, 1.35, 0.5], [-1.3, -1.35, 0.62], [1.3, -1.35, 0.62]]) {
      const w = new T.Group(); const tire = new T.Mesh(new T.CylinderGeometry(r, r, 0.55, 24), dark); tire.rotation.z = Math.PI / 2;
      const hub = new T.Mesh(new T.CylinderGeometry(r * 0.5, r * 0.5, 0.57, 16), chrome); hub.rotation.z = Math.PI / 2; w.add(tire, hub);
      w.position.set(x, r, z); g.add(w); wheels.push(w);
    }
    const flame = new T.Mesh(new T.ConeGeometry(0.45, 2.2, 14), new T.MeshBasicMaterial({ color: 0xffa62b, transparent: true, opacity: 0.85 }));
    flame.rotation.x = -Math.PI / 2; flame.position.set(0, 0.95, -3.0); flame.visible = false; g.add(flame);
    const bubble = new T.Mesh(new T.SphereGeometry(2.9, 24, 16), new T.MeshPhysicalMaterial({ color: 0x8fd8ff, transparent: true, opacity: 0.28, roughness: 0.1, clearcoat: 1, depthWrite: false }));
    bubble.position.y = 1.4; bubble.visible = false; g.add(bubble);
    const ink = new T.Mesh(new T.SphereGeometry(1, 12, 8), new T.MeshStandardMaterial({ color: 0x241a3a, roughness: 0.4 }));
    ink.scale.set(1.1, 0.35, 0.9); ink.position.set(0, 3.25, -0.1); ink.visible = false; g.add(ink);
    // Drift sparks behind the back wheels: blue at level 1, orange at level 2.
    const sparks = [-1.3, 1.3].map(x => { const m = new T.Mesh(new T.ConeGeometry(0.35, 1.2, 8), new T.MeshBasicMaterial({ color: 0x4dc3ff, transparent: true, opacity: 0.9 }));
      m.rotation.x = -Math.PI / 2; m.position.set(x, 0.4, -2.0); m.visible = false; g.add(m); return m; });
    g.traverse(x => { if ((x as T.Mesh).isMesh && x !== bubble) x.castShadow = true; });
    scene.add(g);
    const tag = document.createElement('div'); tag.className = 'k3-tag'; tag.style.borderColor = k.color;
    tag.textContent = k.name; tagsEl.appendChild(tag);
    const arrow = document.createElement('div'); arrow.className = 'k3-arrow';
    arrow.innerHTML = `<i style="border-left-color:${k.color}"></i><span>${esc(k.name)}</span>`; arrowsEl.appendChild(arrow);
    return { k, mesh: g, tag, arrow, wheels, flame, bubble, ink, body, sparks, airMax: AIR_T };
  }
  const views = st.karts.map(makeKart);
  const useBody = (m: T.Object3D) => {
    for (const v of views) {
      const c = m.clone(true);
      c.traverse(x => { const mesh = x as T.Mesh; if (!mesh.isMesh) return; mesh.castShadow = true;
        if (/paint/i.test(mesh.name)) { mesh.material = (mesh.material as T.MeshStandardMaterial).clone(); (mesh.material as T.MeshStandardMaterial).color.set(v.k.color); } });
      v.body.clear(); v.body.add(c);
    }
  };
  if (bodyArt) loader.load(bodyArt, gl => { if (stopped) return; bodyModel = gl.scene; useBody(bodyModel); });

  // Traps and bonks: simple placeholder shapes per theme.
  const trapMeshes = new Map<number, T.Object3D>(), bonkMeshes = new Map<number, T.Object3D>();
  const trapMat = new T.MeshStandardMaterial({ color: o.track === 'beach' ? 0x7a4a24 : 0xffd84a, roughness: 0.6 });
  const bonkMat = new T.MeshStandardMaterial({ color: o.track === 'beach' ? 0xff4b3a : 0x9a5a2a, roughness: 0.5, emissive: 0x220000 });
  const bubbleM = new T.MeshPhysicalMaterial({ color: 0xbfe9ff, transparent: true, opacity: 0.45, roughness: 0.05, clearcoat: 1, depthWrite: false });
  const bumperCap = new T.MeshStandardMaterial({ color: o.track === 'beach' ? 0x2b9bff : 0xe63946, roughness: 0.35, emissive: 0x220000 });
  const bumperStem = new T.MeshStandardMaterial({ color: 0xfff4e0, roughness: 0.6 });
  function trapMesh(kind: Trap['kind']) {
    const g = new T.Group();
    if (kind === 'bubble') { const b = new T.Mesh(new T.SphereGeometry(1.5, 24, 16), bubbleM); b.position.y = 1.7; g.add(b); g.userData.bob = true; }
    else if (kind === 'bumper') {
      const stem = new T.Mesh(new T.CylinderGeometry(1.0, 1.3, 1.4, 20), bumperStem); stem.position.y = 0.7; g.add(stem);
      const cap = new T.Mesh(new T.SphereGeometry(2.1, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), bumperCap); cap.position.y = 1.3; g.add(cap);
      g.userData.bumper = true;
    } else if (o.track === 'beach') { const c = new T.Mesh(new T.SphereGeometry(0.75, 16, 12), trapMat); c.position.y = 0.7; g.add(c); }
    else { const b = new T.Mesh(new T.TorusGeometry(0.75, 0.24, 8, 16, Math.PI * 1.2), trapMat); b.rotation.set(Math.PI / 2, 0, 0); b.position.y = 0.35; g.add(b); }
    g.traverse(x => { if (kind !== 'bubble') x.castShadow = true; }); scene.add(g); return g;
  }
  function bonkMesh() {
    const g = new T.Group(); const m = new T.Mesh(new T.SphereGeometry(0.8, 16, 12), bonkMat); m.position.y = 1; g.add(m);
    const cap = new T.Mesh(new T.SphereGeometry(0.82, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2.4), new T.MeshStandardMaterial({ color: o.track === 'beach' ? 0xd33022 : 0x5a3a1a }));
    cap.position.y = 1.05; g.add(cap); g.traverse(x => { x.castShadow = true; }); scene.add(g); return g;
  }
  function syncPool<E extends { id: number; s: number; d: number }>(list: E[], pool: Map<number, T.Object3D>, make: (e: E) => T.Object3D, spin: number) {
    const live = new Set(list.map(e => e.id));
    for (const [id, m] of pool) if (!live.has(id)) { scene.remove(m); pool.delete(id); }
    for (const e of list) {
      let m = pool.get(e.id); if (!m) { m = make(e); pool.set(e.id, m); }
      const p = pose(tr, e.s, e.d); m.position.set(p.x, 0, p.z); m.rotation.y += spin;
    }
  }

  // ---------- Camera ----------
  // Split cam (owner, Phase 8a): karts are grouped by distance along the track. One group gets one
  // low chase camera looking down the road ahead; when someone falls SPLIT_GAP behind the group ahead,
  // the screen splits side by side (leaders on the left), up to MAX_PANES. Groups closer than MERGE_GAP
  // slide back together. Every kart, last place included, is always on screen.
  let vw = 1, vh = 1;
  const bb = bounds(tr);
  function resize() { vw = stage.clientWidth || innerWidth; vh = stage.clientHeight || innerHeight; renderer.setSize(vw, vh, false); }
  const ro = new ResizeObserver(resize); ro.observe(stage); resize();
  const panesEl = $('.k3-panes');
  interface Pane { cam: T.PerspectiveCamera; pos: T.Vector3; look: T.Vector3; w: number; karts: Kart[]; label: HTMLElement; fresh: boolean }
  const panes: Pane[] = cams.map((c, i) => {
    const label = document.createElement('div'); label.className = 'k3-pane'; panesEl.appendChild(label);
    return { cam: c, pos: new T.Vector3(0, 80, 140), look: new T.Vector3(), w: i === 0 ? 1 : 0, karts: [], label, fresh: i === 0 };
  });
  let paneN = 1, paneAt = -99, shakeT = 0;
  const paneOf = new Map<Kart, number>();
  const viewOf = new Map(views.map(v => [v.k, v]));
  function groupKarts(gapM: number): Kart[][] {
    const order = standings(st), racing = order.filter(k => k.done === null);
    const list = racing.length ? racing : order;
    const gs: Kart[][] = [[list[0]]];
    for (let i = 1; i < list.length; i++) { if (list[i - 1].s - list[i].s > gapM) gs.push([]); gs[gs.length - 1].push(list[i]); }
    return gs.length > MAX_PANES ? [gs[0], gs.slice(1, -1).flat(), gs[gs.length - 1]] : gs;
  }
  function chooseGroups(now: number): Kart[][] {
    if (st.phase !== 'race' || st.t < 4) return groupKarts(Infinity);
    const wide = groupKarts(SPLIT_GAP), tight = groupKarts(MERGE_GAP);
    let n = paneN;
    if (now - paneAt > 1.5) { if (wide.length > paneN) n = wide.length; else if (tight.length < paneN) n = tight.length; }
    if (n !== paneN) { paneN = n; paneAt = now; }
    return [tight, wide].find(g => g.length === n) || (tight.length > n ? tight.slice(0, n - 1).concat([tight.slice(n - 1).flat()]) : wide);
  }
  function chase(p: Pane, ks: Kart[], aspect: number, dt: number) {
    const lead = ks[0], c = new T.Vector3(); let wsum = 0;
    ks.forEach((k, i) => { const w = i === 0 ? 2 : 1; c.add(viewOf.get(k)!.mesh.position.clone().setY(0).multiplyScalar(w)); wsum += w; });
    c.multiplyScalar(1 / wsum);
    const spread = Math.min(45, Math.max(0, ...ks.map(k => viewOf.get(k)!.mesh.position.clone().setY(0).distanceTo(c))));
    const dir = at(lead.s - 6).t, narrow = aspect < 0.9 ? 1.35 : 1;
    const wantPos = c.clone().add(dir.clone().multiplyScalar(-(14 + spread * 0.75) * narrow)).add(new T.Vector3(0, 8 + spread * 0.45, 0));
    const wantLook = c.clone().add(dir.clone().multiplyScalar(10)).setY(1);
    if (p.fresh) { p.pos.copy(wantPos); p.look.copy(wantLook); p.fresh = false; }
    const k = reduce ? 1 : Math.min(1, dt * 2.6);
    p.pos.lerp(wantPos, k); p.look.lerp(wantLook, k);
    p.cam.position.copy(p.pos);
    if (shakeT > 0 && !reduce) p.cam.position.add(new T.Vector3((Math.random() - 0.5) * shakeT, (Math.random() - 0.5) * shakeT, 0));
    p.cam.lookAt(p.look);
  }
  const ORD = (n: number) => n + (n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th');
  function drawScene(dt: number) {
    if (shakeT > 0) shakeT = Math.max(0, shakeT - dt * 2);
    if (cam === 'map') {
      const pad = 18, cx = (bb.minX + bb.maxX) / 2, cz = (bb.minZ + bb.maxZ) / 2;
      let hw = (bb.maxX - bb.minX) / 2 + pad, hh = (bb.maxZ - bb.minZ) / 2 + pad;
      const a = vw / vh; if (hw / hh < a) hw = hh * a; else hh = hw / a;
      Object.assign(mapCam, { left: -hw, right: hw, top: hh, bottom: -hh }); mapCam.updateProjectionMatrix();
      mapCam.position.set(cx, 400, cz); mapCam.up.set(0, 0, -1); mapCam.lookAt(cx, 0, cz);
      renderer.setScissorTest(false); renderer.setViewport(0, 0, vw, vh); renderer.render(scene, mapCam);
      panesEl.style.display = 'none';
      for (const k of st.karts) paneOf.set(k, -1);
      return;
    }
    panesEl.style.display = '';
    const groups = chooseGroups(clock);
    paneOf.clear();
    panes.forEach((p, i) => {
      const want = i < groups.length ? 1 / groups.length : 0;
      if (want > 0 && p.w < 0.002 && i > 0) { p.pos.copy(panes[i - 1].pos); p.look.copy(panes[i - 1].look); } // slide in from the neighbour
      p.w += (want - p.w) * (reduce ? 1 : Math.min(1, dt * 4));
      if (Math.abs(p.w - want) < 0.002) p.w = want;
      if (groups[i]) p.karts = groups[i];
    });
    const total = panes.reduce((a, p) => a + p.w, 0) || 1;
    renderer.setScissorTest(true);
    let x = 0;
    panes.forEach((p, i) => {
      const frac = p.w / total, px = Math.round(x * vw), pw = Math.round((x + frac) * vw) - px;
      x += frac;
      p.label.style.display = groups.length > 1 && pw > 40 ? '' : 'none';
      p.label.style.left = px + 'px'; p.label.style.width = pw + 'px';
      if (pw < 2 || !p.karts.length) return;
      for (const k of p.karts) paneOf.set(k, i);
      const aspect = pw / vh;
      p.cam.aspect = aspect; p.cam.fov = aspect < 0.9 ? 72 : 55; p.cam.updateProjectionMatrix();
      chase(p, p.karts, aspect, dt);
      const places = p.karts.map(k => k.place);
      p.label.innerHTML = `<span>${i === 0 ? '🏆 ' : ''}${ORD(Math.min(...places))}${places.length > 1 ? '–' + ORD(Math.max(...places)) : ''}</span>`;
      p.label.classList.toggle('div', px > 0);
      renderer.setViewport(px, 0, pw, vh); renderer.setScissor(px, 0, pw, vh);
      renderer.render(scene, p.cam);
    });
    renderer.setScissorTest(false);
  }

  // ---------- Effects: rings for honks, bumps and pops ----------
  interface Fx { m: T.Mesh; t: number; life: number; grow: number }
  const fxs: Fx[] = [];
  function ring(x: number, z: number, color: number, grow = 12, life = 0.5, y = 0.6) {
    const m = new T.Mesh(new T.RingGeometry(0.8, 1.2, 32), new T.MeshBasicMaterial({ color, transparent: true, opacity: 0.9, side: T.DoubleSide, depthWrite: false }));
    m.rotation.x = -Math.PI / 2; m.position.set(x, y, z); scene.add(m); fxs.push({ m, t: 0, life, grow });
  }
  function updateFx(dt: number) {
    for (let i = fxs.length - 1; i >= 0; i--) {
      const f = fxs[i]; f.t += dt; const a = f.t / f.life;
      f.m.scale.setScalar(1 + a * f.grow); (f.m.material as T.MeshBasicMaterial).opacity = 0.9 * (1 - a);
      if (a >= 1) { scene.remove(f.m); f.m.geometry.dispose(); fxs.splice(i, 1); }
    }
  }
  const posOf = (id: string) => { const k = st.karts.find(x => x.id === id); return k ? viewOf.get(k)!.mesh.position : null; };

  // ---------- HUD ----------
  let bannerT = 0;
  function banner(text: string, secs = 2) { bannerEl.textContent = text; bannerEl.classList.add('show'); bannerT = secs; }
  const nameOf = (id: string) => st.karts.find(k => k.id === id)?.name || '';
  let standAt = 0;
  function drawStandings() {
    const order = standings(st), lead = order[0];
    standEl.innerHTML = order.map((k, i) => `<div class="row${i === 0 ? ' lead' : ''}"><span>${i + 1}</span><i style="background:${k.color}"></i>${esc(k.name)}${k.cpu ? '<small>CPU</small>' : ''}<em>${
      k.done !== null ? '🏁' : i === 0 ? 'Leader' : '+' + ((lead.s - k.s) / VMAX).toFixed(1) + 's'}</em></div>`).join('');
    lapEl.textContent = String(Math.min(o.laps, lead.lap));
  }

  const v3 = new T.Vector3();
  function placeTags() {
    const total = panes.reduce((a, p) => a + p.w, 0) || 1;
    const lefts: number[] = []; let x = 0;
    for (const p of panes) { lefts.push(x * vw); x += p.w / total; }
    for (const v of views) {
      const pi = paneOf.get(v.k);
      v.arrow.style.display = 'none';
      if (pi === undefined) { v.tag.style.display = 'none'; continue; }
      const c = pi < 0 ? mapCam : panes[pi].cam, left = pi < 0 ? 0 : lefts[pi], pw = pi < 0 ? vw : (panes[pi].w / total) * vw;
      v3.copy(v.mesh.position).setY(v.mesh.position.y + 4.4).project(c);
      const on = v3.z < 1 && Math.abs(v3.x) < 1.05 && Math.abs(v3.y) < 1.05;
      v.tag.style.display = on ? '' : 'none';
      v.tag.classList.toggle('inked', v.k.ink > 0);
      if (on) v.tag.style.transform = `translate(${left + ((v3.x + 1) / 2) * pw}px, ${((1 - v3.y) / 2) * vh}px) translate(-50%, -100%)`;
    }
  }

  // ---------- Phone relay ----------
  const pending = new Map<string, string[]>();
  const note = (id: string, e: string) => { if (!human.has(id)) return; const l = pending.get(id) || []; l.push(e); pending.set(id, l); };
  let relayAt = 0;
  function relay() {
    const me: Record<string, unknown> = {};
    const n = st.karts.length;
    for (const k of st.karts) {
      if (!human.has(k.id)) continue;
      me[k.id] = { place: k.place, n, lap: Math.min(o.laps, k.lap), laps: o.laps, item: k.item, roll: k.roll > 0, shield: k.shield > 0, ink: k.ink > 0,
        done: k.done !== null, ev: pending.get(k.id) || [], charges: k.charges, drift: k.drift >= DRIFT_L2 ? 2 : k.drift >= DRIFT_L1 ? 1 : k.drift > 0 ? 0.5 : 0,
        shoveCd: k.shoveCd > 0, rocket: k.rocket > 0 };
    }
    pending.clear();
    const map = st.karts.map(k => { const p = kartPose(st, k); return [k.id, Math.round(p.x), Math.round(p.z), k.color]; });
    cb.tick({ t: 'tick', phase: st.phase, go: st.t, me, map });
  }

  // The announcer (file-named slots announcer_kart_*, stand-in voice until the actor's takes exist).
  let countSaid = false;
  const say = (id: string) => (window as any).FJ?.announce?.(id);

  function onEvent(e: RaceEvent) {
    switch (e.t) {
      case 'go': sfx('go'); countEl.textContent = 'GO!'; countEl.className = 'k3-count show go'; break;
      case 'lead': banner(`${nameOf(e.id)} takes the lead!`); break;
      case 'lap': if (e.id === standings(st)[0].id && e.lap < o.laps) banner(`Lap ${e.lap}`, 1.5); note(e.id, 'lap'); break;
      case 'finalLap': if (e.id === standings(st)[0].id) { banner('Final lap!'); sfx('ding'); say('announcer_kart_002'); } note(e.id, 'final'); break;
      case 'finish': if (e.place === 1) { banner(`${nameOf(e.id)} wins!`, 3); sfx('win'); say('announcer_kart_003'); } note(e.id, 'finish'); break;
      case 'hit': note(e.id, 'hit'); if (human.has(e.id)) sfx('buzz'); break;
      case 'incoming': note(e.id, 'incoming'); break;
      case 'inked': note(e.id, 'ink'); break;
      case 'blocked': note(e.id, 'blocked'); break;
      case 'item': note(e.id, 'item'); break;
      case 'bump': {
        note(e.id, 'bump'); if (e.with && e.with !== 'bumper') note(e.with, 'bump');
        const p = posOf(e.id);
        if (e.with && p) { const big = (e.power || 0) > 8; ring(p.x, p.z, e.with === 'bumper' ? 0xff4d6d : 0xffffff, big ? 6 : 3, 0.35, 1.2); sfx(e.with === 'bumper' ? 'boing' : 'thud'); if (big) shakeT = Math.max(shakeT, 0.8); }
        break;
      }
      case 'shove': note(e.id, 'shove'); sfx('whoosh'); break;
      case 'unstick': note(e.id, 'unstick'); break;
      case 'honked': note(e.id, 'honked'); break;
      case 'bubbled': note(e.id, 'bubbled'); sfx('pop'); break;
      case 'popped': note(e.id, 'popped'); { const p = posOf(e.id); if (p) ring(p.x, p.z, 0x8fd8ff, 4, 0.3, 1.4); } sfx('pop'); break;
      case 'miniBoost': note(e.id, e.level === 2 ? 'mini2' : 'mini1'); break;
      case 'use': {
        const p = posOf(e.id);
        if (e.item === 'honk' && p) { ring(p.x, p.z, 0xffd23f, 9, 0.6); sfx('honk'); }
        if (e.item === 'rocket') { banner(`☄️ ${nameOf(e.id)}: Rocket ride!`, 1.6); note(e.id, 'rocket'); }
        if (e.item === 'spring') sfx('boing');
        break;
      }
      case 'boost': note(e.id, 'boost'); break;
      case 'end': finish(); break;
    }
  }

  // ---------- Results ----------
  let finished = false, doneTimer = 0;
  function finish() {
    if (finished) return; finished = true;
    say('announcer_kart_004');
    const order = standings(st);
    resultsEl.innerHTML = `<div class="k3-card"><h2>🏁 Results</h2>${order.map((k, i) => `<div class="row${i === 0 ? ' lead' : ''}"><span>${['🥇', '🥈', '🥉'][i] || i + 1}</span><i style="background:${k.color}"></i>${esc(k.name)}${k.cpu ? '<small>CPU</small>' : ''}<em>${k.done !== null ? k.done.toFixed(1) + 's' : 'DNF'}</em></div>`).join('')}</div>`;
    resultsEl.classList.add('show');
    relay();
    const stats: KartResult['stats'] = {}, names: Record<string, string> = {};
    for (const k of st.karts) { names[k.id] = k.name; if (human.has(k.id)) stats[k.id] = { hits: k.hits, climb: Math.max(0, k.lowPlace - k.place), time: k.done }; }
    doneTimer = window.setTimeout(() => { if (!stopped) cb.done({ order: order.map(k => k.id), names, stats }); }, 5000);
  }

  // ---------- Loop ----------
  let stopped = false, raf = 0, last = performance.now(), acc = 0, clock = 0;
  function frame(now: number) {
    if (stopped) return;
    raf = requestAnimationFrame(frame);
    const dt = Math.min(0.1, (now - last) / 1000); last = now; clock += dt;
    acc += dt;
    let steps = 0;
    while (acc >= DT && steps < 8) {
      step(st); acc -= DT; steps++;
      for (const e of st.events) onEvent(e);
      st.events.length = 0;
    }
    if (steps === 8) acc = 0; // fell far behind (tab hidden): don't spiral
    // Countdown.
    if (st.phase === 'countdown') {
      const n = Math.ceil(-st.t);
      if (!countSaid) { countSaid = true; say('announcer_kart_001'); }
      if (countEl.dataset.n !== String(n)) { countEl.dataset.n = String(n); countEl.textContent = String(n); countEl.className = 'k3-count show'; sfx('tick'); }
    } else if (st.t > 1 && countEl.classList.contains('show')) countEl.className = 'k3-count';

    for (const v of views) {
      const k = v.k, p = kartPose(st, k);
      if (k.air <= 0) v.airMax = AIR_T; else if (k.air > v.airMax) v.airMax = k.air; // a Spring hop is higher and longer
      const air = k.air > 0 ? 1 - k.air / v.airMax : 0, hop = v.airMax > AIR_T ? 5 : 2.4;
      const float = k.float > 0 ? Math.min(1, k.float * 4) * 1.8 : 0;
      v.mesh.position.set(p.x, (air ? 4 * hop * air * (1 - air) : float + Math.sin(clock * 9 + p.x) * 0.04), p.z);
      const spin = k.spin > 0 ? (1 - k.spin / 1.2) * Math.PI * 4 : 0;
      v.mesh.rotation.set(air ? -0.15 : 0, Math.atan2(Math.cos(p.yaw), Math.sin(p.yaw)) + spin, -k.steer * 0.06 * Math.min(1, k.v / 10));
      for (const w of v.wheels) { w.children[0].rotation.x += k.v * 1.6 * dt; w.children[1].rotation.x = w.children[0].rotation.x; }
      for (const w of v.wheels.slice(0, 2)) w.rotation.y = k.steer * 0.4;
      v.flame.visible = k.boost > 0 || k.rocket > 0;
      if (v.flame.visible) { const r = k.rocket > 0 ? 2 : 1; v.flame.scale.set(r, (0.8 + Math.random() * 0.5) * r, r); }
      v.bubble.visible = k.shield > 0 || k.float > 0;
      (v.bubble.material as T.MeshPhysicalMaterial).opacity = k.float > 0 ? 0.45 : 0.28;
      const lvl = k.drift >= DRIFT_L2 ? 2 : k.drift >= DRIFT_L1 ? 1 : k.drift > 0.2 ? 0.5 : 0;
      for (const sp of v.sparks) { sp.visible = lvl > 0; if (lvl) { (sp.material as T.MeshBasicMaterial).color.set(lvl === 2 ? 0xff9a1f : lvl === 1 ? 0x4dc3ff : 0xffffff); sp.scale.setScalar(0.6 + Math.random() * 0.6); } }
      v.ink.visible = k.ink > 0;
    }
    boxes.forEach((b, i) => {
      b.scale.setScalar(st.boxes[i] > 0 ? 0.001 : Math.min(1, b.scale.x + dt * 3));
      b.rotation.y += dt * 1.2; b.rotation.x += dt * 0.6; b.position.y = b.userData.base + Math.sin(clock * 2 + i) * 0.25;
    });
    for (const p of pads) (p.material as T.MeshStandardMaterial).emissiveIntensity = 0.5 + Math.sin(clock * 6) * 0.3;
    syncPool(st.traps, trapMeshes, t => trapMesh(t.kind), 0);
    for (const m of trapMeshes.values()) if (m.userData.bob) m.position.y = Math.sin(clock * 3) * 0.3;
    updateFx(dt);
    syncPool(st.bonks, bonkMeshes, bonkMesh, dt * 8);

    drawScene(dt);
    placeTags();
    if (bannerT > 0) { bannerT -= dt; if (bannerT <= 0) bannerEl.classList.remove('show'); }
    if (now - standAt > 250) { standAt = now; drawStandings(); }
    if (now - relayAt > 100 && !finished) { relayAt = now; relay(); }
  }
  raf = requestAnimationFrame(frame);

  return {
    id: o.id,
    input(pid: string, s: Partial<Input>) { if (s && typeof s === 'object') setInput(st, pid, s); },
    setCam,
    state: st,
    stop() {
      stopped = true; cancelAnimationFrame(raf); clearTimeout(doneTimer); ro.disconnect(); removeEventListener('keydown', onKey);
      scene.traverse(x => { const m = x as T.Mesh; if (m.geometry) m.geometry.dispose(); });
      renderer.dispose(); renderer.forceContextLoss(); el.innerHTML = '';
      void bodyModel;
    },
  };
}

export type KartRace = ReturnType<typeof startKart>;
export const itemSkin = skin;
