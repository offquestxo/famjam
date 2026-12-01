// Drawing content rule (owner, Phase 6): God, Jehovah, Yahweh or any divine name is never a drawing
// word. Jesus is allowed. Covers every word list, accepted answer, story chain and Doodle prompt.
import { describe, it, expect } from 'vitest';
import { LIBRARY, type SketchWord, type StoryChain } from '@famjam/content';

const DIVINE = /\{DIVINE_NAME\}|\b(god|jehovah|yahweh|jah|lord|almighty|most high|elohim|adonai)\b/i;

function drawingTexts(): [string, string][] {
  const out: [string, string][] = [];
  for (const it of [...LIBRARY.sketch, ...LIBRARY.bibleSketch]) {
    const w = it.payload as SketchWord;
    for (const t of [w.w, ...(w.alt || [])]) out.push([it.id, t]);
  }
  for (const it of LIBRARY.bibleChains) {
    const c = it.payload as StoryChain;
    for (const t of [c.title, ...(c.alt || []), ...c.scenes]) out.push([it.id, t]);
  }
  for (const it of LIBRARY.doodle) out.push([it.id, it.payload as string]);
  return out;
}

describe('drawing content', () => {
  it('no divine name is ever a drawing word', () => {
    const texts = drawingTexts();
    expect(texts.length).toBeGreaterThan(50);
    expect(texts.filter(([, t]) => DIVINE.test(t)).map(([id, t]) => `${id}: ${t}`)).toEqual([]);
  });

  it('the check catches divine names and allows Jesus', () => {
    for (const t of ['God', 'Jehovah', 'Yahweh', 'the Lord', '{DIVINE_NAME}', 'Almighty']) expect(DIVINE.test(t)).toBe(true);
    for (const t of ['Jesus', 'Goliath', 'golden', 'lordly']) expect(DIVINE.test(t)).toBe(false);
  });
});
