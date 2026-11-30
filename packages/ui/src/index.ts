// Shared client code for the TV and phone apps.
import QRCode from 'qrcode';
export { hostSocket, playerSocket } from './net.ts';

/** QR code as an SVG data URL (made in the browser; nothing is sent anywhere). */
export async function qrDataUrl(text: string): Promise<string> {
  const svg = await QRCode.toString(text, { type: 'svg', margin: 1, color: { dark: '#1b1035', light: '#ffffff' } });
  return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
}
