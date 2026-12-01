// Avatars (owner, Phase 6 prep): 16 animal friends with a name and a signature color each; the
// avatar's color is the player's color everywhere.
import { describe, it, expect } from 'vitest';
import { AVATAR_COLORS, AVATAR_GLYPHS, AVATAR_NAMES, inkOn } from '../src/constants.ts';
import { Sim } from './sim.ts';

describe('avatars', () => {
  it('16 glyphs, names and colors in the same order, colors all different', () => {
    expect(AVATAR_GLYPHS).toHaveLength(16);
    expect(AVATAR_NAMES).toHaveLength(16);
    expect(AVATAR_COLORS).toHaveLength(16);
    expect(new Set(AVATAR_COLORS.map(c => c.toLowerCase())).size).toBe(16);
    expect([AVATAR_GLYPHS[0], AVATAR_NAMES[0], AVATAR_COLORS[0]]).toEqual(['🐻', 'Bramble', '#E5484D']);
    expect([AVATAR_GLYPHS[15], AVATAR_NAMES[15], AVATAR_COLORS[15]]).toEqual(['🦩', 'Flora', '#F06EAA']);
  });

  it('no party, unicorn or dinosaur stand-ins', () => {
    for (const g of ['🥳', '🦄', '🦖']) expect(AVATAR_GLYPHS).not.toContain(g);
  });

  it("a player's color is their avatar's color, and follows a change of avatar", () => {
    const sim = new Sim(1);
    const r = sim.send({ t: 'join', now: 0, conn: 'c1', data: { name: 'Ann', age: 'adult', avatar: 4 } });
    const pid = (r.reply as any).pid;
    const p = () => sim.state.players.find(x => x.id === pid)!;
    expect(p()).toMatchObject({ avatar: 4, emoji: '🐶', color: '#FFC53D' });
    sim.send({ t: 'join', now: 1, conn: 'c1', data: { name: 'Ann', age: 'adult', avatar: 13, pid } });
    expect(p()).toMatchObject({ avatar: 13, emoji: '🦦', color: '#38BDF8' });
  });

  it('text on light colors is outline black, on dark colors white', () => {
    // gold, lime, peach, mint, sky
    for (const c of ['#FFC53D', '#9BD93F', '#FFB38A', '#6EE7B7', '#38BDF8']) expect(inkOn(c)).toBe('#111111');
    for (const c of ['#2563EB', '#4F46E5', '#C2255C', '#8B5E3C']) expect(inkOn(c)).toBe('#ffffff');
  });
});
