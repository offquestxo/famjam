// Divine name (owner decision): Jehovah or Yahweh, default Jehovah, GOD removed. The choice fills
// {DIVINE_NAME} placeholders in our own content only; published verse text is never changed.
import { describe, it, expect } from 'vitest';
import { reduce, createRoom, fillDivine, DIVINE_TOKEN } from '../src/index.ts';

const HOST = { role: 'host' } as const;

describe('divine name', () => {
  it('defaults to Jehovah; the TV can pick Yahweh; GOD is no longer accepted', () => {
    let s = createRoom({ code: 'ABCD', hostToken: 't', seed: 1, drafts: true, now: 0 });
    expect(s.settings.divineName).toBe('Jehovah');
    s = reduce(s, { t: 'control', now: 0, by: HOST, msg: { t: 'settings', patch: { divineName: 'Yahweh' } } }).state;
    expect(s.settings.divineName).toBe('Yahweh');
    s = reduce(s, { t: 'control', now: 0, by: HOST, msg: { t: 'settings', patch: { divineName: 'GOD' } } }).state;
    expect(s.settings.divineName).toBe('Yahweh');
  });

  it('a room saved with GOD comes back as Jehovah', () => {
    const old = createRoom({ code: 'ABCD', hostToken: 't', seed: 1, drafts: true, now: 0 });
    (old.settings as any).divineName = 'GOD';
    const s = reduce(old, { t: 'tick', now: 1 }).state;
    expect(s.settings.divineName).toBe('Jehovah');
  });

  it('fills placeholders in our content, never in published verse text', () => {
    const item = {
      q: `Who spoke to Moses from the bush? ${DIVINE_TOKEN}`, options: [DIVINE_TOKEN, 'Aaron'], recap: `${DIVINE_TOKEN} called Moses.`,
      verse: { KJV: `the LORD said ${DIVINE_TOKEN}`, WEB: 'Yahweh said' }, quote: { KJV: `x ${DIVINE_TOKEN}`, WEB: 'y' },
    };
    const out = fillDivine(item, 'Jehovah');
    expect(out.q).toBe('Who spoke to Moses from the bush? Jehovah');
    expect(out.options).toEqual(['Jehovah', 'Aaron']);
    expect(out.recap).toBe('Jehovah called Moses.');
    expect(out.verse).toEqual(item.verse); // ASV/KJV/WEB text stays exactly as published
    expect(out.quote).toEqual(item.quote);
    expect(fillDivine(item, 'Yahweh').q).toMatch(/Yahweh$/);
  });
});
