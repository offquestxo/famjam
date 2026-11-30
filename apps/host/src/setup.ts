// Runs before everything else: defines window.FJ (legacy helpers), opens the one room
// socket the React shell and the legacy game screens share, and plugs in avatar art.
import '@famjam/ui/common.js';
import { hostSocket, qrDataUrl } from '@famjam/ui';
import { artUrl, avatarKey } from '@famjam/ui/react';

const FJ = (window as any).FJ;
FJ.socket = hostSocket();
FJ.qr = qrDataUrl;
FJ.avatarArt = (p: { avatar?: number }) => (p.avatar == null ? null : artUrl(avatarKey(p.avatar)));
export const socket = FJ.socket as { on(evt: string, fn: (d: any) => void): unknown; emit(evt: string, data?: unknown, ack?: (d: any) => void): void };
