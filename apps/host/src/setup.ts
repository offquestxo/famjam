// Runs before everything else: defines window.FJ (legacy helpers), opens the one room
// socket the React shell and the legacy game screens share, and plugs in avatar art.
import '@famjam/ui/common.js';
import { hostSocket, qrDataUrl } from '@famjam/ui';
import { artUrl, artHtml, avatarKey, slotKey } from '@famjam/ui/react';

const FJ = (window as any).FJ;
FJ.socket = hostSocket();
FJ.qr = qrDataUrl;
FJ.avatarArt = (p: { avatar?: number }) => (p.avatar == null ? null : artUrl(avatarKey(p.avatar)));
// Art and sound slots for the legacy game screens (content ids become dotted slot keys).
FJ.artHtml = artHtml;
FJ.slotUrl = (k: string) => artUrl(slotKey(k));
export const socket = FJ.socket as { on(evt: string, fn: (d: any) => void): unknown; emit(evt: string, data?: unknown, ack?: (d: any) => void): void };
