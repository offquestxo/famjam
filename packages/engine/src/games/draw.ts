// Drawing-kit strokes, shared by Sketch & Guess, Bible Sketch and Doodle Duel.
// Coordinates are 0..1. kinds: pen (default), erase, line/rect/oval (two corners), stk (sticker:
// p = centre, w = size in % of the canvas, key = sticker art slot).

export type StrokeKind = 'pen' | 'erase' | 'line' | 'rect' | 'oval' | 'stk';
export interface Stroke { id: string; c: string; w: number; p: [number, number][]; k?: StrokeKind; key?: string }

const KINDS: StrokeKind[] = ['pen', 'erase', 'line', 'rect', 'oval', 'stk'];
const STICKER = /^sticker\.(family|bible)\.[a-z0-9-]{1,24}$/;
const COLOR = /^#[0-9a-fA-F]{3,8}$/;
/** Points in one message (a live segment or a whole stroke). */
export const MAX_SEG_POINTS = 200;

const num = (v: unknown) => { const n = Number(v); return Number.isFinite(n) ? Math.min(1, Math.max(0, n)) : 0; };

/** A stroke from a phone, checked and trimmed, or null if it isn't one. */
export function cleanStroke(raw: any, maxPoints = MAX_SEG_POINTS): Stroke | null {
  if (!raw || !Array.isArray(raw.p) || !raw.p.length || raw.p.length > maxPoints) return null;
  const k: StrokeKind = KINDS.includes(raw.k) ? raw.k : 'pen';
  const p = raw.p.map((pt: any) => [num(pt && pt[0]), num(pt && pt[1])] as [number, number]);
  if ((k === 'line' || k === 'rect' || k === 'oval') && p.length !== 2) return null;
  if (k === 'stk' && (p.length !== 1 || !STICKER.test(String(raw.key || '')))) return null;
  const s: Stroke = {
    id: String(raw.id || '').slice(0, 20),
    c: COLOR.test(String(raw.c || '')) ? String(raw.c) : '#000',
    w: Math.min(40, Math.max(1, Number(raw.w) || 4)),
    p,
  };
  if (k !== 'pen') s.k = k;
  if (k === 'stk') s.key = String(raw.key);
  return s;
}

/** A whole drawing (Doodle Duel submits one), within total stroke and point caps. */
export function cleanDrawing(raw: unknown, maxStrokes = 2000, maxPoints = 60000): Stroke[] | null {
  if (!Array.isArray(raw) || raw.length > maxStrokes) return null;
  const out: Stroke[] = [];
  let pts = 0;
  for (const r of raw) {
    const s = cleanStroke(r, 5000);
    if (!s) continue;
    pts += s.p.length;
    if (pts > maxPoints) return null;
    out.push(s);
  }
  return out;
}
