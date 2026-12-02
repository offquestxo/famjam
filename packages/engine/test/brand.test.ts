// Brand colours (owner, Phase 6b): Ette's bow tie is coral at home and the game's colour in a game.
import { describe, it, expect } from 'vitest';
import { ETTE_CORAL, GAME_COLORS, GAME_TIE, tieColor, tieRecolor, rgbToHsl, hexToRgb } from '../../ui/src/brand.ts';
import { GAMES } from '../src/registry.ts';

const px = (...hex: string[]) => hex.flatMap(h => [...hexToRgb(h), 255]);
const hex = (a: number[], i: number) => '#' + a.slice(i * 4, i * 4 + 3).map(v => v.toString(16).padStart(2, '0')).join('').toUpperCase();

describe('bow-tie colours', () => {
  it('coral at home, the owner\'s colour per game, same-mechanic games share it', () => {
    expect(ETTE_CORAL).toBe('#F4533F');
    expect(tieColor()).toBe(ETTE_CORAL);
    expect(tieColor('family-trivia')).toBe(GAME_COLORS.trivia);
    for (const g of ['bible-trivia', 'finish-verse', 'who-said-it']) expect(tieColor(g)).toBe(GAME_COLORS.trivia);
    expect(tieColor('spot-the-real-one')).toBe(GAME_COLORS.mysteryBox);
    expect(tieColor('bible-sketch')).toBe(GAME_COLORS.sketch);
    expect(tieColor('party-kart')).toBe(GAME_COLORS.partyKart);
  });

  it('every game has a colour; Bible Timeline is spark yellow (owner, Phase 7e)', () => {
    const missing = GAMES.map(g => g.key).filter(k => !GAME_TIE[k]);
    expect(missing).toEqual([]);
    expect(tieColor('bible-timeline')).toBe('#F5BF12');
    expect(tieColor('swap')).toBe('#D63A8C'); // owner: Swap is magenta
  });

  it('repaints coral (and its shading) and leaves fur, outline and white alone', () => {
    // coral, a darker coral shade, outline black, white, Ette-ish orange fur, a brown nose
    const a = px('#F4533F', '#C83A2A', '#111111', '#FFFFFF', '#F7932F', '#C8743A');
    const n = tieRecolor(a, GAME_COLORS.trivia);
    expect(n).toBe(2);
    expect(hex(a, 0)).toBe(GAME_COLORS.trivia.toUpperCase()); // the tie's face becomes the game colour
    const [h0] = rgbToHsl(...hexToRgb(hex(a, 0))), [th] = rgbToHsl(...hexToRgb(GAME_COLORS.trivia));
    expect(Math.abs(h0 - th)).toBeLessThan(2);
    const [h1, , l1] = rgbToHsl(...hexToRgb(hex(a, 1))), [, , l0] = rgbToHsl(...hexToRgb(hex(a, 0)));
    expect(Math.abs(h1 - th)).toBeLessThan(3);
    expect(l1).toBeLessThan(l0); // the shade stays darker than the face of the tie
    expect([hex(a, 2), hex(a, 3), hex(a, 4), hex(a, 5)]).toEqual(['#111111', '#FFFFFF', '#F7932F', '#C8743A']);
  });

  it('coral to coral changes nothing; see-through pixels are skipped', () => {
    const a = px('#F4533F');
    expect(tieRecolor(a, ETTE_CORAL)).toBe(0);
    const b = [244, 83, 63, 0];
    expect(tieRecolor(b, GAME_COLORS.doodle)).toBe(0);
  });
});
