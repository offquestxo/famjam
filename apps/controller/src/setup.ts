// Runs before the screen script: defines window.FJ (common.js) and plugs in the network layer.
import '@famjam/ui/common.js';
import { playerSocket } from '@famjam/ui';
(window as any).FJ.net = { player: playerSocket };
