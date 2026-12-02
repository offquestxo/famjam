// PartyKart items. Five kinds (HANDOFF.md section 5); the trap, the bonk and the ink
// are re-skinned per track. Art: slot `kart.item.{track}.{kind}`; the emoji is the placeholder.
import type { TrackId } from './track.ts';

// Phase 8a (owner approved): Honk, Bubble, Bumper, Spring, Triple boost and Rocket ride join the five.
export type ItemKind = 'boost' | 'banana' | 'bonk' | 'shield' | 'ink' | 'boost3' | 'honk' | 'bubble' | 'bumper' | 'spring' | 'rocket';
export const ITEM_KINDS: ItemKind[] = ['boost', 'banana', 'bonk', 'shield', 'ink', 'boost3', 'honk', 'bubble', 'bumper', 'spring', 'rocket'];
/** Uses per pick-up (Triple boost fires three times). */
export const ITEM_CHARGES: Partial<Record<ItemKind, number>> = { boost3: 3 };

export interface ItemSkin { name: string; emoji: string }

export const ITEM_SKINS: Record<TrackId, Record<ItemKind, ItemSkin>> = {
  meadow: {
    boost: { name: 'Boost', emoji: '🚀' },
    banana: { name: 'Banana peel', emoji: '🍌' },
    bonk: { name: 'Acorn bonk', emoji: '🌰' },
    shield: { name: 'Shield', emoji: '🛡️' },
    ink: { name: 'Ink', emoji: '🫐' },
    boost3: { name: 'Triple boost', emoji: '⏩' },
    honk: { name: 'Goose honk', emoji: '📯' },
    bubble: { name: 'Dandelion puff', emoji: '🫧' },
    bumper: { name: 'Mushroom bumper', emoji: '🍄' },
    spring: { name: 'Spring', emoji: '🎈' },
    rocket: { name: 'Rocket ride', emoji: '☄️' },
  },
  beach: {
    boost: { name: 'Boost', emoji: '🚀' },
    banana: { name: 'Coconut', emoji: '🥥' },
    bonk: { name: 'Crab pinch', emoji: '🦀' },
    shield: { name: 'Shield', emoji: '🛡️' },
    ink: { name: 'Squid ink', emoji: '🦑' },
    boost3: { name: 'Triple wave', emoji: '⏩' },
    honk: { name: 'Conch honk', emoji: '📯' },
    bubble: { name: 'Sea bubble', emoji: '🫧' },
    bumper: { name: 'Beach ball bumper', emoji: '🏐' },
    spring: { name: 'Spring', emoji: '🎈' },
    rocket: { name: 'Rocket ride', emoji: '☄️' },
  },
  // Phase 8b: trap, bonk and ink names approved by the owner; the rest are DRAFT.
  snow: {
    boost: { name: 'Boost', emoji: '🚀' },
    banana: { name: 'Ice slick', emoji: '🧊' },
    bonk: { name: 'Snowball bonk', emoji: '❄️' },
    shield: { name: 'Shield', emoji: '🛡️' },
    ink: { name: 'Frost', emoji: '🌫️' },
    boost3: { name: 'Triple boost', emoji: '⏩' },
    honk: { name: 'Snow horn', emoji: '📯' },
    bubble: { name: 'Snow globe', emoji: '🫧' },
    bumper: { name: 'Snowman bumper', emoji: '⛄' },
    spring: { name: 'Spring', emoji: '🎈' },
    rocket: { name: 'Rocket ride', emoji: '☄️' },
  },
  candy: {
    boost: { name: 'Sugar rush', emoji: '🚀' },
    banana: { name: 'Gum blob', emoji: '🍬' },
    bonk: { name: 'Gumdrop bonk', emoji: '🍡' },
    shield: { name: 'Shield', emoji: '🛡️' },
    ink: { name: 'Chocolate splat', emoji: '🍫' },
    boost3: { name: 'Triple sugar rush', emoji: '⏩' },
    honk: { name: 'Kazoo honk', emoji: '🎺' },
    bubble: { name: 'Bubblegum bubble', emoji: '🫧' },
    bumper: { name: 'Lollipop bumper', emoji: '🍭' },
    spring: { name: 'Spring', emoji: '🎈' },
    rocket: { name: 'Rocket ride', emoji: '☄️' },
  },
  desert: {
    boost: { name: 'Boost', emoji: '🚀' },
    banana: { name: 'Tumbleweed', emoji: '🌾' },
    bonk: { name: 'Cactus bonk', emoji: '🌵' },
    shield: { name: 'Shield', emoji: '🛡️' },
    ink: { name: 'Sand cloud', emoji: '🌪️' },
    boost3: { name: 'Triple boost', emoji: '⏩' },
    honk: { name: 'Camel honk', emoji: '📯' },
    bubble: { name: 'Dust bubble', emoji: '🫧' },
    bumper: { name: 'Boulder bumper', emoji: '🪨' },
    spring: { name: 'Spring', emoji: '🎈' },
    rocket: { name: 'Rocket ride', emoji: '☄️' },
  },
  space: {
    boost: { name: 'Thruster', emoji: '🚀' },
    banana: { name: 'Space goo', emoji: '🟢' },
    bonk: { name: 'Meteor bonk', emoji: '🌑' },
    shield: { name: 'Force field', emoji: '🛡️' },
    ink: { name: 'Nebula', emoji: '🌌' },
    boost3: { name: 'Triple thrust', emoji: '⏩' },
    honk: { name: 'Space horn', emoji: '📡' },
    bubble: { name: 'Moon bubble', emoji: '🫧' },
    bumper: { name: 'Planet bumper', emoji: '🪐' },
    spring: { name: 'Moon spring', emoji: '🎈' },
    rocket: { name: 'Rocket ride', emoji: '☄️' },
  },
};

export const skin = (track: TrackId, kind: ItemKind) => ITEM_SKINS[track][kind];
export const itemArtKey = (track: TrackId, kind: ItemKind) => `kart.item.${track}.${kind}`;

// Odds by position. Leaders mostly get defensive and mischief items; the back of the pack gets
// the ones that catch you up. Weights blend linearly from front (1st) to back (last); the Rocket
// ride only reaches the back third of the field (owner, Phase 8a: comeback items).
const FRONT: Record<ItemKind, number> = { boost: 10, banana: 28, bonk: 6, shield: 20, ink: 0, boost3: 0, honk: 12, bubble: 12, bumper: 12, spring: 0, rocket: 0 };
const BACK: Record<ItemKind, number> = { boost: 10, banana: 2, bonk: 18, shield: 4, ink: 10, boost3: 20, honk: 8, bubble: 4, bumper: 2, spring: 10, rocket: 14 };

export function itemWeights(place: number, racers: number): Record<ItemKind, number> {
  const f = racers > 1 ? (place - 1) / (racers - 1) : 0;
  const w = {} as Record<ItemKind, number>;
  for (const k of ITEM_KINDS) w[k] = FRONT[k] + (BACK[k] - FRONT[k]) * f;
  w.rocket = f >= 0.6 ? BACK.rocket * (f - 0.6) / 0.4 : 0;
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
