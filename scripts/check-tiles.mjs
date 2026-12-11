// npm run test:art — fails if a game tile's corners aren't fully transparent (owner, Phase 9). A tile
// with a baked-in checkerboard or a solid background fails; run `npm run art:strip-checker` to clean it.
import sharp from 'sharp';
import { readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const dir = join(dirname(fileURLToPath(import.meta.url)), '..', 'assets', 'tiles');
const CORNER = 4; // check a 4x4 patch in each corner, not just the single pixel
let bad = 0, n = 0;
for (const f of readdirSync(dir).filter(f => f.toLowerCase().endsWith('.png')).sort()) {
  n++;
  const { data, info } = await sharp(join(dir, f)).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const { width: w, height: h } = info;
  const opaque = [];
  for (const [cx, cy, name] of [[0, 0, 'top left'], [w - CORNER, 0, 'top right'], [0, h - CORNER, 'bottom left'], [w - CORNER, h - CORNER, 'bottom right']]) {
    let worst = 0;
    for (let y = cy; y < cy + CORNER; y++) for (let x = cx; x < cx + CORNER; x++) worst = Math.max(worst, data[(y * w + x) * 4 + 3]);
    if (worst > 0) opaque.push(`${name} alpha ${worst}`);
  }
  if (opaque.length) { bad++; console.log(`FAIL ${f}: corners not transparent (${opaque.join(', ')})`); }
  else console.log(`OK   ${f}`);
}
if (!n) { console.log('FAIL no tiles in assets/tiles'); process.exit(1); }
if (bad) { console.log(`${bad} of ${n} tiles have corners that aren't transparent. Run npm run art:strip-checker.`); process.exit(1); }
console.log(`All ${n} tiles have transparent corners.`);
