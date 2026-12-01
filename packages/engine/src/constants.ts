// Small shared constants, importable by the apps without pulling in the engine or content
// (import from '@famjam/engine/constants').
import type { CustomKind, Settings } from './types.ts';

/** Avatar slots: 16 animal friends (owner design). Art comes from the owner as avatar.01–16; until
 * then each slot shows its fallback glyph. Names and colors are in the same order. */
export const AVATAR_GLYPHS = ['🐻', '🐧', '🦊', '🐰', '🐶', '🦒', '🐨', '🦝', '🦁', '🐘', '🐢', '🐱', '🐼', '🦦', '🦔', '🦩'];
/** Each avatar's name: a label in the picker only. Players still type their own first name. */
export const AVATAR_NAMES = ['Bramble', 'Pip', 'Maple', 'Clover', 'Biscuit', 'Juno', 'Hazel', 'Rivet', 'Sunny', 'Poppy', 'Wally', 'Tempo', 'Bao', 'Marina', 'Hazelnut', 'Flora'];
/** Each avatar's signature color, which is also the player's color everywhere. */
export const AVATAR_COLORS = ['#E5484D', '#2563EB', '#FF8A3D', '#2FA84F', '#FFC53D', '#14B8A6', '#9B5DE5', '#64748B', '#9BD93F', '#FFB38A', '#4F46E5', '#C2255C', '#6EE7B7', '#38BDF8', '#8B5E3C', '#F06EAA'];
/** Readable text color on a background color: outline black on light colors, white on dark ones. */
export function inkOn(hex: string): string {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex || '');
  if (!m) return '#ffffff';
  const n = parseInt(m[1], 16);
  const lin = (c: number) => { c /= 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
  const L = 0.2126 * lin(n >> 16) + 0.7152 * lin((n >> 8) & 255) + 0.0722 * lin(n & 255);
  // Pick whichever of #111111 and white contrasts more.
  return (L + 0.05) / (0.0056 + 0.05) > 1.05 / (L + 0.05) ? '#111111' : '#ffffff';
}
/** Floating reactions players can send to the TV: a fixed, family-safe set. */
export const REACTIONS = ['❤️', '😂', '😮', '👏', '🔥', '🎉', '😱', '👍'];
export const REACT_GAP_MS = 600;
export const MAX_LOBBY_ANSWERS = 10;
export const MAX_CUSTOM = 300;
export const CUSTOM_KINDS: CustomKind[] = ['fact', 'joke', 'word', 'prompt'];
export const teamNames = (mode: Settings['teams']) => mode === 'age' ? ['Kids', 'Adults'] : ['Red Team', 'Blue Team'];
