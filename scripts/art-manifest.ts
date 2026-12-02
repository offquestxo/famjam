// npm run art:manifest — writes art/MANIFEST.csv (every art slot: key, size, format, where used,
// prompt slot) and lists which Phase 2 slots already have a file in art/.
import { writeFileSync, readdirSync, statSync } from 'node:fs';
import { join, extname, basename } from 'node:path';
import { manifestCsv, PHASE2_KEYS, SLOT_FILES } from '../packages/ui/src/art/manifest.ts';
import { voiceScriptCsv } from '../packages/ui/src/voice/lines.ts';
import { LIBRARY, SPEAKERS, TRANSLATIONS, timelineNarration } from '../packages/content/src/index.ts';

const root = join(import.meta.dirname, '..', 'art');
writeFileSync(join(root, 'MANIFEST.csv'), manifestCsv());

// Ette's script for the voice actor: every fixed line (ETTE-###, ETTEB-###, announcer), then every
// question or prompt Ette reads, with the pre-Phase 6b file each one replaces.
const read: { id: string; text: string; game: string; note?: string }[] = [
  // Trivia: Kids questions only (Teens/Adults questions are never read aloud).
  ...[...LIBRARY.familyTrivia, ...LIBRARY.bibleTrivia].filter(x => x.ageTier === 'easy'),
  ...LIBRARY.mysteryBox, ...LIBRARY.spotReal,
].map(x => ({ id: x.id, text: (x.payload as { q: string }).q.replace(/_+/g, 'blank'), game: x.game }));
// Finish the Verse: Ette reads the Kids verse (with its blank) in every Bible version; a Family Edition
// verse with the divine name gets one take per name.
for (const x of LIBRARY.verses.filter(v => v.ageTier === 'easy')) {
  for (const t of TRANSLATIONS) {
    const raw = x.payload.text[t]; if (!raw) continue;
    const full = raw.replace(' | ', ' ').replace(new RegExp(`\\b${x.payload.blank![0]}\\b`, 'gi'), 'blank');
    const names = raw.includes('{DIVINE_NAME}') ? ['Jehovah', 'Yahweh'] : [null];
    for (const n of names) read.push({ id: `${x.id}/${t}${n ? '/' + n : ''}`, text: n ? full.split('{DIVINE_NAME}').join(n) : full, game: x.game });
  }
}
// Who Said It?: the Kids quote in every Bible version, a character voice for people and the narrator for
// God and Jesus (stand-in voice until recorded; never a real person's voice).
for (const x of LIBRARY.whoSaid.filter(v => v.ageTier === 'easy')) {
  const note = ['god', 'jesus'].includes(x.payload.speaker) ? 'Narrator voice' : `Character voice: ${SPEAKERS[x.payload.speaker].replace('{DIVINE_NAME}', 'God')}`;
  for (const t of TRANSLATIONS) {
    const raw = x.payload.quote[t]; if (!raw) continue;
    const names = raw.includes('{DIVINE_NAME}') ? ['Jehovah', 'Yahweh'] : [null];
    for (const n of names) read.push({ id: `${x.id}/${t}${n ? '/' + n : ''}`, text: n ? raw.split('{DIVINE_NAME}').join(n) : raw, game: x.game, note });
  }
}
// Bible Timeline: when a Kids player is in the room, Ette reads the true order of each set on the reveal.
for (const x of LIBRARY.bibleTimeline) {
  const raw = timelineNarration(x.payload.events.map(e => e.text));
  const names = raw.includes('{DIVINE_NAME}') ? ['Jehovah', 'Yahweh'] : [null];
  for (const n of names) read.push({ id: `${x.id}/order${n ? '/' + n : ''}`, text: n ? raw.split('{DIVINE_NAME}').join(n) : raw, game: x.game, note: 'Ette reads the order (reveal, Kids in the room)' });
}
writeFileSync(join(root, 'VOICE_LINES.csv'), voiceScriptCsv(read));
console.log(`Wrote art/VOICE_LINES.csv (${read.length} question lines + the fixed lines).`);

const have = new Set<string>();
const walk = (d: string) => { for (const f of readdirSync(d)) { const p = join(d, f); if (statSync(p).isDirectory()) walk(p); else if (/\.(png|webp|jpe?g|svg|gif)$/i.test(f)) have.add(basename(f, extname(f))); } };
walk(root); for (const f of readdirSync(join(root, '..', 'assets'))) if (f !== '_originals') { const p = join(root, '..', 'assets', f); if (statSync(p).isDirectory()) walk(p); else have.add(basename(f, extname(f))); }
const filled = (k: string) => have.has(k) || (!!SLOT_FILES[k] && have.has(SLOT_FILES[k]));
const done = PHASE2_KEYS.filter(filled);
console.log(`Wrote art/MANIFEST.csv. Phase 2 art: ${done.length}/${PHASE2_KEYS.length} slots filled.`);
const missing = PHASE2_KEYS.filter(k => !filled(k));
if (missing.length) console.log('Still placeholders: ' + missing.join(', '));
