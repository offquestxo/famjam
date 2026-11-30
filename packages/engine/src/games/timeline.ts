// Timeline: tap events in the order they happened.
import type { TimelineSet, Served } from '@famjam/content';
import type { GameEngine } from '../types.ts';
import { shuffle, sub } from '../util.ts';
import type { GameMeta } from './meta.ts';

export interface TimelineCfg extends GameMeta { rounds?: number; time?: number; content: Served<TimelineSet>[] }
interface Item { id: string; text: string }
interface S {
  phase: 'intro' | 'order' | 'reveal'; round: number; endsAt: number; duration: number;
  sets: TimelineSet[]; items: Item[]; orders: Record<string, string[]>; gained: Record<string, number>;
}

export function makeTimeline(cfg: TimelineCfg): GameEngine<S> {
  const rounds = cfg.rounds || 5;
  return {
    init(api) {
      return { phase: 'intro', round: 0, endsAt: 0, duration: 0, sets: api.draw(cfg.content, rounds), items: [], orders: {}, gained: {} };
    },
    bind(s, api) {
      function setPhase(p: S['phase'], ms: number) { s.phase = p; s.duration = ms; s.endsAt = api.now + ms; }
      const set = () => s.sets[s.round - 1];

      function nextRound() {
        api.clearTimers();
        s.round++;
        if (s.round > rounds) return api.end();
        const items = set().items.map((text, i) => ({ id: 'e' + i, text }));
        // Shuffle until the display order differs from the answer.
        let sh: Item[]; do { sh = shuffle(items, api.rng); } while (sh.every((x, i) => x.id === 'e' + i));
        s.items = sh;
        s.orders = {}; s.gained = {};
        setPhase('order', api.T(cfg.time || 45000));
        api.timer(s.duration, 'reveal');
      }
      function reveal() {
        api.clearTimers();
        for (const [pid, ids] of Object.entries(s.orders)) {
          const right = ids.filter((id, i) => id === 'e' + i).length;
          const pts = right * 250 + (right === ids.length ? 500 : 0);
          s.gained[pid] = pts;
          const p = api.player(pid); if (p) p.score += pts;
        }
        setPhase('reveal', api.T(9000));
        api.timer(s.duration, 'next');
      }
      const allIn = () => { const c = api.connectedPlayers(); return c.length > 0 && c.every(p => p.id in s.orders); };

      return {
        start() { setPhase('intro', api.T(4000)); api.timer(s.duration, 'next'); },
        onTimer(key) { if (key === 'reveal') reveal(); else nextRound(); },
        skip() { if (s.phase === 'order') reveal(); else nextRound(); },
        onPlayerLeave() { if (s.phase === 'order' && allIn()) reveal(); },
        onAction(pid, msg) {
          if (msg.t !== 'order' || s.phase !== 'order' || pid in s.orders || !Array.isArray(msg.ids)) return false;
          const ids: string[] = msg.ids.map(String);
          if (ids.length !== s.items.length || new Set(ids).size !== ids.length || !ids.every(id => s.items.some(x => x.id === id))) return false;
          s.orders[pid] = ids;
          if (ids.every((id, i) => id === 'e' + i)) { api.stat(pid, 'perfect', 1); api.stat(pid, 'perfectMs', api.now - (s.endsAt - s.duration), 'min'); }
          if (allIn()) reveal();
        },
        hostView() {
          const v: any = { type: 'timeline', title: cfg.name, emoji: cfg.emoji, phase: s.phase, round: s.round, rounds, endsAt: s.endsAt, duration: s.duration, blurb: cfg.blurb };
          if (s.phase === 'intro') return v;
          Object.assign(v, { setTitle: set().title, items: s.items, done: Object.keys(s.orders), total: api.connectedPlayers().length });
          if (s.phase === 'reveal') Object.assign(v, {
            correct: set().items,
            results: api.players().filter(p => p.id in s.orders).map(p => ({ ...sub(p), gained: s.gained[p.id] || 0, right: s.orders[p.id].filter((id, i) => id === 'e' + i).length })),
            board: api.leaderboard().slice(0, 8),
          });
          return v;
        },
        playerView(pid) {
          const v: any = { type: 'timeline', phase: s.phase, round: s.round, rounds, endsAt: s.endsAt, duration: s.duration };
          if (s.phase === 'intro') return v;
          Object.assign(v, { setTitle: set().title, items: s.items, submitted: pid in s.orders });
          if (s.phase === 'reveal') Object.assign(v, { correct: set().items, gained: s.gained[pid] || 0, mine: (s.orders[pid] || []).map(id => s.items.find(x => x.id === id)!.text) });
          return v;
        },
      };
    },
  };
}
