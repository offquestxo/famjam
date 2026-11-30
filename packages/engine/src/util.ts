// Helpers shared by the game engines. Randomness always comes from the room's
// seeded RNG (passed in), never Math.random, so a game is reproducible from its state.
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

export const TIER_OF_AGE: Record<Age, 'easy' | 'medium' | 'hard'> = { kid: 'easy', teen: 'medium', adult: 'hard' };
export const TIER_LABEL: Record<string, string> = { easy: 'Kids', medium: 'Teens', hard: 'Adults' };

export function sub(p: Player): PlayerSub { return { id: p.id, name: p.name, emoji: p.emoji, color: p.color }; }

/** Count of entries in a plain-object map. */
export const size = (o: object) => Object.keys(o).length;
