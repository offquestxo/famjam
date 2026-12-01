import { describe, it, expect } from 'vitest';
import { cleanStroke, cleanDrawing } from '../src/games/draw.ts';

describe('drawing kit strokes', () => {
  it('keeps pen strokes and clamps points to the canvas', () => {
    expect(cleanStroke({ id: 'a', c: '#ff0000', w: 6, p: [[0.1, 0.2], [1.4, -3]] })).toEqual({ id: 'a', c: '#ff0000', w: 6, p: [[0.1, 0.2], [1, 0]] });
  });
  it('accepts eraser, shapes and stickers', () => {
    expect(cleanStroke({ id: 'e', c: '#000', w: 14, p: [[0, 0], [0.2, 0.2]], k: 'erase' })?.k).toBe('erase');
    expect(cleanStroke({ id: 'r', c: '#000', w: 4, p: [[0, 0], [0.5, 0.5]], k: 'rect' })?.k).toBe('rect');
    expect(cleanStroke({ id: 's', c: '#000', w: 18, p: [[0.5, 0.5]], k: 'stk', key: 'sticker.bible.lamb' })).toMatchObject({ k: 'stk', key: 'sticker.bible.lamb' });
  });
  it('rejects broken shapes, unknown stickers and bad colors', () => {
    expect(cleanStroke({ id: 'r', c: '#000', w: 4, p: [[0, 0]], k: 'oval' })).toBeNull();
    expect(cleanStroke({ id: 's', c: '#000', w: 18, p: [[0.5, 0.5]], k: 'stk', key: 'https://evil.example/x.png' })).toBeNull();
    expect(cleanStroke({ id: 'a', c: 'url(x)', w: 4, p: [[0, 0]] })?.c).toBe('#000');
    expect(cleanStroke({ id: 'a', c: '#000', w: 4, p: Array(201).fill([0, 0]) })).toBeNull();
  });
  it('caps a whole drawing', () => {
    const big = Array.from({ length: 10 }, (_, i) => ({ id: 'a' + i, c: '#000', w: 4, p: Array(1000).fill([0.5, 0.5]) }));
    expect(cleanDrawing(big, 2000, 5000)).toBeNull();
    expect(cleanDrawing(big.slice(0, 4), 2000, 5000)?.length).toBe(4);
  });
});
