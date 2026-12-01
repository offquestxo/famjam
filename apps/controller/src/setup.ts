// Runs before everything else: defines window.FJ (legacy helpers), creates the one socket the
// React shell and the legacy game screens share, and plugs in avatar art.
import '@famjam/ui/common.js';
import { playerSocket } from '@famjam/ui';
import { artUrl, artHtml, avatarKey, slotKey, STICKERS } from '@famjam/ui/react';

const FJ = (window as any).FJ;
FJ.socket = playerSocket();
// 'connect' fires once at start-up, then after every reconnect. Count them so the React
// shell (which may mount after the first one) can tell the two apart.
FJ.connects = 0;
FJ.socket.on('connect', () => { FJ.connects++; });
FJ.avatarArt = (p: { avatar?: number }) => (p.avatar == null ? null : artUrl(avatarKey(p.avatar)));
// Art and sound slots for the legacy game screens (content ids become dotted slot keys).
FJ.artHtml = artHtml;
FJ.slotUrl = (k: string) => artUrl(slotKey(k));
FJ.stickers = STICKERS;
export const socket = FJ.socket as { on(evt: string, fn: (d: any) => void): unknown; emit(evt: string, data?: unknown, ack?: (d: any) => void): void };
