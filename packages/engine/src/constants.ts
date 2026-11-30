// Small shared constants, importable by the apps without pulling in the engine or content
// (import from '@famjam/engine/constants').
import type { CustomKind, Settings } from './types.ts';

/** Avatar slots. Art comes from the owner; until then each slot shows its fallback glyph. */
export const AVATAR_GLYPHS = ['😀', '😎', '🤠', '🥳', '🤓', '😺', '🐶', '🦊', '🐼', '🦁', '🐸', '🐵', '🦄', '🐙', '🦖', '🚀'];
/** Floating reactions players can send to the TV: a fixed, family-safe set. */
export const REACTIONS = ['❤️', '😂', '😮', '👏', '🔥', '🎉', '😱', '👍'];
export const REACT_GAP_MS = 600;
export const MAX_LOBBY_ANSWERS = 10;
export const MAX_CUSTOM = 300;
export const CUSTOM_KINDS: CustomKind[] = ['fact', 'joke', 'word', 'prompt'];
export const teamNames = (mode: Settings['teams']) => mode === 'age' ? ['Kids', 'Adults'] : ['Red Team', 'Blue Team'];
