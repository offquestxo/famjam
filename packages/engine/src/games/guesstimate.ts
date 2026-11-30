// Guesstimate: guess a number, closest wins.
import type { GuessItem, Served } from '@famjam/content';
import type { GameEngine } from '../types.ts';
import { sub } from '../util.ts';
import type { GameMeta } from './meta.ts';

export interface GuesstimateCfg extends GameMeta { rounds?: number; content: Served<GuessItem>[] }
interface Ranked { pid: string; n: number; off: number; place: number; gained: number }
interface S {
  phase: 'intro' | 'guess' | 'reveal'; round: number; endsAt: number; duration: number;
  qs: GuessItem[]; guesses: Record<string, number>; ranked: Ranked[];
}
const PRIZES = [1000, 600, 300];

export function makeGuesstimate(cfg: GuesstimateCfg): GameEngine<S> {
  const rounds = cfg.rounds || 7;
  return {
    init(api) {
      return { phase: 'intro', round: 0, endsAt: 0, duration: 0, qs: api.draw(cfg.content, rounds), guesses: {}, ranked: [] };
    },
    bind(s, api) {
      function setPhase(p: S['phase'], ms: number) { s.phase = p; s.duration = ms; s.endsAt = api.now + ms; }
      const q = () => s.qs[s.round - 1];

      function nextRound() {
        api.clearTimers();
        s.round++;
        if (s.round > rounds) return api.end();
        s.guesses = {}; s.ranked = [];
        setPhase('guess', api.T(30000));
        api.timer(s.duration, 'reveal');
      }
      function reveal() {
        api.clearTimers();
        const a = q().a;
        const list = Object.entries(s.guesses).map(([pid, n]) => ({ pid, n, off: Math.abs(n - a), place: 0, gained: 0 })).sort((x, y) => x.off - y.off);
        // Ties share a place.
        let place = 0;
        list.forEach((g, i) => { if (i > 0 && g.off !== list[i - 1].off) place = i; g.place = place; g.gained = (PRIZES[place] || 0) + (g.off === 0 ? 500 : 0); });
        for (const g of list) {
          const p = api.player(g.pid); if (p) p.score += g.gained;
          if (g.place === 0) api.stat(g.pid, 'closest', 1);
          if (g.off === 0) api.stat(g.pid, 'exact', 1);
          api.stat(g.pid, 'wildPct', Math.round(100 * g.off / Math.max(1, Math.abs(a))), 'max');
        }
        s.ranked = list;
        setPhase('reveal', api.T(9000));
        api.timer(s.duration, 'next');
      }
      const allIn = () => { const c = api.connectedPlayers(); return c.length > 0 && c.every(p => p.id in s.guesses); };

      return {
        start() { setPhase('intro', api.T(4000)); api.timer(s.duration, 'next'); },
        onTimer(key) { if (key === 'reveal') reveal(); else nextRound(); },
        skip() { if (s.phase === 'guess') reveal(); else nextRound(); },
        onPlayerLeave() { if (s.phase === 'guess' && allIn()) reveal(); },
        onAction(pid, msg) {
          if (msg.t !== 'guess' || s.phase !== 'guess' || pid in s.guesses) return false;
          const n = Number(String(msg.n).replace(/[, ]/g, ''));
          if (!Number.isFinite(n) || Math.abs(n) > 1e12) return false;
          s.guesses[pid] = n;
          if (allIn()) reveal();
        },
        hostView() {
          const v: any = { type: 'guesstimate', title: cfg.name, emoji: cfg.emoji, phase: s.phase, round: s.round, rounds, endsAt: s.endsAt, duration: s.duration, blurb: cfg.blurb };
          if (s.phase === 'intro') return v;
          Object.assign(v, { q: q().q, unit: q().u || '', done: Object.keys(s.guesses), total: api.connectedPlayers().length });
          if (s.phase === 'reveal') Object.assign(v, {
            answer: q().a, note: q().note || null,
            ranked: s.ranked.map(g => { const p = api.player(g.pid); return p ? { ...sub(p), n: g.n, place: g.place, gained: g.gained } : null; }).filter(Boolean),
            board: api.leaderboard().slice(0, 8),
          });
          return v;
        },
        playerView(pid) {
          const v: any = { type: 'guesstimate', phase: s.phase, round: s.round, rounds, endsAt: s.endsAt, duration: s.duration };
          if (s.phase === 'intro') return v;
          Object.assign(v, { q: q().q, unit: q().u || '', guess: pid in s.guesses ? s.guesses[pid] : null });
          if (s.phase === 'reveal') { const g = s.ranked.find(x => x.pid === pid); Object.assign(v, { answer: q().a, gained: g ? g.gained : 0, place: g ? g.place + 1 : null }); }
          return v;
        },
      };
    },
  };
}
