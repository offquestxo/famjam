/// <reference types="node" />
// Wording guard (owner rule, HANDOFF.md "Wording and content rules"): nothing players see or hear
// may say "JW", or use lying language (lie, liar, bluff, fool, fooled). Made-up answers are "decoys".
// Team mode is never called "Pictionary" (owner, Phase 6).
// Scans every screen, voice line, award and sample content file, comments included, so a banned
// word can't slip into text later. Docs (HANDOFF.md, README) are not scanned: they record the rename.
import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { join, relative } from 'node:path';

const ROOT = join(__dirname, '../../..');
const SCAN = [
  'apps/host/src', 'apps/host/index.html', 'apps/controller/src', 'apps/controller/index.html',
  'packages/ui/src', 'packages/engine/src', 'packages/content/src', 'packages/kart/src',
  'workers/party/src', 'art/VOICE_LINES.csv',
];
// No betting words either (owner, Phase 7b): the Confidence Round is choosing points, never a bet.
const BANNED = /\b(jw|lie|lies|lied|lying|liar|liars|bluff\w*|fool|fools|fooled|fooling|pictionary|bet|bets|betting|wager\w*|gambl\w*)\b/i;
const TEXT = /\.(ts|tsx|js|html|css|csv|json)$/;

function files(p: string): string[] {
  if (!existsSync(p)) return [];
  if (statSync(p).isFile()) return TEXT.test(p) ? [p] : [];
  return readdirSync(p).filter(n => n !== 'node_modules' && n !== 'dist').flatMap(n => files(join(p, n)));
}

describe('wording guard', () => {
  it('no "JW", lying language or "Pictionary" in anything players see or hear', () => {
    const hits: string[] = [];
    for (const f of SCAN.flatMap(s => files(join(ROOT, s)))) {
      readFileSync(f, 'utf8').split('\n').forEach((line, i) => {
        const m = line.match(BANNED);
        if (m) hits.push(`${relative(ROOT, f)}:${i + 1} "${m[0]}"`);
      });
    }
    expect(hits).toEqual([]);
  });

  it('the guard catches what it should', () => {
    for (const w of ['JW', 'Lie for me', 'Master Liar', 'Bible Bluff', 'bluffing', 'you fooled 2', 'Pictionary teams', 'Place your bet', 'Wager', 'gambling']) expect(BANNED.test(w)).toBe(true);
    for (const w of ['earlier', 'believe', 'reliable', 'Decoy for me', 'foolproof', 'jwt', 'alphabet', 'better', 'between']) expect(BANNED.test(w)).toBe(false);
  });
});
