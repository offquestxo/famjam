// PartyKart's look, shared by the race (kart3d.ts) and Balloon Pop (balloon3d.ts): colours per track
// theme, the stand-in kart bodies and the placeholder scenery. Owner art replaces these through slots
// (kart.body.<n>, kart.track.<id>, kart.arena.<id>); the stand-ins only have to read clearly on a TV.
import * as T from 'three';
import type { TrackId } from '@famjam/kart';

export interface Theme {
  sky: number; fog: number; ground: number; ground2: number; road: number; curbA: number; curbB: number; sun: number;
  /** Shortcut road; traps, bonks and bumpers in this theme's colours; a starry sky. */
  shortcut: number; trap: number; bonk: number; bumper: number; stars?: boolean;
}
export const THEMES: Record<TrackId, Theme> = {
  meadow: { sky: 0x9fd4ff, fog: 0xc8e6ff, ground: 0x5c9a43, ground2: 0x4e8a39, road: 0x4b4d57, curbA: 0xe63946, curbB: 0xffffff, sun: 0xfff1d6, shortcut: 0x9a7448, trap: 0xffd84a, bonk: 0x9a5a2a, bumper: 0xe63946 },
  beach: { sky: 0x7fd0ff, fog: 0xbfe8ff, ground: 0xead39b, ground2: 0xdcc184, road: 0x6b6258, curbA: 0xff8c42, curbB: 0xffffff, sun: 0xfff0cc, shortcut: 0xc9a46a, trap: 0x7a4a24, bonk: 0xff4b3a, bumper: 0x2b9bff },
  snow: { sky: 0xbfd9f2, fog: 0xe4eef8, ground: 0xf3f7fb, ground2: 0xdfe8f2, road: 0x5a6273, curbA: 0x2f7fe0, curbB: 0xffffff, sun: 0xf4f8ff, shortcut: 0x9fb4c8, trap: 0x9fe3ff, bonk: 0xf8fbff, bumper: 0xff7a3d },
  candy: { sky: 0xffd1ec, fog: 0xffe6f4, ground: 0xffb3d9, ground2: 0xf79ccb, road: 0x7a4a6b, curbA: 0xff3d8b, curbB: 0xfff2a8, sun: 0xfff4f9, shortcut: 0x8b5a3c, trap: 0xff7ac0, bonk: 0x7be08f, bumper: 0xff3d8b },
  desert: { sky: 0x8fd0ff, fog: 0xf4dfb8, ground: 0xe8c48a, ground2: 0xd9ae6c, road: 0x7a6650, curbA: 0xd9480f, curbB: 0xfff2d6, sun: 0xfff0c8, shortcut: 0xc79a5c, trap: 0xb38b4d, bonk: 0x3f8f45, bumper: 0x9a6b3a },
  space: { sky: 0x0b0820, fog: 0x1a1240, ground: 0x2a2150, ground2: 0x221a44, road: 0x3b3566, curbA: 0x8a5cff, curbB: 0x3ff2ff, sun: 0xe8e4ff, shortcut: 0x5a4aa0, trap: 0x6bff8a, bonk: 0x8a8aa0, bumper: 0x3ff2ff, stars: true },
};

/** Stand-in kart body for body 1..4 (Buggy, Zippy, Drifter, Rocket), in the racer's colour. */
export function placeholderBody(color: string, body = 1) {
  const g = new T.Group();
  const paint = new T.MeshPhysicalMaterial({ color, roughness: 0.32, metalness: 0.15, clearcoat: 0.8, clearcoatRoughness: 0.2 });
  const dark = new T.MeshStandardMaterial({ color: 0x1d1d24, roughness: 0.6 });
  const add = (m: T.Mesh, x: number, y: number, z: number) => { m.position.set(x, y, z); g.add(m); return m; };
  if (body === 2) {
    // Zippy: small and round, a bubble on top.
    add(new T.Mesh(new T.SphereGeometry(1, 32, 20), paint), 0, 1.0, 0.1).scale.set(1.1, 0.6, 1.6);
    add(new T.Mesh(new T.SphereGeometry(0.4, 16, 12), dark), 0, 0.9, 1.65);
  } else if (body === 3) {
    // Drifter: long and low, a big wing.
    add(new T.Mesh(new T.BoxGeometry(2.3, 0.6, 4.2), paint), 0, 0.85, 0);
    add(new T.Mesh(new T.BoxGeometry(2.0, 0.35, 1.2), paint), 0, 0.7, 2.4).rotation.x = 0.15;
    add(new T.Mesh(new T.BoxGeometry(2.9, 0.14, 0.8), paint), 0, 2.0, -2.0);
    for (const x of [-1, 1]) add(new T.Mesh(new T.BoxGeometry(0.12, 0.8, 0.3), dark), x, 1.55, -2.0);
  } else if (body === 4) {
    // Rocket: a nose cone and fins.
    const hull = add(new T.Mesh(new T.CylinderGeometry(0.85, 1.0, 3.6, 20), paint), 0, 1.0, -0.2); hull.rotation.x = Math.PI / 2;
    const nose = add(new T.Mesh(new T.ConeGeometry(0.85, 1.6, 20), paint), 0, 1.0, 2.4); nose.rotation.x = Math.PI / 2;
    for (const a of [-1, 1]) { const fin = add(new T.Mesh(new T.BoxGeometry(0.12, 1.0, 1.0), paint), a * 0.9, 1.5, -1.6); fin.rotation.z = a * 0.5; }
  } else {
    // Buggy: the original kart.
    add(new T.Mesh(new T.SphereGeometry(1, 32, 20), paint), 0, 0.95, 0).scale.set(1.25, 0.5, 2.0);
    add(new T.Mesh(new T.SphereGeometry(0.7, 24, 16), paint), 0, 0.8, 1.9).scale.set(1.3, 0.45, 1);
    add(new T.Mesh(new T.BoxGeometry(2.4, 0.12, 0.6), paint), 0, 1.75, -2.0);
    for (const x of [-0.7, 0.7]) add(new T.Mesh(new T.BoxGeometry(0.12, 0.6, 0.2), dark), x, 1.45, -1.95);
  }
  // Seat and driver (the avatar colour on the helmet).
  add(new T.Mesh(new T.CylinderGeometry(0.7, 0.75, 0.5, 20), dark), 0, 1.35, -0.3);
  add(new T.Mesh(new T.CylinderGeometry(0.45, 0.55, 0.9, 16), new T.MeshStandardMaterial({ color: 0xf4f4f8, roughness: 0.7 })), 0, 1.85, -0.2);
  add(new T.Mesh(new T.SphereGeometry(0.62, 24, 18), paint), 0, 2.6, -0.15);
  add(new T.Mesh(new T.SphereGeometry(0.63, 24, 12, -0.9, 1.8, 1.1, 0.7), new T.MeshStandardMaterial({ color: 0x111827, roughness: 0.05, metalness: 0.6 })), 0, 2.6, -0.15);
  return g;
}

/** Placeholder scenery for a theme, scattered where `ok(x, z)` allows. */
export function scenery(group: T.Group, theme: TrackId, cx: number, cz: number, ok: (x: number, z: number) => boolean, spread = [360, 280], count = 110) {
  let seed = 11; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const mat = (color: number, rough = 0.8, extra: Partial<T.MeshStandardMaterialParameters> = {}) => new T.MeshStandardMaterial({ color, roughness: rough, ...extra });
  const leafM = mat(0x3f8f45), trunkM = mat(0x7a5233, 0.9), pineM = mat(0x2f6b4a), snowM = mat(0xffffff, 0.6);
  const rockM = mat(theme === 'beach' ? 0xbfa77a : theme === 'desert' ? 0xc08a52 : theme === 'snow' ? 0xc9d6e3 : theme === 'space' ? 0x6a5aa8 : 0x9aa0a8, 0.95);
  const cactusM = mat(0x4f9a4a, 0.7), crystalM = mat(0x7ff0ff, 0.15, { emissive: 0x1a6a8a, metalness: 0.3 });
  const candy = [0xff3d8b, 0x7be08f, 0xffd23f, 0x8a5cff, 0x3fc3ff].map(c => mat(c, 0.35));
  for (let k = 0, made = 0; k < 900 && made < count; k++) {
    const x = cx + (rnd() - 0.5) * spread[0], z = cz + (rnd() - 0.5) * spread[1];
    if (!ok(x, z)) continue;
    made++; const g = new T.Group(); const s = 0.8 + rnd() * 0.8;
    const put = (m: T.Mesh, px: number, py: number, pz: number) => { m.position.set(px, py, pz); m.castShadow = true; g.add(m); return m; };
    if (rnd() < 0.18) { const r = put(new T.Mesh(new T.DodecahedronGeometry(1.4 * s, 1), rockM), 0, 0.5, 0); r.scale.y = 0.6; }
    else if (theme === 'beach') {
      put(new T.Mesh(new T.CylinderGeometry(0.28, 0.42, 7 * s, 8), trunkM), 0, 3.5 * s, 0).rotation.z = 0.15;
      for (let f = 0; f < 6; f++) { const leaf = put(new T.Mesh(new T.SphereGeometry(1, 12, 6), leafM), Math.cos(f) * 1.6 * s + 0.5, 7 * s, Math.sin(f) * 1.6 * s); leaf.scale.set(2.6 * s, 0.18, 0.7 * s); leaf.rotation.y = -f; leaf.rotation.z = -0.35; }
    } else if (theme === 'snow') {
      put(new T.Mesh(new T.CylinderGeometry(0.3, 0.4, 1.4 * s, 8), trunkM), 0, 0.7 * s, 0);
      for (let q = 0; q < 3; q++) { put(new T.Mesh(new T.ConeGeometry((2.2 - q * 0.6) * s, 2.4 * s, 10), pineM), 0, (2 + q * 1.4) * s, 0); put(new T.Mesh(new T.ConeGeometry((1.2 - q * 0.3) * s, 0.8 * s, 10), snowM), 0, (2.8 + q * 1.4) * s, 0); }
    } else if (theme === 'candy') {
      if (rnd() < 0.5) {
        put(new T.Mesh(new T.CylinderGeometry(0.15, 0.15, 5 * s, 8), mat(0xffffff, 0.5)), 0, 2.5 * s, 0);
        const pop = put(new T.Mesh(new T.CylinderGeometry(1.6 * s, 1.6 * s, 0.4, 24), candy[Math.floor(rnd() * 5)]), 0, 5.4 * s, 0); pop.rotation.x = Math.PI / 2;
      } else {
        const gum = put(new T.Mesh(new T.SphereGeometry(1.4 * s, 20, 12, 0, Math.PI * 2, 0, Math.PI / 1.8), candy[Math.floor(rnd() * 5)]), 0, 0, 0); gum.scale.y = 1.2;
      }
    } else if (theme === 'desert') {
      put(new T.Mesh(new T.CapsuleGeometry(0.55 * s, 3.6 * s, 6, 12), cactusM), 0, 2.4 * s, 0);
      for (const a of [-1, 1]) if (rnd() < 0.7) {
        put(new T.Mesh(new T.CapsuleGeometry(0.35 * s, 1.0 * s, 6, 10), cactusM), a * 0.9 * s, 2.2 * s, 0).rotation.z = a * Math.PI / 2;
        put(new T.Mesh(new T.CapsuleGeometry(0.35 * s, 1.2 * s, 6, 10), cactusM), a * 1.45 * s, 2.9 * s, 0);
      }
    } else if (theme === 'space') {
      for (let q = 0; q < 3; q++) { const c = put(new T.Mesh(new T.OctahedronGeometry((1 + rnd()) * s, 0), crystalM), (rnd() - 0.5) * 2 * s, 1.4 * s, (rnd() - 0.5) * 2 * s); c.scale.y = 2 + rnd() * 1.5; c.rotation.z = (rnd() - 0.5) * 0.6; }
    } else {
      put(new T.Mesh(new T.CylinderGeometry(0.35, 0.5, 2.4 * s, 8), trunkM), 0, 1.2 * s, 0);
      for (let q = 0; q < 3; q++) put(new T.Mesh(new T.SphereGeometry((1.6 + rnd() * 0.6) * s, 16, 12), leafM), (rnd() - 0.5) * 1.6 * s, (3.2 + q * 0.8) * s, (rnd() - 0.5) * 1.6 * s);
    }
    g.position.set(x, 0, z); g.rotation.y = rnd() * 6.28; group.add(g);
  }
}

/** Best lap per track, kept on this TV (owner, Phase 8b). Pass this race's best lap; get the record back. */
const REC_KEY = 'fj_kart_best';
export function bestLapRecord(track: TrackId, cand: { t: number; name: string } | null): { best: { t: number; name: string } | null; isNew: boolean } {
  let all: Record<string, { t: number; name: string }> = {};
  try { all = JSON.parse(localStorage.getItem(REC_KEY) || '{}') || {}; } catch { /* private mode or bad data */ }
  const old = all[track] && typeof all[track].t === 'number' ? all[track] : null;
  if (cand && (!old || cand.t < old.t)) {
    all[track] = { t: Math.round(cand.t * 100) / 100, name: cand.name.slice(0, 24) };
    try { localStorage.setItem(REC_KEY, JSON.stringify(all)); } catch { /* private mode */ }
    return { best: all[track], isNew: true };
  }
  return { best: old, isNew: false };
}
