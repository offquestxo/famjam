// Most Likely To: vote for the player who fits the prompt. Match the majority to score.
import type { Prompt, Served } from '@famjam/content';
import type { GameEngine } from '../types.ts';
import { sub } from '../util.ts';
import type { GameMeta } from './meta.ts';

export interface MostLikelyCfg extends GameMeta { rounds?: number; content: Served<Prompt>[] }
interface S {
  phase: 'intro' | 'vote' | 'reveal'; round: number; endsAt: number; duration: number;
  prompts: Prompt[]; votes: Record<string, string>; gained: Record<string, number>; top: string[];
}

export function makeMostLikely(cfg: MostLikelyCfg): GameEngine<S> {
  const rounds = cfg.rounds || 8;
  return {
    init(api) {
      return { phase: 'intro', round: 0, endsAt: 0, duration: 0, prompts: api.draw(cfg.content, rounds), votes: {}, gained: {}, top: [] };
    },
    bind(s, api) {
      function setPhase(p: S['phase'], ms: number) { s.phase = p; s.duration = ms; s.endsAt = api.now + ms; }

      function nextRound() {
        api.clearTimers();
        s.round++;
        if (s.round > rounds) return api.end();
        s.votes = {}; s.gained = {}; s.top = [];
        setPhase('vote', api.T(20000));
        api.timer(s.duration, 'reveal');
      }
      function tally() {
        const t: Record<string, number> = {};
        for (const target of Object.values(s.votes)) t[target] = (t[target] || 0) + 1;
        return t;
      }
      function reveal() {
        api.clearTimers();
        const t = tally();
        const max = Math.max(0, ...Object.values(t));
        s.top = max ? Object.keys(t).filter(k => t[k] === max) : [];
        for (const [pid, target] of Object.entries(s.votes)) if (s.top.includes(target)) {
          s.gained[pid] = 500;
          const p = api.player(pid); if (p) p.score += 500;
        }
        setPhase('reveal', api.T(8000));
        api.timer(s.duration, 'next');
      }
      const allIn = () => { const c = api.connectedPlayers(); return c.length > 0 && c.every(p => p.id in s.votes); };

      return {
        start() { setPhase('intro', api.T(4000)); api.timer(s.duration, 'next'); },
        onTimer(key) { if (key === 'reveal') reveal(); else nextRound(); },
        skip() { if (s.phase === 'vote') reveal(); else nextRound(); },
        onPlayerLeave() { if (s.phase === 'vote' && allIn()) reveal(); },
        onAction(pid, msg) {
          if (msg.t !== 'vote' || s.phase !== 'vote' || pid in s.votes) return false;
          const target = api.player(msg.pid);
          if (!target) return false;
          s.votes[pid] = target.id;
          if (allIn()) reveal();
        },
        hostView() {
          const v: any = { type: 'mostlikely', title: cfg.name, emoji: cfg.emoji, phase: s.phase, round: s.round, rounds, endsAt: s.endsAt, duration: s.duration, blurb: cfg.blurb };
          if (s.phase === 'intro') return v;
          Object.assign(v, { prompt: s.prompts[s.round - 1], done: Object.keys(s.votes), total: api.connectedPlayers().length });
          if (s.phase === 'reveal') {
            const t = tally();
            v.tally = api.players().map(p => ({ ...sub(p), votes: t[p.id] || 0, top: s.top.includes(p.id) })).sort((a, b) => b.votes - a.votes);
            v.board = api.leaderboard().slice(0, 8);
          }
          return v;
        },
        playerView(pid) {
          const v: any = { type: 'mostlikely', phase: s.phase, round: s.round, rounds, endsAt: s.endsAt, duration: s.duration };
          if (s.phase === 'intro') return v;
          Object.assign(v, { prompt: s.prompts[s.round - 1], choices: api.connectedPlayers().map(sub), voted: s.votes[pid] || null });
          if (s.phase === 'reveal') Object.assign(v, { gained: s.gained[pid] || 0, top: s.top.map(id => api.player(id)?.name).filter(Boolean) });
          return v;
        },
      };
    },
  };
}
