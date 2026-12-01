// PartyKart items. Five kinds (HANDOFF.md section 5); the trap, the bonk and the ink
// are re-skinned per track. Art: slot `kart.item.{track}.{kind}`; the emoji is the placeholder.
import type { TrackId } from './track.ts';

export type ItemKind = 'boost' | 'banana' | 'bonk' | 'shield' | 'ink';
export const ITEM_KINDS: ItemKind[] = ['boost', 'banana', 'bonk', 'shield', 'ink'];

export interface ItemSkin { name: string; emoji: string }

export const ITEM_SKINS: Record<TrackId, Record<ItemKind, ItemSkin>> = {
  meadow: {
    boost: { name: 'Boost', emoji: '🚀' },
    banana: { name: 'Banana peel', emoji: '🍌' },
    bonk: { name: 'Acorn bonk', emoji: '🌰' },
    shield: { name: 'Shield', emoji: '🛡️' },
    ink: { name: 'Ink', emoji: '🫐' },
  },
  beach: {
    boost: { name: 'Boost', emoji: '🚀' },
    banana: { name: 'Coconut', emoji: '🥥' },
    bonk: { name: 'Crab pinch', emoji: '🦀' },
    shield: { name: 'Shield', emoji: '🛡️' },
    ink: { name: 'Squid ink', emoji: '🦑' },
  },
};

export const skin = (track: TrackId, kind: ItemKind) => ITEM_SKINS[track][kind];
export const itemArtKey = (track: TrackId, kind: ItemKind) => `kart.item.${track}.${kind}`;

// Odds by position. Leaders mostly get defensive items; the back of the pack gets
// the ones that catch you up. Weights blend linearly from front (1st) to back (last).
const FRONT: Record<ItemKind, number> = { banana: 45, shield: 30, boost: 15, bonk: 10, ink: 0 };
const BACK: Record<ItemKind, number> = { banana: 5, shield: 10, boost: 35, bonk: 30, ink: 20 };

export function itemWeights(place: number, racers: number): Record<ItemKind, number> {
  const f = racers > 1 ? (place - 1) / (racers - 1) : 0;
  const w = {} as Record<ItemKind, number>;
  for (const k of ITEM_KINDS) w[k] = FRONT[k] + (BACK[k] - FRONT[k]) * f;
  return w;
}

/** Pick an item for `place` of `racers`, given a random number r in [0, 1). */
export function rollItem(place: number, racers: number, r: number): ItemKind {
  const w = itemWeights(place, racers);
  const total = ITEM_KINDS.reduce((a, k) => a + w[k], 0);
  let x = r * total;
  for (const k of ITEM_KINDS) { x -= w[k]; if (x < 0) return k; }
  return 'boost';
}
