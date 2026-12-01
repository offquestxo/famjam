// Browser side of the bow-tie repaint (brand.ts has the pure pixel rule).
import { ETTE_CORAL, tieRecolor } from '../brand.ts';

const cache = new Map<string, Promise<string>>();
/** A copy of an image with its tie in `color` (browser only; cached). Coral returns the image as is. */
export function recoloredUrl(url: string, color: string): Promise<string> {
  if (color.toLowerCase() === ETTE_CORAL.toLowerCase()) return Promise.resolve(url);
  const k = url + '|' + color;
  if (!cache.has(k)) cache.set(k, new Promise<string>(resolve => {
    const img = new Image();
    img.onload = () => {
      const c = document.createElement('canvas');
      c.width = img.naturalWidth; c.height = img.naturalHeight;
      const g = c.getContext('2d', { willReadFrequently: true });
      if (!g) return resolve(url);
      g.drawImage(img, 0, 0);
      const d = g.getImageData(0, 0, c.width, c.height);
      tieRecolor(d.data, color);
      g.putImageData(d, 0, 0);
      c.toBlob(b => resolve(b ? URL.createObjectURL(b) : url));
    };
    img.onerror = () => resolve(url);
    img.src = url;
  }));
  return cache.get(k)!;
}
