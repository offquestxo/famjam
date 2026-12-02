// Kart bodies (owner approved, Phase 8b). The driver is the player's avatar and the kart keeps the
// avatar colour; the phone picks one of four bodies before the race. Every body's stats add up to
// the same total, so none is simply better. Two are open from the start; the third opens after 3
// finished races and the fourth after a first win, in any mode (kept on the phone, no accounts).
// Art: slot `kart.body.<id>`; the stand-in is a simple shape per body. Names are DRAFT.

export interface Body {
  id: number; name: string; emoji: string;
  /** 1..5 each; they always add up to STAT_TOTAL. */
  speed: number; handling: number; accel: number;
  /** How it opens: from the start, after `races` finished races, or after a first win. */
  unlock: { races?: number; wins?: number } | null;
  /** Stand-in shape on the TV. */ shape: 'buggy' | 'zippy' | 'drifter' | 'rocket';
}

export const STAT_TOTAL = 9;
export const BODIES: Body[] = [
  { id: 1, name: 'Buggy', emoji: '🚙', speed: 3, handling: 3, accel: 3, unlock: null, shape: 'buggy' },
  { id: 2, name: 'Zippy', emoji: '🛵', speed: 2, handling: 3, accel: 4, unlock: null, shape: 'zippy' },
  { id: 3, name: 'Drifter', emoji: '🏎️', speed: 3, handling: 4, accel: 2, unlock: { races: 3 }, shape: 'drifter' },
  { id: 4, name: 'Rocket', emoji: '🚀', speed: 4, handling: 2, accel: 3, unlock: { wins: 1 }, shape: 'rocket' },
];

export const bodyOf = (id: unknown): Body => BODIES.find(b => b.id === Number(id)) || BODIES[0];
export const bodyArtKey = (id: number) => `kart.body.${id}`;

/** Multipliers on top speed, acceleration and turning (and drift charge) for a body. */
export function bodyStats(id: number) {
  const b = bodyOf(id);
  return { vmax: 1 + (b.speed - 3) * 0.025, acc: 1 + (b.accel - 3) * 0.12, turn: 1 + (b.handling - 3) * 0.1 };
}

/** Which bodies a phone has opened, from what it has kept: finished races and wins. */
export function unlockedBodies(p: { races?: number; wins?: number }): number[] {
  const races = Number(p.races) || 0, wins = Number(p.wins) || 0;
  return BODIES.filter(b => !b.unlock || (b.unlock.races != null && races >= b.unlock.races) || (b.unlock.wins != null && wins >= b.unlock.wins)).map(b => b.id);
}
