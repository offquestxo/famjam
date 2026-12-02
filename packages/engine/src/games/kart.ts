// PartyKart: the race simulation runs on the TV (host-authoritative, @famjam/kart).
// The room relays each phone's gamepad to the TV (fast → kartIn), relays the TV's
// ~10 Hz private state back to each racer's phone (hostfast → kart), and scores the
// finish order. Players who join mid-race watch, then race in the next one.
import { TRACK_IDS, type TrackId } from '@famjam/kart';
import type { GameEngine, PlayerSub } from '../types.ts';
import { sub } from '../util.ts';
import type { GameMeta } from './meta.ts';

export interface KartCfg extends GameMeta { laps?: number }
interface S { racers: PlayerSub[]; raceId: string; track: TrackId; seed: number; results: string[] | null }
/** Points by overall place (CPU karts take places too). */
const PLACE_POINTS = [1000, 800, 650, 500, 400, 320, 260, 200];
export const MAX_RACERS = 8;

const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : 0);

export function makeKart(cfg: KartCfg): GameEngine<S> {
  return {
    init(api) {
      return {
        racers: api.connectedPlayers().slice(0, MAX_RACERS).map(sub),
        raceId: Math.floor(api.rng() * 2 ** 31).toString(36).slice(0, 6),
        track: TRACK_IDS[Math.floor(api.rng() * TRACK_IDS.length)],
        seed: Math.floor(api.rng() * 2 ** 31),
        results: null,
      };
    },
    bind(s, api) {
      const isRacer = (pid: unknown) => typeof pid === 'string' && s.racers.some(r => r.id === pid);
      return {
        // Safety net if the TV never reports. Not scaled by SPEED: the race itself always runs in real time.
        start() { api.timer(8 * 60000, 'safety'); },
        onTimer() { api.end(); },
        skip() { api.end(); },
        onFast(pid, msg) {
          if (msg.t === 'in' && isRacer(pid) && msg.s && typeof msg.s === 'object') {
            const i = msg.s;
            api.toHost('kartIn', { pid, s: { steer: Math.max(-1, Math.min(1, num(i.steer))), gas: !!i.gas, brake: !!i.brake, use: Math.floor(num(i.use)),
              shove: Math.max(0, Math.floor(num(i.shove))), shoveDir: num(i.shoveDir) < 0 ? -1 : 1 } });
          }
          return false;
        },
        onHostFast(msg) {
          // Each racer gets only their own state (held item is private) plus the shared mini-map.
          if (msg.t !== 'tick' || !msg.me || typeof msg.me !== 'object') return;
          const map = Array.isArray(msg.map) ? msg.map.slice(0, MAX_RACERS) : [];
          for (const r of s.racers) {
            const me = msg.me[r.id];
            if (me && typeof me === 'object') api.toPlayer(r.id, 'kart', { ...me, phase: msg.phase, map });
          }
        },
        onHostAction(msg) {
          if (msg.t !== 'kartDone' || s.results || !Array.isArray(msg.order)) return false;
          const order: unknown[] = msg.order.slice(0, MAX_RACERS);
          s.results = order.filter(isRacer) as string[];
          order.forEach((id, place) => {
            if (!isRacer(id)) return;
            const p = api.player(id as string); if (p) p.score += PLACE_POINTS[place] ?? 150;
            const st = msg.stats && typeof msg.stats === 'object' ? msg.stats[id as string] : null;
            if (st) {
              if (num(st.hits) > 0) api.stat(id as string, 'hits', Math.floor(num(st.hits)));
              if (num(st.climb) > 0) api.stat(id as string, 'climb', Math.floor(num(st.climb)), 'max');
            }
          });
          api.end();
        },
        onAction() { return false; },
        hostView() {
          return { type: 'kart', title: cfg.name, emoji: cfg.emoji, raceId: s.raceId, racers: s.racers, laps: cfg.laps || 3, track: s.track, seed: s.seed };
        },
        playerView(pid) {
          const r = s.racers.find(x => x.id === pid);
          if (!r) return { type: 'wait', msg: "Race in progress: watch the TV, you're in the next one!" };
          return { type: 'kart', color: r.color, emoji: r.emoji, avatar: r.avatar, name: r.name, raceId: s.raceId, track: s.track, laps: cfg.laps || 3 };
        },
      };
    },
  };
}
