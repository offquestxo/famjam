// Brand colours (owner, Phase 6b). Ette's bow tie is coral at home (lobby, menus) and takes the game's
// colour in a game. Art is drawn with a coral tie; tieRecolor() repaints it per game.
//
// Hex values are DRAFT picks for the colour names the owner gave; the owner can retune any of them here.

/** Ette's home colour: lobby, menus, loading. Replaces the lobby gold. */
export const ETTE_CORAL = '#F4533F';

/** Per-game bow-tie colours. */
export const GAME_COLORS = {
  trivia: '#2F7BEA',      // blue
  mysteryBox: '#8B5CF6',  // purple
  doodle: '#EC4899',      // pink
  sketch: '#14B8A6',      // teal
  mostLikely: '#F97316',  // orange
  guesstimate: '#22C55E', // green
  partyKart: '#DC2626',   // red
  timeline: '#F5BF12',    // spark yellow (owner, Phase 7e)
  swap: '#D63A8C',        // magenta (owner, after Phase 7): the Swap power-up
} as const;

/**
 * Tie colour by game key. Games not in the owner's list take the colour of the family game with the
 * same mechanic. Bible Timeline is spark yellow (owner, Phase 7e). Swap (the power-up) is magenta (owner).
 */
export const GAME_TIE: Record<string, string> = {
  'family-trivia': GAME_COLORS.trivia, 'bible-trivia': GAME_COLORS.trivia, 'finish-verse': GAME_COLORS.trivia, 'who-said-it': GAME_COLORS.trivia,
  'mystery-box': GAME_COLORS.mysteryBox, 'spot-the-real-one': GAME_COLORS.mysteryBox,
  'doodle-duel': GAME_COLORS.doodle,
  'sketch-guess': GAME_COLORS.sketch, 'bible-sketch': GAME_COLORS.sketch,
  'most-likely': GAME_COLORS.mostLikely,
  guesstimate: GAME_COLORS.guesstimate,
  'party-kart': GAME_COLORS.partyKart,
  'bible-timeline': GAME_COLORS.timeline,
  swap: GAME_COLORS.swap, // the Swap power-up moment
};

/** The bow-tie colour for a game, or coral outside a game. */
export const tieColor = (gameKey?: string | null) => (gameKey && GAME_TIE[gameKey]) || ETTE_CORAL;

// ─── Recolouring the tie ────────────────────────────────────────────────────────────────────

type HSL = [number, number, number];
export function hexToRgb(hex: string): [number, number, number] {
  const n = parseInt(hex.replace('#', ''), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
export function rgbToHsl(r: number, g: number, b: number): HSL {
  r /= 255; g /= 255; b /= 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b), l = (max + min) / 2, d = max - min;
  if (!d) return [0, 0, l];
  const s = d / (1 - Math.abs(2 * l - 1));
  const h = max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h * 60, s, l];
}
export function hslToRgb(h: number, s: number, l: number): [number, number, number] {
  const c = (1 - Math.abs(2 * l - 1)) * s, x = c * (1 - Math.abs(((h / 60) % 2) - 1)), m = l - c / 2;
  const [r, g, b] = h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x] : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x];
  return [Math.round((r + m) * 255), Math.round((g + m) * 255), Math.round((b + m) * 255)];
}
const clamp = (v: number) => Math.max(0, Math.min(1, v));

/** How close a pixel must be to coral to count as tie: hue within ±12°, saturated, not black or white. */
export const TIE_MATCH = { hue: 12, minSat: 0.5, minL: 0.18, maxL: 0.88 };

/**
 * Repaint coral pixels (the tie) in `to`, keeping the artist's shading: hue becomes the target's,
 * saturation and lightness move by the same amount coral differs from the target. Everything else
 * (fur, outline, eyes) is untouched. RGBA pixels, changed in place; returns how many changed.
 */
export function tieRecolor(px: Uint8ClampedArray | number[], to: string, from = ETTE_CORAL): number {
  const [fh, fs, fl] = rgbToHsl(...hexToRgb(from));
  const [th, ts, tl] = rgbToHsl(...hexToRgb(to));
  if (to.toLowerCase() === from.toLowerCase()) return 0;
  let n = 0;
  for (let i = 0; i < px.length; i += 4) {
    if (px[i + 3] < 8) continue;
    const [h, s, l] = rgbToHsl(px[i], px[i + 1], px[i + 2]);
    const dh = Math.min(Math.abs(h - fh), 360 - Math.abs(h - fh));
    if (dh > TIE_MATCH.hue || s < TIE_MATCH.minSat || l < TIE_MATCH.minL || l > TIE_MATCH.maxL) continue;
    const [r, g, b] = hslToRgb(th, clamp(s * (ts / fs)), clamp(l + (tl - fl)));
    px[i] = r; px[i + 1] = g; px[i + 2] = b; n++;
  }
  return n;
}
