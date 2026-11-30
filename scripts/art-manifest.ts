// npm run art:manifest — writes art/MANIFEST.csv (every art slot: key, size, format, where used,
// prompt slot) and lists which Phase 2 slots already have a file in art/.
import { writeFileSync, readdirSync, statSync } from 'node:fs';
import { join, extname, basename } from 'node:path';
import { manifestCsv, PHASE2_KEYS } from '../packages/ui/src/art/manifest.ts';

const root = join(import.meta.dirname, '..', 'art');
writeFileSync(join(root, 'MANIFEST.csv'), manifestCsv());

const have = new Set<string>();
const walk = (d: string) => { for (const f of readdirSync(d)) { const p = join(d, f); if (statSync(p).isDirectory()) walk(p); else if (/\.(png|webp|jpe?g|svg|gif)$/i.test(f)) have.add(basename(f, extname(f))); } };
walk(root);
const done = PHASE2_KEYS.filter(k => have.has(k));
console.log(`Wrote art/MANIFEST.csv. Phase 2 art: ${done.length}/${PHASE2_KEYS.length} slots filled.`);
const missing = PHASE2_KEYS.filter(k => !have.has(k));
if (missing.length) console.log('Still placeholders: ' + missing.join(', '));
