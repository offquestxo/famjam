// PartyKart: the simulation runs on the TV (host-authoritative, @famjam/kart).
// The room relays each phone's gamepad to the TV (fast → kartIn), relays the TV's
// ~10 Hz private state back to each racer's phone (hostfast → kart), and scores the
// finish order. Players who join mid-race watch, then race in the next one.
//
// Phase 8b (owner approved): the host picks the mode (Race, Battle or Coin rush) and the track
// (or Random, the default) in Settings. Before the start, phones pick a kart body in the garage
// (up to GARAGE_MS, or until everyone is ready). Every mode scores by final place with the Race
// place table (in Coin rush, 1st is the most coins: 1000).
import { BODIES, TRACK_IDS, type TrackId } from '@famjam/kart';
import type { GameEngine, KartMode, PlayerSub } from '../types.ts';
import { sub } from '../util.ts';
import type { GameMeta } from './meta.ts';

export interface KartCfg extends GameMeta { laps?: number }
interface Racer extends PlayerSub { body: number; ready: boolean }
interface S {
  phase: 'garage' | 'race'; endsAt: number; duration: number;
  mode: KartMode; racers: Racer[]; raceId: string; track: TrackId; seed: number; results: string[] | null;
}
/** Points by overall place (CPU karts take places too). */
export const PLACE_POINTS = [1000, 800, 650, 500, 400, 320, 260, 200];
export const MAX_RACERS = 8;
export const GARAGE_MS = 20000;
export const KART_MODES: Record<KartMode, { name: string; emoji: string; blurb: string }> = {
  race: { name: 'Race', emoji: '🏁', blurb: '3 laps. First to the flag wins!' },
  battle: { name: 'Battle', emoji: '🎈', blurb: '3 balloons each. An item hit pops one. Last kart standing wins!' },
  coins: { name: 'Coin rush', emoji: '🪙', blurb: '2 minutes. Grab the most coins. A hit drops 3!' },
};

const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : 0);

export function makeKart(cfg: KartCfg): GameEngine<S> {
  return {
    init(api) {
      const set = api.settings;
      const mode: KartMode = set.kartMode === 'battle' || set.kartMode === 'coins' ? set.kartMode : 'race';
      const pick = TRACK_IDS[Math.floor(api.rng() * TRACK_IDS.length)];
      return {
        phase: 'garage', endsAt: 0, duration: 0, mode,
        racers: api.connectedPlayers().slice(0, MAX_RACERS).map(p => ({ ...sub(p), body: 1, ready: false })),
        raceId: Math.floor(api.rng() * 2 ** 31).toString(36).slice(0, 6),
        track: (TRACK_IDS as string[]).includes(set.kartTrack) ? set.kartTrack as TrackId : pick,
        seed: Math.floor(api.rng() * 2 ** 31),
        results: null,
      };
    },
    bind(s, api) {
      const isRacer = (pid: unknown) => typeof pid === 'string' && s.racers.some(r => r.id === pid);
      const go = () => {
        if (s.phase !== 'garage') return;
        api.clearTimers();
        s.phase = 'race'; s.endsAt = 0; s.duration = 0;
        // Safety net if the TV never reports. Not scaled by SPEED: the race itself always runs in real time.
        api.timer(8 * 60000, 'safety');
      };
      const allReady = () => s.racers.every(r => r.ready || !api.player(r.id)?.connected);
      return {
        start() {
          s.duration = api.T(GARAGE_MS); s.endsAt = api.now + s.duration;
          api.timer(s.duration, 'go');
        },
        onTimer(key) { if (key === 'go') go(); else api.end(); },
        skip() { if (s.phase === 'garage') go(); else api.end(); },
        onPlayerLeave() { if (s.phase === 'garage' && allReady()) go(); },
        onAction(pid, msg) {
          // Garage: pick a body (the phone keeps which ones it has opened) and say ready.
          const r = s.racers.find(x => x.id === pid);
          if (!r || s.phase !== 'garage' || msg.t !== 'body') return false;
          const b = Math.floor(num(msg.body));
          if (BODIES.some(x => x.id === b)) r.body = b;
          if (msg.ready === true) r.ready = true;
          if (allReady()) go();
          return true;
        },
        onFast(pid, msg) {
          if (s.phase === 'race' && msg.t === 'in' && isRacer(pid) && msg.s && typeof msg.s === 'object') {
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
              if (s.mode === 'race' && num(st.climb) > 0) api.stat(id as string, 'climb', Math.floor(num(st.climb)), 'max');
              if (s.mode === 'battle' && num(st.pops) > 0) api.stat(id as string, 'pops', Math.floor(num(st.pops)));
              if (s.mode === 'coins' && num(st.coins) > 0) api.stat(id as string, 'coins', Math.floor(num(st.coins)));
            }
          });
          api.end();
        },
        hostView() {
          const m = KART_MODES[s.mode];
          return { type: 'kart', title: cfg.name, emoji: cfg.emoji, phase: s.phase, endsAt: s.endsAt, duration: s.duration,
            mode: s.mode, modeName: m.name, modeEmoji: m.emoji, modeBlurb: m.blurb,
            raceId: s.raceId, racers: s.racers, laps: cfg.laps || 3, track: s.track, seed: s.seed };
        },
        playerView(pid) {
          const r = s.racers.find(x => x.id === pid);
          if (!r) return { type: 'wait', msg: "Race in progress: watch the TV, you're in the next one!" };
          const m = KART_MODES[s.mode];
          return { type: 'kart', phase: s.phase, endsAt: s.endsAt, duration: s.duration, mode: s.mode, modeName: m.name, modeBlurb: m.blurb,
            color: r.color, emoji: r.emoji, avatar: r.avatar, name: r.name, raceId: s.raceId, track: s.track, laps: cfg.laps || 3,
            body: r.body, ready: r.ready };
        },
      };
    },
  };
}
