// Track geometry, shared by the race sim (TV), the 3D view (TV) and the mini-map (phones).
// A track is a closed Catmull-Rom curve through control points on the ground (x, z),
// resampled to N points evenly spaced by distance. Everything else is placed by
// fraction of a lap (u, 0..1) and a lateral offset from the centre line (metres,
// positive = the driver's right).

export type TrackId = 'meadow' | 'beach';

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
}

export interface Track extends TrackDef {
  N: number;
  /** Lap length, metres. */
  L: number;
  /** Centre line samples: position, unit tangent, signed curvature (1/m). */
  x: number[]; z: number[]; tx: number[]; tz: number[]; k: number[];
}

export interface Pose { x: number; z: number; tx: number; tz: number; nx: number; nz: number; k: number }

/** Road width, metres (from the approved mockup). */
export const ROAD_W = 14;
/** Curb outer edge: past this the kart is on grass and slows down. */
export const CURB = ROAD_W / 2 + 1.3;
/** Rails (owner, Phase 8a): visible, about 1 m past the curb. Karts slide along them. */
export const WALL = CURB + 1.0;
export const BOX_LANES = [-4.5, 0, 4.5];
export const PAD_HALF = 2.5;

export const TRACK_DEFS: Record<TrackId, TrackDef> = {
  meadow: {
    id: 'meadow', name: 'Meadow Loop',
    ctrl: [[0, -70], [60, -78], [118, -52], [128, 0], [96, 40], [40, 30], [8, 62], [-40, 82], [-102, 64], [-124, 8], [-96, -44], [-48, -70]],
    boxes: [0.3, 0.62], pads: [0.14, 0.82], ramps: [0.47],
  },
  beach: {
    id: 'beach', name: 'Coconut Cove',
    ctrl: [[0, -76], [58, -83], [110, -58], [126, -6], [112, 36], [120, 80], [80, 104], [22, 82], [-23, 97], [-83, 81], [-115, 32], [-101, -22], [-56, -63]],
    boxes: [0.28, 0.66], pads: [0.18, 0.8], ramps: [0.5],
  },
};
export const TRACK_IDS = Object.keys(TRACK_DEFS) as TrackId[];

const cr = (p0: number, p1: number, p2: number, p3: number, t: number) =>
  0.5 * (2 * p1 + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t + (-p0 + 3 * p1 - 3 * p2 + p3) * t * t * t);

export function buildTrack(def: TrackDef, N = 600): Track {
  const c = def.ctrl, n = c.length, SUB = 60;
  // Dense samples along the closed spline, with running distance.
  const dx: number[] = [], dz: number[] = [], dist: number[] = [0];
  for (let i = 0; i < n; i++) {
    const p0 = c[(i - 1 + n) % n], p1 = c[i], p2 = c[(i + 1) % n], p3 = c[(i + 2) % n];
    for (let j = 0; j < SUB; j++) {
      const t = j / SUB;
      dx.push(cr(p0[0], p1[0], p2[0], p3[0], t)); dz.push(cr(p0[1], p1[1], p2[1], p3[1], t));
    }
  }
  const M = dx.length;
  for (let i = 1; i <= M; i++) dist.push(dist[i - 1] + Math.hypot(dx[i % M] - dx[i - 1], dz[i % M] - dz[i - 1]));
  const L = dist[M];
  // Resample evenly by distance.
  const x: number[] = [], z: number[] = [];
  for (let i = 0, j = 0; i < N; i++) {
    const want = (i / N) * L;
    while (dist[j + 1] < want) j++;
    const f = (want - dist[j]) / (dist[j + 1] - dist[j] || 1);
    x.push(dx[j] + (dx[(j + 1) % M] - dx[j]) * f); z.push(dz[j] + (dz[(j + 1) % M] - dz[j]) * f);
  }
  const tx: number[] = [], tz: number[] = [], ang: number[] = [];
  for (let i = 0; i < N; i++) {
    const a = (i - 1 + N) % N, b = (i + 1) % N;
    const ex = x[b] - x[a], ez = z[b] - z[a], m = Math.hypot(ex, ez) || 1;
    tx.push(ex / m); tz.push(ez / m); ang.push(Math.atan2(ez, ex));
  }
  const ds = L / N, k: number[] = [];
  for (let i = 0; i < N; i++) {
    let da = ang[(i + 1) % N] - ang[(i - 1 + N) % N];
    while (da > Math.PI) da -= 2 * Math.PI; while (da < -Math.PI) da += 2 * Math.PI;
    k.push(da / (2 * ds));
  }
  // Light smoothing so CPU steering and the kart "pull" in corners are not jittery.
  const ks = k.map((_, i) => (k[(i - 2 + N) % N] + k[(i - 1 + N) % N] + k[i] + k[(i + 1) % N] + k[(i + 2) % N]) / 5);
  return { ...def, N, L, x, z, tx, tz, k: ks };
}

const cache = new Map<TrackId, Track>();
export function getTrack(id: TrackId): Track {
  let t = cache.get(id);
  if (!t) { t = buildTrack(TRACK_DEFS[id]); cache.set(id, t); }
  return t;
}

/** Position and frame at distance s (any value; wraps) and lateral offset d. */
export function pose(tr: Track, s: number, d = 0): Pose {
  const f = ((((s / tr.L) % 1) + 1) % 1) * tr.N;
  const i = Math.floor(f) % tr.N, j = (i + 1) % tr.N, w = f - Math.floor(f);
  let tx = tr.tx[i] + (tr.tx[j] - tr.tx[i]) * w, tz = tr.tz[i] + (tr.tz[j] - tr.tz[i]) * w;
  const m = Math.hypot(tx, tz) || 1; tx /= m; tz /= m;
  // Normal = tangent turned +90° in (x, z): with y up and the camera above, that is the driver's right.
  const nx = -tz, nz = tx;
  const x = tr.x[i] + (tr.x[j] - tr.x[i]) * w + nx * d, z = tr.z[i] + (tr.z[j] - tr.z[i]) * w + nz * d;
  return { x, z, tx, tz, nx, nz, k: tr.k[i] + (tr.k[j] - tr.k[i]) * w };
}

/** Signed distance from a to b along the loop, in (-L/2, L/2]. */
export function gap(tr: Track, a: number, b: number): number {
  let g = (b - a) % tr.L;
  if (g > tr.L / 2) g -= tr.L; else if (g <= -tr.L / 2) g += tr.L;
  return g;
}

/** Bounding box of the centre line (for the whole-track camera and the phone mini-map). */
export function bounds(tr: Track) {
  return { minX: Math.min(...tr.x), maxX: Math.max(...tr.x), minZ: Math.min(...tr.z), maxZ: Math.max(...tr.z) };
}

/** The centre line thinned to `n` points, rounded to 0.1 m: small enough to send or embed for a mini-map. */
export function outline(tr: Track, n = 120): [number, number][] {
  const out: [number, number][] = [];
  for (let i = 0; i < n; i++) { const j = Math.floor((i / n) * tr.N); out.push([Math.round(tr.x[j] * 10) / 10, Math.round(tr.z[j] * 10) / 10]); }
  return out;
}
