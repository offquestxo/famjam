// Track geometry, shared by the race sim (TV), the 3D view (TV) and the mini-map (phones).
// A track is a closed Catmull-Rom curve through control points on the ground (x, z),
// resampled to N points evenly spaced by distance. Everything else is placed by
// fraction of a lap (u, 0..1) and a lateral offset from the centre line (metres,
// positive = the driver's right).

export type TrackId = 'meadow' | 'beach' | 'snow' | 'candy' | 'desert' | 'space';

/** Phase 8b surfaces: ice is slippery (the kart keeps sliding), sand is slow. */
export type Surface = 'ice' | 'sand';
export interface Patch { u0: number; u1: number; d0: number; d1: number; kind: Surface }
/** A moving obstacle that rolls or scuttles across the road at u: d = amp * sin(2π t / period + phase). */
export interface Mover { u: number; kind: 'gumdrop' | 'crab'; amp: number; period: number; phase: number }
/** A shortcut: a narrower side road that leaves the track at u `from` on `side` (1 = right) and rejoins at `to`,
 *  as a smooth curve that leaves and joins along the road (`bend` = how far it keeps the road's heading, × the gap). */
export interface ShortcutDef { from: number; to: number; side: 1 | -1; bend?: number; ramps?: number[]; surface?: Surface }

export interface TrackDef {
  id: TrackId;
  name: string;
  /** Control points of the centre line, metres. */
  ctrl: [number, number][];
  /** Rows of item boxes (u); each row has a box in every lane of BOX_LANES. */
  boxes: number[];
  /** Boost pads (u), centred on the road. */
  pads: number[];
  /** Ramps (u), centred on the road. */
  ramps: number[];
  patches?: Patch[];
  movers?: Mover[];
  shortcut?: ShortcutDef;
  /** Space: jumps last longer. */
  lowGrav?: boolean;
}

/** A centre line, closed (a lap) or open (a shortcut). */
export interface Path {
  closed: boolean;
  N: number;
  /** Length, metres. */
  L: number;
  /** Centre line samples: position, unit tangent, signed curvature (1/m). */
  x: number[]; z: number[]; tx: number[]; tz: number[]; k: number[];
}
export interface Shortcut extends Path, ShortcutDef {
  /** Where it leaves and rejoins the main loop, metres along the lap. */
  sFrom: number; sTo: number;
}
export interface Track extends TrackDef, Path { sc: Shortcut | null }

export interface Pose { x: number; z: number; tx: number; tz: number; nx: number; nz: number; k: number }

/** Road width, metres (from the approved mockup). */
export const ROAD_W = 14;
/** Curb outer edge: past this the kart is on grass and slows down. */
export const CURB = ROAD_W / 2 + 1.3;
/** Rails (owner, Phase 8a): visible, about 1 m past the curb. Karts slide along them. */
export const WALL = CURB + 1.0;
export const BOX_LANES = [-4.5, 0, 4.5];
export const PAD_HALF = 2.5;
/** Shortcuts: half the road width and the rails (narrower than the main road); they branch off at the road edge. */
export const SC_HALF = 4, SC_WALL = 5.2, SC_EDGE = ROAD_W / 2;
/** Moving obstacles: radius. */
export const MOVER_R = 1.8;

// Phase 8b (owner approved): four new tracks, each with something of its own (Snow: ice patches; Desert:
// sand patches; Candy: rolling gumdrops; Space: low-gravity ramps and a shortcut), a shortcut on Meadow
// and a crab on Beach. Track names are DRAFT.
export const TRACK_DEFS: Record<TrackId, TrackDef> = {
  meadow: {
    id: 'meadow', name: 'Meadow Loop',
    ctrl: [[0, -70], [60, -78], [118, -52], [128, 0], [96, 40], [40, 30], [8, 62], [-40, 82], [-102, 64], [-124, 8], [-96, -44], [-48, -70]],
    boxes: [0.3, 0.62], pads: [0.14, 0.82], ramps: [0.47],
    shortcut: { from: 0.05, to: 0.33, side: 1, bend: 0.3 },
  },
  beach: {
    id: 'beach', name: 'Coconut Cove',
    ctrl: [[0, -76], [58, -83], [110, -58], [126, -6], [112, 36], [120, 80], [80, 104], [22, 82], [-23, 97], [-83, 81], [-115, 32], [-101, -22], [-56, -63]],
    boxes: [0.28, 0.66], pads: [0.18, 0.8], ramps: [0.5],
    movers: [{ u: 0.4, kind: 'crab', amp: 5, period: 4.2, phase: 0 }],
  },
  snow: {
    id: 'snow', name: 'Frosty Peaks',
    ctrl: [[0, -80], [70, -82], [122, -60], [134, -10], [108, 28], [66, 22], [36, 44], [36, 80], [-4, 102], [-60, 94], [-112, 62], [-128, 0], [-104, -50], [-56, -76]],
    boxes: [0.3, 0.7], pads: [0.1, 0.83], ramps: [0.56],
    patches: [
      { u0: 0.17, u1: 0.24, d0: -10, d1: 10, kind: 'ice' },
      { u0: 0.41, u1: 0.47, d0: -10, d1: 1, kind: 'ice' },
      { u0: 0.62, u1: 0.67, d0: -1, d1: 10, kind: 'ice' },
      { u0: 0.88, u1: 0.93, d0: -10, d1: 10, kind: 'ice' },
    ],
  },
  candy: {
    id: 'candy', name: 'Candy Lane',
    ctrl: [[0, -72], [54, -84], [100, -66], [122, -28], [100, 6], [118, 46], [96, 84], [48, 94], [16, 78], [-22, 92], [-70, 92], [-112, 58], [-106, 8], [-122, -36], [-84, -70], [-40, -72]],
    boxes: [0.3, 0.64], pads: [0.1, 0.86], ramps: [0.53],
    movers: [
      { u: 0.17, kind: 'gumdrop', amp: 5.5, period: 3.4, phase: 0 },
      { u: 0.43, kind: 'gumdrop', amp: 5.5, period: 3.0, phase: 2 },
      { u: 0.75, kind: 'gumdrop', amp: 5.5, period: 3.6, phase: 4 },
    ],
  },
  desert: {
    id: 'desert', name: 'Dusty Dunes',
    ctrl: [[0, -62], [80, -66], [130, -40], [138, 10], [110, 48], [50, 56], [0, 48], [-50, 60], [-112, 52], [-140, 10], [-126, -40], [-70, -64]],
    boxes: [0.3, 0.68], pads: [0.12, 0.8], ramps: [0.5],
    patches: [
      { u0: 0.18, u1: 0.25, d0: -10, d1: -1.5, kind: 'sand' },
      { u0: 0.38, u1: 0.45, d0: 1.5, d1: 10, kind: 'sand' },
      { u0: 0.58, u1: 0.64, d0: -3, d1: 3, kind: 'sand' },
      { u0: 0.86, u1: 0.93, d0: -10, d1: -1.5, kind: 'sand' },
    ],
  },
  space: {
    id: 'space', name: 'Star Loop',
    ctrl: [[0, -90], [60, -70], [112, -30], [120, 24], [84, 60], [30, 46], [-10, 76], [-62, 96], [-110, 64], [-118, 8], [-90, -50], [-44, -84]],
    boxes: [0.3, 0.86], pads: [0.12, 0.93], ramps: [0.22, 0.64],
    lowGrav: true,
    shortcut: { from: 0.48, to: 0.8, side: 1, bend: 0.3, ramps: [0.5] },
  },
};
export const TRACK_IDS = Object.keys(TRACK_DEFS) as TrackId[];

const crr = (p0: number, p1: number, p2: number, p3: number, t: number) =>
  0.5 * (2 * p1 + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t + (-p0 + 3 * p1 - 3 * p2 + p3) * t * t * t);

/** A Catmull-Rom curve through control points, resampled to N points evenly spaced by distance. */
export function buildPath(c: [number, number][], closed: boolean, N = 600): Path {
  const n = c.length, SUB = 60;
  const at = (i: number): [number, number] => {
    if (closed) return c[((i % n) + n) % n];
    if (i < 0) return [2 * c[0][0] - c[1][0], 2 * c[0][1] - c[1][1]];
    if (i >= n) return [2 * c[n - 1][0] - c[n - 2][0], 2 * c[n - 1][1] - c[n - 2][1]];
    return c[i];
  };
  // Dense samples along the spline, with running distance.
  const dx: number[] = [], dz: number[] = [], dist: number[] = [0];
  const segs = closed ? n : n - 1;
  for (let i = 0; i < segs; i++) {
    const p0 = at(i - 1), p1 = at(i), p2 = at(i + 1), p3 = at(i + 2);
    for (let j = 0; j < SUB; j++) {
      const t = j / SUB;
      dx.push(crr(p0[0], p1[0], p2[0], p3[0], t)); dz.push(crr(p0[1], p1[1], p2[1], p3[1], t));
    }
  }
  if (!closed) { dx.push(c[n - 1][0]); dz.push(c[n - 1][1]); }
  const M = dx.length, last = closed ? M : M - 1;
  for (let i = 1; i <= last; i++) dist.push(dist[i - 1] + Math.hypot(dx[i % M] - dx[i - 1], dz[i % M] - dz[i - 1]));
  const L = dist[last];
  // Resample evenly by distance (an open path keeps both end points).
  const x: number[] = [], z: number[] = [];
  for (let i = 0, j = 0; i < N; i++) {
    const want = closed ? (i / N) * L : (i / (N - 1)) * L;
    while (j < last - 1 && dist[j + 1] < want) j++;
    const f = Math.min(1, (want - dist[j]) / (dist[j + 1] - dist[j] || 1));
    x.push(dx[j] + (dx[(j + 1) % M] - dx[j]) * f); z.push(dz[j] + (dz[(j + 1) % M] - dz[j]) * f);
  }
  const idx = (i: number) => closed ? (i + N) % N : Math.max(0, Math.min(N - 1, i));
  const tx: number[] = [], tz: number[] = [], ang: number[] = [];
  for (let i = 0; i < N; i++) {
    const a = idx(i - 1), b = idx(i + 1);
    const ex = x[b] - x[a], ez = z[b] - z[a], m = Math.hypot(ex, ez) || 1;
    tx.push(ex / m); tz.push(ez / m); ang.push(Math.atan2(ez, ex));
  }
  const ds = closed ? L / N : L / (N - 1), k: number[] = [];
  for (let i = 0; i < N; i++) {
    const a = idx(i - 1), b = idx(i + 1);
    let da = ang[b] - ang[a];
    while (da > Math.PI) da -= 2 * Math.PI; while (da < -Math.PI) da += 2 * Math.PI;
    k.push(b === a ? 0 : da / ((b - a + (closed && b < a ? N : 0)) * ds));
  }
  // Light smoothing so CPU steering and the kart "pull" in corners are not jittery.
  const ks = k.map((_, i) => (k[idx(i - 2)] + k[idx(i - 1)] + k[i] + k[idx(i + 1)] + k[idx(i + 2)]) / 5);
  return { closed, N, L, x, z, tx, tz, k: ks };
}

export function buildTrack(def: TrackDef, N = 600): Track {
  const main = buildPath(def.ctrl, true, N);
  const tr: Track = { ...def, ...main, sc: null };
  const d = def.shortcut;
  if (d) {
    // A cubic from the road edge on `side`, leaving and joining along the road's heading.
    const a = pose(tr, d.from * tr.L, d.side * SC_EDGE), b = pose(tr, d.to * tr.L, d.side * SC_EDGE);
    const h = Math.hypot(b.x - a.x, b.z - a.z) * (d.bend ?? 0.45);
    const c1 = [a.x + a.tx * h, a.z + a.tz * h], c2 = [b.x - b.tx * h, b.z - b.tz * h];
    const ctrl: [number, number][] = [];
    for (let i = 0; i <= 40; i++) {
      const t = i / 40, m = 1 - t;
      ctrl.push([m * m * m * a.x + 3 * m * m * t * c1[0] + 3 * m * t * t * c2[0] + t * t * t * b.x,
        m * m * m * a.z + 3 * m * m * t * c1[1] + 3 * m * t * t * c2[1] + t * t * t * b.z]);
    }
    const p = buildPath(ctrl, false, 300);
    tr.sc = { ...d, ...p, sFrom: d.from * tr.L, sTo: d.to * tr.L };
  }
  return tr;
}

const cache = new Map<TrackId, Track>();
export function getTrack(id: TrackId): Track {
  let t = cache.get(id);
  if (!t) { t = buildTrack(TRACK_DEFS[id]); cache.set(id, t); }
  return t;
}

/** Position and frame at distance s and lateral offset d (a lap wraps; an open path stops at its ends). */
export function pose(tr: Path, s: number, d = 0): Pose {
  let i: number, j: number, w: number;
  if (tr.closed) {
    const f = ((((s / tr.L) % 1) + 1) % 1) * tr.N;
    i = Math.floor(f) % tr.N; j = (i + 1) % tr.N; w = f - Math.floor(f);
  } else {
    const f = Math.max(0, Math.min(1, s / tr.L)) * (tr.N - 1);
    i = Math.min(tr.N - 2, Math.floor(f)); j = i + 1; w = f - i;
  }
  let tx = tr.tx[i] + (tr.tx[j] - tr.tx[i]) * w, tz = tr.tz[i] + (tr.tz[j] - tr.tz[i]) * w;
  const m = Math.hypot(tx, tz) || 1; tx /= m; tz /= m;
  // Normal = tangent turned +90° in (x, z): with y up and the camera above, that is the driver's right.
  const nx = -tz, nz = tx;
  const x = tr.x[i] + (tr.x[j] - tr.x[i]) * w + nx * d, z = tr.z[i] + (tr.z[j] - tr.z[i]) * w + nz * d;
  return { x, z, tx, tz, nx, nz, k: tr.k[i] + (tr.k[j] - tr.k[i]) * w };
}

/** Signed distance from a to b along the loop, in (-L/2, L/2]. */
export function gap(tr: { L: number }, a: number, b: number): number {
  let g = (b - a) % tr.L;
  if (g > tr.L / 2) g -= tr.L; else if (g <= -tr.L / 2) g += tr.L;
  return g;
}

/** Bounding box of the centre line and any shortcut (for the whole-track camera and the phone mini-map). */
export function bounds(tr: Track) {
  const xs = tr.sc ? tr.x.concat(tr.sc.x) : tr.x, zs = tr.sc ? tr.z.concat(tr.sc.z) : tr.z;
  return { minX: Math.min(...xs), maxX: Math.max(...xs), minZ: Math.min(...zs), maxZ: Math.max(...zs) };
}

/** Surface under a point of the main loop (s, d), if any. */
export function surfaceAt(tr: Track, s: number, d: number): Surface | null {
  if (!tr.patches) return null;
  const u = ((((s / tr.L) % 1) + 1) % 1);
  for (const p of tr.patches) if (u >= p.u0 && u <= p.u1 && d >= p.d0 && d <= p.d1) return p.kind;
  return null;
}
/** Lateral offset of a moving obstacle at race time t. */
export const moverD = (m: Mover, t: number) => m.amp * Math.sin((2 * Math.PI * t) / m.period + m.phase);

/** The centre line thinned to `n` points, rounded to 0.1 m: small enough to send or embed for a mini-map. */
export function outline(tr: Path, n = 120): [number, number][] {
  const out: [number, number][] = [];
  for (let i = 0; i < n; i++) { const j = Math.floor((i / (tr.closed ? n : n - 1)) * (tr.closed ? tr.N : tr.N - 1)); out.push([Math.round(tr.x[j] * 10) / 10, Math.round(tr.z[j] * 10) / 10]); }
  return out;
}
