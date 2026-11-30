// PartyKart: the race simulation runs on the TV (host-authoritative).
// The room relays each phone's gamepad input to the TV and scores the finish order.
import type { GameEngine } from '../types.ts';
import { sub } from '../util.ts';
import type { PlayerSub } from '../types.ts';
import type { GameMeta } from './meta.ts';

export interface KartCfg extends GameMeta { laps?: number }
interface S { racers: PlayerSub[]; raceId: string; track: number; results: string[] | null }
const PLACE_POINTS = [1000, 800, 650, 500, 400, 320, 260, 200];

export function makeKart(cfg: KartCfg): GameEngine<S> {
  return {
    init(api) {
      return {
        racers: api.connectedPlayers().map(sub),
        raceId: Math.floor(api.rng() * 2 ** 31).toString(36).slice(0, 6),
        track: Math.floor(api.rng() * 3),
        results: null,
      };
    },
    bind(s, api) {
      return {
        start() { api.timer(api.T(8 * 60000), 'safety'); }, // safety net
        onTimer() { api.end(); },
        skip() { api.end(); },
        onFast(pid, msg) {
          if (msg.t === 'in' && s.racers.some(r => r.id === pid)) api.toHost('kartIn', { pid, s: msg.s });
          return false;
        },
        onHostAction(msg) {
          if (msg.t !== 'kartDone' || s.results || !Array.isArray(msg.order)) return false;
          s.results = msg.order.filter((id: unknown) => s.racers.some(r => r.id === id));
          s.results!.forEach((id, i) => { const p = api.player(id); if (p) p.score += PLACE_POINTS[i] || 150; });
          api.end();
        },
        onAction() { return false; },
        hostView() { return { type: 'kart', title: cfg.name, emoji: cfg.emoji, raceId: s.raceId, racers: s.racers, laps: cfg.laps || 3, track: s.track }; },
        playerView(pid) {
          const r = s.racers.find(x => x.id === pid);
          if (!r) return { type: 'wait', msg: 'Race in progress — you\'ll be in the next one!' };
          return { type: 'kart', color: r.color, emoji: r.emoji, raceId: s.raceId };
        },
      };
    },
  };
}
