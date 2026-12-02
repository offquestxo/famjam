// Helpers shared by the game engines. Randomness always comes from the room's
// seeded RNG (passed in), never Math.random, so a game is reproducible from its state.
import type { Served } from '@famjam/content';
import type { Age, Player, PlayerSub } from './types.ts';

export type Rng = () => number;

/** mulberry32: tiny, fast, good enough for shuffling. State is one uint32. */
export function nextRandom(seed: number): [number, number] {
  let t = (seed + 0x6d2b79f5) >>> 0;
  const next = t;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return [((t ^ (t >>> 14)) >>> 0) / 4294967296, next];
}

export function shuffle<T>(arr: readonly T[], rng: Rng): T[] {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

/** n random items; repeats (in a new order) only if the pool is too small. */
export function sample<T>(arr: readonly T[], n: number, rng: Rng): T[] {
  let out: T[] = [];
  while (out.length < n && arr.length) out = out.concat(shuffle(arr, rng));
  return out.slice(0, n);
}

export function norm(s: unknown): string {
  return String(s || '').toLowerCase().replace(/[’']/g, '').replace(/[^a-z0-9 ]+/g, ' ')
    .replace(/\b(a|an|the)\b/g, ' ').replace(/\s+/g, ' ').trim();
}

/** Levenshtein distance (letters added, removed or changed). */
export function editDistance(a: string, b: string): number {
  if (a === b) return 0;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = cur;
  }
  return prev[b.length];
}
/** Typos a guess may have and still count (owner, Phase 6): none up to 3 letters, 1 for 4-7, 2 for 8+. */
export const typoAllowance = (len: number) => (len <= 3 ? 0 : len <= 7 ? 1 : 2);

export const TIER_OF_AGE: Record<Age, 'easy' | 'medium' | 'hard'> = { kid: 'easy', teen: 'medium', adult: 'hard' };
export const TIER_LABEL: Record<string, string> = { easy: 'Kids', medium: 'Teens', hard: 'Adults' };

export function sub(p: Player): PlayerSub { return { id: p.id, name: p.name, avatar: p.avatar, emoji: p.emoji, color: p.color }; }

/** Count of entries in a plain-object map. */
export const size = (o: object) => Object.keys(o).length;

/**
 * No-repeat picker. Takes n items from the packs that are on, unseen ones first. When the
 * pool runs out, its ids leave the seen list (it starts over) and the rest is filled without
 * repeating inside this pick where the pool allows. Returns the picks and the new seen list.
 */
export function drawItems<T extends Pick<Served<unknown>, 'id' | 'pack'>>(
  items: readonly T[], n: number, packsOff: readonly string[], seenList: readonly string[], rng: Rng,
): { picked: T[]; seen: string[] } {
  let pool = items.filter(x => !packsOff.includes(x.pack));
  if (!pool.length) pool = items.slice(); // the room refuses to start with every pack off; never serve nothing
  if (!pool.length || n <= 0) return { picked: [], seen: seenList.slice() };
  const seen = new Set(seenList);
  let picked = shuffle(pool.filter(x => !seen.has(x.id)), rng).slice(0, n);
  let kept = seenList.slice();
  if (picked.length < n) {
    const ids = new Set(pool.map(x => x.id));
    kept = kept.filter(id => !ids.has(id));
    let rest = pool.filter(x => !picked.includes(x));
    while (picked.length < n) {
      picked = picked.concat(shuffle(rest.length ? rest : pool, rng).slice(0, n - picked.length));
      rest = [];
    }
  }
  const ids = picked.map(x => x.id);
  return { picked, seen: [...kept.filter(id => !ids.includes(id)), ...ids] };
}

/**
 * Divine-name placeholder for our own content and our edited default Bible text (HANDOFF.md):
 * {DIVINE_NAME} becomes the host's choice, Jehovah or Yahweh. Published verse text (the `verse`
 * and `quote` fields: ASV, KJV, WEB) is never touched.
 */
export const DIVINE_TOKEN = '{DIVINE_NAME}';
const PUBLISHED = new Set(['verse', 'quote']);
function fillFE<T>(x: T, name: string): T {
  if (!x || typeof x !== 'object' || !('FE' in (x as object))) return x;
  return { ...x, FE: fillDivine((x as unknown as { FE: unknown }).FE, name) } as T;
}
export function fillDivine<T>(v: T, name: string): T {
  if (typeof v === 'string') return (v.includes(DIVINE_TOKEN) ? v.split(DIVINE_TOKEN).join(name) : v) as T;
  if (Array.isArray(v)) return v.map(x => fillDivine(x, name)) as T;
  // Published Bible text (verse, quote) is never changed; only the Family Edition (FE) may hold the placeholder.
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, PUBLISHED.has(k) ? fillFE(x, name) : fillDivine(x, name)])) as T;
  return v;
}
