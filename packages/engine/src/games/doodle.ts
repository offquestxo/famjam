// Doodle Duel: everyone draws the same prompt, then votes for the best drawing.
// Drawings are large, so they live in room blobs ('doodle:<pid>'), not in the game state,
// and go to the TV one image per message so no single message gets large.
import type { Prompt, Served } from '@famjam/content';
import type { GameEngine } from '../types.ts';
import { shuffle, sub } from '../util.ts';
import type { GameMeta } from './meta.ts';
import { cleanDrawing, type Stroke } from './draw.ts';

export interface DoodleCfg extends GameMeta { rounds?: number; content: Served<Prompt>[] }
interface S {
  phase: 'intro' | 'draw' | 'vote' | 'reveal'; round: number; endsAt: number; duration: number;
  prompts: Prompt[]; drew: string[]; order: string[]; votes: Record<string, string>; gained: Record<string, number>;
}
/** Caps on one drawing: keeps a saved drawing and its message to the TV well under the size limits. */
const MAX_STROKES = 2000, MAX_POINTS = 30000;

export function makeDoodle(cfg: DoodleCfg): GameEngine<S> {
  const rounds = cfg.rounds || 3;
  return {
    init(api) {
      return { phase: 'intro', round: 0, endsAt: 0, duration: 0, prompts: api.draw(cfg.content, rounds), drew: [], order: [], votes: {}, gained: {} };
    },
    bind(s, api) {
      function setPhase(p: S['phase'], ms: number) { s.phase = p; s.duration = ms; s.endsAt = api.now + ms; }
      const sendImages = () => {
        if (!s.order.length) api.toHost('doodles', { round: s.round, imgs: [] });
        for (const pid of s.order) api.toHost('doodles', { round: s.round, imgs: [{ pid, strokes: api.blob<Stroke[]>('doodle:' + pid) || [] }] });
      };
      const clearImages = () => { for (const pid of s.drew) api.setBlob('doodle:' + pid, undefined); };

      function nextRound() {
        api.clearTimers();
        clearImages();
        s.round++;
        if (s.round > rounds) return api.end();
        s.drew = []; s.order = []; s.votes = {}; s.gained = {};
        // Host setting: 60 s, 80 s, or 0 = until everyone submits (no countdown; the host can skip).
        const secs = api.settings.doodleTime;
        if (secs) { setPhase('draw', api.T(secs * 1000)); api.timer(s.duration, 'vote'); }
        else { s.phase = 'draw'; s.duration = 0; s.endsAt = 0; }
      }
      function startVote() {
        api.clearTimers();
        s.order = shuffle(s.drew, api.rng);
        if (s.order.length < 2) { setPhase('reveal', api.T(5000)); api.timer(s.duration, 'next'); sendImages(); return; }
        sendImages();
        setPhase('vote', api.T(25000));
        api.timer(s.duration, 'reveal');
      }
      function reveal() {
        api.clearTimers();
        for (const target of Object.values(s.votes)) s.gained[target] = (s.gained[target] || 0) + 500;
        for (const [pid, n] of Object.entries(s.gained)) { const p = api.player(pid); if (p) p.score += n; }
        setPhase('reveal', api.T(9000));
        api.timer(s.duration, 'next');
      }
      const allDrew = () => { const c = api.connectedPlayers(); return c.length > 0 && c.every(p => s.drew.includes(p.id)); };
      const allVoted = () => api.connectedPlayers().every(p => p.id in s.votes || !s.order.some(o => o !== p.id));

      return {
        start() { setPhase('intro', api.T(4000)); api.timer(s.duration, 'next'); },
        onTimer(key) { if (key === 'vote') startVote(); else if (key === 'reveal') reveal(); else nextRound(); },
        skip() { if (s.phase === 'draw') startVote(); else if (s.phase === 'vote') reveal(); else nextRound(); },
        onHostReconnect() { if (s.order.length) sendImages(); },
        onPlayerLeave() { if (s.phase === 'draw' && allDrew()) startVote(); else if (s.phase === 'vote' && allVoted()) reveal(); },
        onAction(pid, msg) {
          if (s.phase === 'draw' && msg.t === 'submit') {
            const drawing = cleanDrawing(msg.strokes, MAX_STROKES, MAX_POINTS);
            if (!drawing || !drawing.length) return false;
            api.setBlob('doodle:' + pid, drawing);
            if (!s.drew.includes(pid)) { if (!s.drew.length) api.stat(pid, 'firstDone', 1); s.drew.push(pid); }
            if (allDrew()) startVote();
          } else if (s.phase === 'vote' && msg.t === 'vote') {
            if (msg.pid === pid || !s.order.includes(msg.pid) || pid in s.votes) return false;
            s.votes[pid] = msg.pid;
            if (allVoted()) reveal();
          } else return false;
        },
        hostView() {
          const v: any = { type: 'doodle', title: cfg.name, emoji: cfg.emoji, phase: s.phase, round: s.round, rounds, endsAt: s.endsAt, duration: s.duration, blurb: cfg.blurb };
          if (s.phase === 'intro') return v;
          v.prompt = s.prompts[s.round - 1];
          v.total = api.connectedPlayers().length;
          v.done = s.phase === 'draw' ? s.drew.slice() : Object.keys(s.votes);
          if (s.phase !== 'draw') v.order = s.order.map((pid, i) => {
            const p = api.player(pid);
            const o: any = { pid, num: i + 1 };
            if (s.phase === 'reveal') Object.assign(o, { by: p ? sub(p) : null, votes: Object.values(s.votes).filter(t => t === pid).length });
            return o;
          });
          if (s.phase === 'reveal') v.board = api.leaderboard().slice(0, 8);
          return v;
        },
        playerView(pid) {
          const v: any = { type: 'doodle', phase: s.phase, round: s.round, rounds, endsAt: s.endsAt, duration: s.duration };
          if (s.phase === 'intro') return v;
          v.prompt = s.prompts[s.round - 1];
          if (s.phase === 'draw') v.submitted = s.drew.includes(pid);
          if (s.phase === 'vote') Object.assign(v, { choices: s.order.map((id, i) => ({ pid: id, num: i + 1, mine: id === pid })), voted: s.votes[pid] || null });
          if (s.phase === 'reveal') v.gained = s.gained[pid] || 0;
          return v;
        },
      };
    },
  };
}
