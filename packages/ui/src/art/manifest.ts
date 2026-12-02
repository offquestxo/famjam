// The asset manifest: every art slot the apps use, by key.
//
// To add art, save a file named by its key into the repo's art/ folder (any subfolder),
// e.g. art/ette/ette.wave.png, then rebuild. The slot shows it with no code change.
// Missing art shows a labelled placeholder. `npm run art:manifest` writes art/MANIFEST.csv.
//
// Keys with {braces} are families of slots: one file per value (e.g. avatar.01 … avatar.16).
// `prompt` is the owner's slot for the image-generation prompt; `brief` says what the slot shows.

export interface ArtSlot {
  key: string;
  group: string;
  /** Pixel size (w×h) to export at; 3D models give the target size on screen. */
  size: string;
  format: 'png' | 'webp' | 'jpg' | 'svg' | 'glb' | 'mp3' | 'wav';
  count: number;
  usedIn: string;
  /** Build phase that first shows this slot (HANDOFF.md section 9). */
  phase: number;
  brief: string;
  prompt: string;
}

/**
 * House style (owner, Phase 6b): flat cartoon with a thick #111111 outline, to match Ette. Covers UI art,
 * avatars, stickers, frames and the lobby. PartyKart's 3D scenes (kart bodies, tracks) stay 3D for now.
 */
export const ART_STYLE = 'Flat cartoon, thick #111111 outline';

const s = (key: string, group: string, size: string, format: ArtSlot['format'], count: number, usedIn: string, phase: number, brief: string): ArtSlot =>
  ({ key, group, size, format, count, usedIn, phase, brief, prompt: '' });

/** Ette's poses. Placeholder list for the owner to adjust; the Bible outfit has the same poses. */
export const ETTE_POSES = ['idle', 'wave', 'talk', 'think', 'cheer', 'gasp', 'sad', 'point'] as const;
export type EttePose = typeof ETTE_POSES[number];

export const AVATAR_SLOTS = 16;
export const avatarKey = (i: number) => `avatar.${String(i + 1).padStart(2, '0')}`;

/**
 * Drawing-kit stickers: 12 family + 12 Bible slots (owner, Phase 6). Each is an art slot
 * (sticker.<set>.<name>); until its file exists the emoji stands in. Owner's content rules: no
 * magic, spirits, monsters, horror, violence, birthdays, holidays or celebrations; no halos,
 * crosses, stained glass or harp/cherub angels.
 */
export interface Sticker { key: string; name: string; emoji: string }
const stickers = (set: string, list: [string, string][]): Sticker[] => list.map(([name, emoji]) => ({ key: `sticker.${set}.${name}`, name, emoji }));
export const STICKERS: { family: Sticker[]; bible: Sticker[] } = {
  family: stickers('family', [['sun', '☀️'], ['star', '⭐'], ['heart', '❤️'], ['flower', '🌸'], ['tree', '🌳'], ['cloud', '☁️'],
    ['rainbow', '🌈'], ['dog', '🐶'], ['cat', '🐱'], ['car', '🚗'], ['ball', '⚽'], ['house', '🏠']]),
  // Bible set: animals, nature, people shapes, objects.
  bible: stickers('bible', [['lamb', '🐑'], ['dove', '🕊️'], ['lion', '🦁'], ['fish', '🐟'], ['camel', '🐫'], ['palm', '🌴'],
    ['mountain', '⛰️'], ['water', '🌊'], ['lamp', '🪔'], ['scroll', '📜'], ['boat', '⛵'], ['person', '🧍']]),
};

/**
 * Most Likely To: the themed accessory the picked player wears on the TV (chef hat for "best cook").
 * Picked by keywords in the prompt; the first match wins, the crown is the fallback. DRAFT list for the
 * owner (approved, Phase 7a). Each is an art slot accessory.<name>; until its file exists the emoji stands in.
 */
export interface Accessory { name: string; glyph: string; re: RegExp }
export const ACCESSORIES: Accessory[] = [
  { name: 'chef-hat', glyph: '🍳', re: /\b(cook\w*|bak\w*|toast|cookies?|pie|chef|kitchen|food|eat\w*|snack\w*|pizza)\b/i },
  { name: 'nightcap', glyph: '😴', re: /\b(sleep\w*|asleep|nap\w*|pajamas?|bed|tired|late)\b/i },
  { name: 'shades', glyph: '😎', re: /\b(famous|star|millionaire|danc\w*|sing\w*|cool|show)\b/i },
  { name: 'map', glyph: '🧭', re: /\b(lost|gps|travel\w*|adventure\w*|explor\w*)\b/i },
  { name: 'crown', glyph: '👑', re: /[\s\S]/ },
];
export const accessoryFor = (prompt: string): Accessory => ACCESSORIES.find(a => a.re.test(prompt)) || ACCESSORIES[ACCESSORIES.length - 1];

export const GAME_KEYS = [
  'party-kart', 'family-trivia', 'mystery-box', 'doodle-duel', 'sketch-guess', 'most-likely', 'guesstimate',
  'bible-trivia', 'finish-verse', 'who-said-it', 'spot-the-real-one', 'bible-sketch', 'bible-timeline',
];

export const MANIFEST: ArtSlot[] = [
  // Brand and backgrounds
  s('logo', 'brand', '1200x400', 'png', 1, 'Landing page, phone join screen', 2, 'Good Company & Ette horizontal logo lockup (file: logo_lockup_h.png), transparent background'),
  s('logo.badge', 'brand', '1024x1024', 'png', 1, 'TV lobby top left', 9, 'Good Company & Ette round badge with Ette (file: logo_badge.png), transparent background'),
  s('bg.family.light', 'backgrounds', '1920x1080', 'webp', 1, 'TV menus and lobby (family light theme)', 2, 'Soft lavender ground, a few big flat cartoon shapes, lots of calm space for white cards'),
  s('bg.family.stage', 'backgrounds', '1920x1080', 'webp', 1, 'TV in-game (family stage theme)', 2, 'Deep purple/blue stage, flat cartoon spotlights and shapes, room for answer cards'),
  s('bg.bible', 'backgrounds', '1920x1080', 'webp', 1, 'TV menus and games (Bible theme)', 2, 'Warm parchment, flat cartoon shapes with a thick #111111 outline'),
  s('bg.phone.family', 'backgrounds', '1080x1920', 'webp', 1, 'Phone screens (family)', 2, 'Light lavender, quiet pattern'),
  s('bg.phone.bible', 'backgrounds', '1080x1920', 'webp', 1, 'Phone screens (Bible)', 2, 'Parchment, quiet texture'),

  // Host character
  ...ETTE_POSES.map(p => s(`ette.${p}`, 'ette', '1024x1024', 'png', 1, 'TV lobby, intros, reveals, final; phone final', 2, `Ette, ${p} pose, flat cartoon, thick #111111 outline, coral bow tie #F4533F (the game recolours it), transparent background`)),
  ...ETTE_POSES.map(p => s(`ette.bible.${p}`, 'ette', '1024x1024', 'png', 1, 'Bible games', 2, `Ette in his Bible outfit, ${p} pose, flat cartoon, thick #111111 outline, coral bow tie #F4533F (the game recolours it), transparent background`)),

  // Players
  { ...s('avatar.{01-16}', 'avatars', '512x512', 'png', AVATAR_SLOTS, 'Phone avatar picker, TV lobby, leaderboards, awards; PartyKart drivers', 2, 'Animal friend, flat cartoon, thick #111111 outline, head and shoulders, transparent background'), prompt: 'see FamJam Avatars doc' },

  // Menus and awards
  s('game.{game-key}', 'menus', '1024x1024', 'png', GAME_KEYS.length, 'TV game picker', 2, `Game tile art, flat cartoon, thick #111111 outline, transparent background. Files: assets/tiles/tile_<game>.png (see SLOT_FILES). Keys: ${GAME_KEYS.join(', ')}`),
  s('award.badge', 'awards', '512x512', 'png', 1, 'Final screen award cards', 2, 'Trophy/ribbon badge, flat cartoon, thick #111111 outline, transparent background'),
  s('award.badge.bible', 'awards', '512x512', 'png', 1, 'Final screen award cards (Bible games)', 2, 'Laurel/scroll badge in gold, flat cartoon, thick #111111 outline, transparent background'),

  // Later phases (listed now so the art can be made in parallel)
  s('kart.body.{name}', 'partykart', 'model, ~5k tris', 'glb', 5, 'PartyKart karts: kart.body.1 Buggy, .2 Zippy, .3 Drifter, .4 Rocket (Phase 8b), kart.body.default for any body without its own', 8, 'Kart body, stylized 3D (stays 3D for now), nose toward +Z, ~4.5 m long; meshes named *paint* take the racer colour. The driver is the player avatar. Stand-in shapes until these exist'),
  s('kart.body.{n}.card', 'partykart', '512x512', 'png', 4, 'PartyKart garage: body picker on the phone and the TV', 8, 'Body card, flat cartoon, thick #111111 outline, transparent background, kart in neutral white (the racer colour is shown around it). Emoji stand in until it exists'),
  s('kart.item.{track}.{item}', 'partykart', '256x256', 'png', 66, 'PartyKart phone item slot', 8, 'Item icon, flat cartoon, thick #111111 outline, transparent background. Tracks: meadow, beach, snow, candy, desert, space. Items: boost, banana, bonk (a silly bonk, never a weapon), shield, ink, boost3, honk, bubble, bumper, spring, rocket; names per track are in packages/kart/src/items.ts'),
  s('kart.track.{name}', 'partykart', '1280x720 thumb + glb', 'glb', 6, 'PartyKart tracks: meadow, beach, snow, candy, desert, space', 8, 'Scenery model (stays 3D for now) around the road (the road itself, shortcuts, ice and sand are drawn from the race data), plus a menu thumbnail'),
  s('kart.arena.{name}', 'partykart', 'glb', 'glb', 6, 'PartyKart Balloon Pop arenas, one per track theme: meadow, beach, snow, candy, desert, space', 8, 'Round arena 56 m across the floor radius with the same layout in every theme: a wall at the edge, a 7 m pillar in the middle and four 4 m pillars at (±26, ±26). Replaces the stand-in walls and pillars'),
  s('pic.question.{content-id}', 'family pictures', '1600x900', 'webp', 0, 'Family Trivia picture questions', 4, 'One per picture question'),
  s('pic.answer.{content-id}.{1-4}', 'kids picture answers', '512x512', 'png', 0, 'Kids picture answers (trivia, Finish the Verse)', 4, 'One per answer option'),
  s('pic.word.{word}', 'kids picture answers', '512x512', 'png', 0, 'Finish the Verse: Kids pick the missing word by its picture (emoji stand in until the art exists)', 7, 'One per Kids blank word (e.g. pic.word.shepherd), flat cartoon, thick #111111 outline, transparent background; the word list is in packages/content/src/sample/verses.ts'),
  s('snd.question.{content-id}', 'sounds', 'clip, under 10 s', 'mp3', 0, 'Trivia sound questions (replay button on TV and phones)', 4, 'One per sound question'),
  s('snd.guesstimate.tension', 'sounds', 'loop, 20–30 s', 'mp3', 1, 'Guesstimate TV: ticking tension music under the guessing', 7, 'A light ticking-clock tension loop that repeats cleanly; a soft synth tick stands in until it exists'),
  s('ette_{nnn}', 'ette voice', 'clip', 'wav', 0, "Ette's fixed lines ETTE-### on the TV (lobby and family games: intros, trivia, Mystery Box, final)", 5, "One file per line, ETTE-001 is ette_001.wav; names and text in art/VOICE_LINES.csv. A stand-in text-to-speech voice reads any line without a file"),
  s('ette_b{nnn}', 'ette voice', 'clip', 'wav', 0, "Ette's Bible-game lines ETTEB-### (Bible outfit)", 5, "One file per line, ETTEB-001 is ette_b001.wav; names and text in art/VOICE_LINES.csv. A stand-in text-to-speech voice reads any line without a file"),
  s('announcer_kart_{n}', 'announcer voice', 'clip', 'wav', 0, 'PartyKart race announcer (countdown, final lap, winner, results)', 5, "Same actor as Ette, separate files: announcer_kart_001.wav etc., named as in art/VOICE_LINES.csv. A stand-in text-to-speech voice reads any line without a file"),
  s('ette_q_{content-id}', 'ette voice', 'clip', 'wav', 0, 'Ette reads a question or prompt aloud (Kids trivia questions only, plus Mystery Box and Spot the Real One prompts)', 5, 'Content id with / as _, e.g. ette_q_family-trivia_sample_easy_3.wav; the full list with text is in art/VOICE_LINES.csv'),
  s('accessory.{name}', 'most likely to', '512x512', 'png', ACCESSORIES.length, 'Most Likely To: worn by the picked player on the TV spotlight', 7, 'Accessory that sits on top of a round avatar, flat cartoon, thick #111111 outline, transparent background. Names: ' + ACCESSORIES.map(a => a.name).join(', ')),
  s('mystery.box.closed', 'mystery box', '1024x1024', 'png', 1, 'Mystery Box and Spot the Real One TV: shakes while players write and during the reveal', 5, 'A closed mystery box with a question mark, flat cartoon, thick #111111 outline, transparent background'),
  s('mystery.box.open', 'mystery box', '1024x1024', 'png', 1, 'Mystery Box and Spot the Real One TV: bursts open when the real answer is shown', 5, 'The same mystery box bursting open with sparkles, flat cartoon, thick #111111 outline, transparent background'),
  s('sticker.family.{name}', 'stickers', '256x256', 'png', 12, 'Drawing kit (family games)', 6, 'Kid sticker, flat cartoon, thick #111111 outline, transparent background. Names: ' + STICKERS.family.map(x => x.name).join(', ') + '. No magic, spirits, monsters, horror, violence, birthdays, holidays or celebrations'),
  s('sticker.bible.{name}', 'stickers', '256x256', 'png', 12, 'Drawing kit (Bible games): animals, nature, people shapes, objects', 6, 'Bible sticker, flat cartoon, thick #111111 outline. Names: ' + STICKERS.bible.map(x => x.name).join(', ') + '. No halos, crosses, stained glass or harp/cherub angels. Transparent background'),
  s('frame.gold', 'frames', '1200x1200', 'png', 1, 'Doodle Duel art-museum frame', 6, 'Gold picture frame, flat cartoon, thick #111111 outline, transparent centre'),
  s('frame.parchment', 'frames', '1600x1000', 'webp', 1, 'Bible Sketch canvas', 6, 'Parchment drawing surface, flat, quiet'),
  s('frame.scroll', 'frames', '1600x600', 'png', 1, 'Finish the Verse scroll unroll', 7, 'Scroll ends and paper, flat cartoon, thick #111111 outline, in pieces for the unroll animation'),
  s('bible.portrait.{speaker}', 'portraits', '768x1024', 'png', 60, 'Who Said It? portrait cards', 7, 'Speaker portrait, flat cartoon, thick #111111 outline; God and Jesus symbolic only (light, crown, lamb), never a face'),
  s('bible.scene.{content-id}', 'scenes', '1600x900', 'webp', 0, 'Who Said It? / Spot the Real One reveals', 7, 'Scene illustration, flat cartoon, thick #111111 outline'),
  s('bible.timeline.{content-id}.{n}', 'timeline cards', '600x400', 'webp', 0, 'Bible Timeline event cards', 7, 'Event card, flat cartoon, thick #111111 outline'),
];

/**
 * Slots whose file keeps the owner's own name instead of the slot key (owner, Phase 9: "keep the file
 * names as they are"). The file can live in art/ or assets/ (any subfolder); the slot key still wins
 * if a file named by key exists.
 */
export const SLOT_FILES: Record<string, string> = {
  'game.family-trivia': 'tile_trivia',
  'game.mystery-box': 'tile_mysterybox',
  'game.doodle-duel': 'tile_doodleduel',
  'game.sketch-guess': 'tile_sketch',
  'game.most-likely': 'tile_mostlikely',
  'game.guesstimate': 'tile_guesstimate',
  'game.party-kart': 'tile_partykart',
  'game.bible-trivia': 'tile_whowrote',
  'game.finish-verse': 'tile_finishverse',
  'game.who-said-it': 'tile_whosaid',
  'game.spot-the-real-one': 'tile_spotreal',
  'game.bible-sketch': 'tile_biblesketch',
  'game.bible-timeline': 'tile_timeline',
  logo: 'logo_lockup_h',
  'logo.badge': 'logo_badge',
};

/** Every concrete key the Phase 2 screens ask for (used by the placeholder check). */
export const PHASE2_KEYS = [
  'logo', 'bg.family.light', 'bg.family.stage', 'bg.bible', 'bg.phone.family', 'bg.phone.bible', 'award.badge', 'award.badge.bible',
  ...ETTE_POSES.flatMap(p => [`ette.${p}`, `ette.bible.${p}`]),
  ...Array.from({ length: AVATAR_SLOTS }, (_, i) => avatarKey(i)),
  ...GAME_KEYS.map(k => `game.${k}`),
];

export function manifestCsv(): string {
  const cols: (keyof ArtSlot)[] = ['key', 'group', 'size', 'format', 'count', 'usedIn', 'phase', 'brief', 'prompt'];
  const q = (v: unknown) => { const t = String(v); return /[",\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t; };
  return [cols.join(','), ...MANIFEST.map(r => cols.map(c => q(c === 'count' && !r.count ? 'per item' : r[c])).join(','))].join('\n') + '\n';
}
