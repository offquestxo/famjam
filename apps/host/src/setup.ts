// Runs before the screen scripts: defines window.FJ (common.js) and plugs in the network layer.
import '@famjam/ui/common.js';
import { hostSocket, qrDataUrl } from '@famjam/ui';
const FJ = (window as any).FJ;
FJ.net = { host: hostSocket };
FJ.qr = qrDataUrl;
