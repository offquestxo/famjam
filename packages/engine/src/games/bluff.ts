// Bluffing game: everyone writes a fake answer, then votes for the real one.
import type { BluffItem, Served } from '@famjam/content';
import type { GameEngine } from '../types.ts';
import { shuffle, norm, sub } from '../util.ts';
import type { GameMeta } from './meta.ts';

export interface BluffCfg extends GameMeta { rounds?: number; writeTime?: number; content: Served<BluffItem>[] }
interface Option { id: string; text: string; authors: string[]; truth: boolean }
interface S {
  phase: 'intro' | 'write' | 'vote' | 'reveal'; round: number; endsAt: number; duration: number;
  prompts: BluffItem[];
  writes: Record<string, string>; rejected: string[]; votes: Record<string, string>;
  options: Option[]; results: Record<string, number> | null;
}

export function makeBluff(cfg: BluffCfg): GameEngine<S> {
  const rounds = cfg.rounds || 5;
  return {
    init(api) {
      return { phase: 'intro', round: 0, endsAt: 0, duration: 0, prompts: api.draw(cfg.content, rounds), writes: {}, rejected: [], votes: {}, options: [], results: null };
    },
    bind(s, api) {
      const cur = () => s.prompts[s.round - 1];
      function setPhase(p: S['phase'], ms: number) { s.phase = p; s.duration = ms; s.endsAt = api.now + ms; }
      const isTruth = (text: string) => [cur().a, ...(cur().alt || [])].some(t => norm(t) === norm(text));

      function nextRound() {
        api.clearTimers();
        s.round++;
        if (s.round > rounds) return api.end();
        s.writes = {}; s.rejected = []; s.votes = {}; s.options = []; s.results = null;
        setPhase('write', api.T(cfg.writeTime || 60000));
        api.timer(s.duration, 'vote');
      }

      // Every option is shown the same way, so the real answer doesn't stand out: content
      // answers are stored lowercase, while phones capitalise what players type.
      const tidy = (t: string) => { const x = t.trim().replace(/\s+/g, ' ').replace(/[.!]+$/, ''); return x.charAt(0).toUpperCase() + x.slice(1); };

      function startVote() {
        api.clearTimers();
        const groups = new Map<string, Option>();
        for (const [pid, text] of Object.entries(s.writes)) {
          const k = norm(text);
          if (!groups.has(k)) groups.set(k, { id: 'o' + groups.size, text: tidy(text), authors: [], truth: false });
          groups.get(k)!.authors.push(pid);
        }
        s.options = shuffle([...groups.values(), { id: 'truth', text: tidy(cur().a), authors: [], truth: true }], api.rng);
        setPhase('vote', api.T(30000));
        api.timer(s.duration, 'reveal');
      }

      function reveal() {
        api.clearTimers();
        const gained: Record<string, number> = {};
        const add = (pid: string, n: number) => { gained[pid] = (gained[pid] || 0) + n; };
        for (const [pid, oid] of Object.entries(s.votes)) {
          const o = s.options.find(x => x.id === oid);
          if (!o) continue;
          if (o.truth) { add(pid, 1000); api.stat(pid, 'found', 1); }
          else o.authors.forEach(a => { add(a, 500); api.stat(a, 'fooled', 1); });
        }
        for (const [pid, n] of Object.entries(gained)) { const p = api.player(pid); if (p) p.score += n; }
        s.results = gained;
        setPhase('reveal', api.T(12000));
        api.timer(s.duration, 'next');
      }

      const everyoneWrote = () => { const c = api.connectedPlayers(); return c.length > 0 && c.every(p => p.id in s.writes); };
      const canVote = (pid: string) => s.options.some(o => !o.authors.includes(pid));
      const allVoted = () => { const c = api.connectedPlayers().filter(p => canVote(p.id)); return c.every(p => p.id in s.votes); };

      return {
        start() { setPhase('intro', api.T(4000)); api.timer(s.duration, 'next'); },
        onTimer(key) { if (key === 'vote') startVote(); else if (key === 'reveal') reveal(); else nextRound(); },
        skip() { if (s.phase === 'write') startVote(); else if (s.phase === 'vote') reveal(); else nextRound(); },
        onPlayerLeave() { if (s.phase === 'write' && everyoneWrote()) startVote(); else if (s.phase === 'vote' && allVoted()) reveal(); },
        onAction(pid, msg) {
          if (s.phase === 'write' && msg.t === 'write') {
            const text = String(msg.text || '').replace(/\s+/g, ' ').trim().slice(0, 40);
            if (!text) return false;
            if (isTruth(text)) { if (!s.rejected.includes(pid)) { s.rejected.push(pid); api.stat(pid, 'typedTruth', 1); } return; }
            s.rejected = s.rejected.filter(x => x !== pid);
            s.writes[pid] = text;
            if (everyoneWrote()) startVote();
          } else if (s.phase === 'vote' && msg.t === 'vote') {
            const o = s.options.find(x => x.id === msg.id);
            if (!o || o.authors.includes(pid) || pid in s.votes) return false;
            s.votes[pid] = o.id;
            if (allVoted()) reveal();
          } else return false;
        },
        hostView() {
          const v: any = { type: 'bluff', title: cfg.name, emoji: cfg.emoji, phase: s.phase, round: s.round, rounds, endsAt: s.endsAt, duration: s.duration, blurb: cfg.blurb };
          if (s.phase === 'intro') return v;
          v.prompt = cur().q;
          v.done = s.phase === 'write' ? Object.keys(s.writes) : Object.keys(s.votes);
          v.total = api.connectedPlayers().length;
          if (s.phase === 'vote') v.options = s.options.map(o => ({ id: o.id, text: o.text }));
          if (s.phase === 'reveal') {
            v.options = s.options.map(o => ({
              id: o.id, text: o.text, truth: o.truth,
              authors: o.authors.map(a => api.player(a)).filter(p => !!p).map(sub),
              voters: Object.entries(s.votes).filter(([, oid]) => oid === o.id).map(([pid]) => api.player(pid)).filter(p => !!p).map(sub),
            }));
            v.board = api.leaderboard().slice(0, 8);
          }
          return v;
        },
        playerView(pid) {
          const v: any = { type: 'bluff', phase: s.phase, round: s.round, rounds, endsAt: s.endsAt, duration: s.duration };
          if (s.phase === 'intro') return v;
          v.prompt = cur().q;
          if (s.phase === 'write') Object.assign(v, { submitted: s.writes[pid] || null, rejected: s.rejected.includes(pid) });
          if (s.phase === 'vote') Object.assign(v, { options: s.options.filter(o => !o.authors.includes(pid)).map(o => ({ id: o.id, text: o.text })), voted: s.votes[pid] || null });
          if (s.phase === 'reveal') Object.assign(v, { truth: cur().a, gained: (s.results && s.results[pid]) || 0 });
          return v;
        },
      };
    },
  };
}
