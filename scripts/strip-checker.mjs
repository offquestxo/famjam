// npm run art:strip-checker — removes a fake grey/white checkerboard that was baked into art as real
// pixels (owner, Phase 9). Reads the untouched originals in assets/_originals/ and writes the cleaned
// files back to their place in assets/ (tiles to assets/tiles/, everything else to assets/), so it can
// be re-run safely. The art is not changed otherwise.
//
// 1. Flood-fill from all four edges through pixels that are near-neutral and light (saturation under
//    8%, lightness over 75%) and make them transparent. Only pixels connected to the edge go, so Ette's
//    thick #111111 outline is a wall and his teeth, glasses and cream scrolls stay.
// 2. Soften the 1 px fringe next to what was removed: a neutral fringe pixel is the outline blended
//    with the checkerboard, so it becomes the outline colour with matching partial alpha (no grey halo).
// 3. Snap alpha that is almost solid or almost clear (art that came with transparency).
// 4. Report how much was removed and save a check image (removed area in magenta) per file, so a leak
//    inside the outline can be spotted by eye. `--check-dir <dir>` picks where (default: none).
import sharp from 'sharp';
import { readdirSync, mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const ORIG = join(root, 'assets', '_originals');
const SAT_MAX = 0.08, LIGHT_MIN = 0.75;
const OUTLINE = [0x11, 0x11, 0x11];
const outFor = f => join(root, 'assets', f.startsWith('tile_') ? 'tiles' : '', f);
const ci = process.argv.indexOf('--check-dir');
const checkDir = ci > 0 ? process.argv[ci + 1] : null;
if (checkDir) mkdirSync(checkDir, { recursive: true });

/**
 * Saturation and lightness, 0..1. Saturation is HSV-style ((max-min)/max): HSL saturation blows up
 * next to white (254,253,254 would read as 50%), which would leave off-white checker pixels behind.
 */
function sl(r, g, b) {
  const mx = Math.max(r, g, b) / 255, mn = Math.min(r, g, b) / 255;
  return [mx === 0 ? 0 : (mx - mn) / mx, (mx + mn) / 2];
}

async function strip(file) {
  const { data, info } = await sharp(join(ORIG, file)).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const { width: w, height: h } = info, n = w * h;
  const bgLike = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    const o = i * 4;
    if (data[o + 3] === 0) { bgLike[i] = 1; continue; }
    const [s, l] = sl(data[o], data[o + 1], data[o + 2]);
    bgLike[i] = s < SAT_MAX && l > LIGHT_MIN ? 1 : 0;
  }
  // Flood fill from every edge pixel (4-connected, so a 1 px diagonal gap in the outline doesn't leak).
  const gone = new Uint8Array(n), stack = new Int32Array(n);
  let sp = 0;
  const push = i => { if (bgLike[i] && !gone[i]) { gone[i] = 1; stack[sp++] = i; } };
  for (let x = 0; x < w; x++) { push(x); push((h - 1) * w + x); }
  for (let y = 0; y < h; y++) { push(y * w); push(y * w + w - 1); }
  while (sp) {
    const i = stack[--sp], x = i % w, y = (i / w) | 0;
    if (x > 0) push(i - 1); if (x < w - 1) push(i + 1);
    if (y > 0) push(i - w); if (y < h - 1) push(i + w);
  }
  // The background's own lightness (average of what was removed), for un-blending the fringe.
  let sum = 0, cnt = 0;
  for (let i = 0; i < n; i++) if (gone[i]) { const o = i * 4; sum += (data[o] + data[o + 1] + data[o + 2]) / 3; cnt++; }
  const bgL = cnt ? sum / cnt : 255, olL = OUTLINE[0];
  const out = Buffer.from(data);
  let removed = 0, softened = 0;
  for (let i = 0; i < n; i++) {
    const o = i * 4;
    if (gone[i]) { out[o] = out[o + 1] = out[o + 2] = out[o + 3] = 0; removed++; continue; }
    // Fringe: a kept pixel touching a removed one (8 neighbours).
    const x = i % w, y = (i / w) | 0;
    let edge = false;
    for (let dy = -1; dy <= 1 && !edge; dy++) for (let dx = -1; dx <= 1; dx++) {
      const xx = x + dx, yy = y + dy;
      if ((dx || dy) && xx >= 0 && yy >= 0 && xx < w && yy < h && gone[yy * w + xx]) { edge = true; break; }
    }
    if (!edge) continue;
    const [s] = sl(data[o], data[o + 1], data[o + 2]);
    if (s > 0.15) continue; // a coloured edge pixel is art, not a blend with the grey checkerboard
    const L = (data[o] + data[o + 1] + data[o + 2]) / 3;
    if (L <= olL + 8) continue; // already solid outline
    const a = Math.max(0, Math.min(1, (bgL - L) / (bgL - olL)));
    out[o] = OUTLINE[0]; out[o + 1] = OUTLINE[1]; out[o + 2] = OUTLINE[2];
    out[o + 3] = Math.round(a * data[o + 3]);
    softened++;
  }
  // Snap alpha at both ends (files that already came with transparency): near-solid art (alpha 250+)
  // becomes fully solid, and the faint haze a background remover leaves (alpha 8 or less) becomes fully
  // clear. The soft edge in between is kept.
  let snapped = 0;
  for (let i = 0; i < n; i++) {
    const a = out[i * 4 + 3];
    if (a >= 250 && a < 255) { out[i * 4 + 3] = 255; snapped++; }
    else if (a > 0 && a <= 8) { out[i * 4] = out[i * 4 + 1] = out[i * 4 + 2] = out[i * 4 + 3] = 0; snapped++; }
  }
  // Report (never remove) possible pockets of checkerboard the fill could not reach: light neutral areas
  // inside the outline with plenty of both checker tones (near-white and ~#E2E2E2). White art with grey
  // shading (gloves, paper) can look the same to a computer, so these are for a person to check by eye.
  const pockets = [], seen = new Uint8Array(n);
  for (let i0 = 0; i0 < n; i0++) {
    if (!bgLike[i0] || gone[i0] || seen[i0]) continue;
    let size = 0, white = 0, grey = 0, minX = w, minY = h, maxX = 0, maxY = 0;
    seen[i0] = 1; stack[sp++] = i0;
    while (sp) {
      const i = stack[--sp], x = i % w, y = (i / w) | 0, o = i * 4, v = data[o + 1];
      size++; if (v >= 248) white++; else if (v >= 218 && v <= 234) grey++;
      minX = Math.min(minX, x); maxX = Math.max(maxX, x); minY = Math.min(minY, y); maxY = Math.max(maxY, y);
      for (const j of [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, y > 0 ? i - w : -1, y < h - 1 ? i + w : -1])
        if (j >= 0 && bgLike[j] && !gone[j] && !seen[j]) { seen[j] = 1; stack[sp++] = j; }
    }
    if (size > 400 && white > size * 0.2 && grey > size * 0.2) pockets.push(`${maxX - minX + 1}x${maxY - minY + 1} at ${minX},${minY}`);
  }
  await sharp(out, { raw: { width: w, height: h, channels: 4 } }).png({ compressionLevel: 9 }).toFile(outFor(file));
  if (checkDir) {
    const chk = Buffer.from(data);
    for (let i = 0; i < n; i++) if (gone[i]) { const o = i * 4; chk[o] = 255; chk[o + 1] = 0; chk[o + 2] = 255; chk[o + 3] = 255; }
    await sharp(chk, { raw: { width: w, height: h, channels: 4 } }).resize(360).png().toFile(join(checkDir, file));
  }
  return { file, size: `${w}x${h}`, removed: (100 * removed / n).toFixed(1) + '% removed', softened: softened + ' edge px softened', snapped: snapped ? snapped + ' px alpha snapped' : '', pockets: pockets.length ? 'CHECK BY EYE: possible checkerboard left inside the outline (w x h at x,y): ' + pockets.join('; ') : '' };
}

const files = readdirSync(ORIG).filter(f => f.toLowerCase().endsWith('.png')).sort();
for (const f of files) console.log(Object.values(await strip(f)).join('  '));
