// Sketch & Guess: one player draws on their phone (streamed live to the TV),
// everyone else types guesses. Faster correct guesses score more.
// Strokes live in the 'strokes' room blob so a TV that reconnects (or a room that
// wakes from hibernation) can redraw the picture so far.
import type { SketchWord, Served } from '@famjam/content';
import type { GameEngine } from '../types.ts';
import { shuffle, norm, sub } from '../util.ts';
import type { GameMeta } from './meta.ts';
import { cleanStroke, type Stroke } from './draw.ts';
export type { Stroke } from './draw.ts';

export interface SketchCfg extends GameMeta { maxRounds?: number; content: Served<SketchWord>[] }
interface S {
  phase: 'intro' | 'draw' | 'reveal'; round: number; endsAt: number; duration: number;
  drawers: string[]; rounds: number; words: SketchWord[];
  correct: Record<string, number>; feed: any[]; hintLevel: number; guessesBy: Record<string, string[]>;
  points: number;
}
const MAX_STROKES = 4000;
/** Total stored points per drawing, to keep the saved picture well under the storage value limit. */
const MAX_POINTS = 80000;

export function makeSketch(cfg: SketchCfg): GameEngine<S> {
  return {
    init(api) {
      const drawers = shuffle(api.connectedPlayers().map(p => p.id), api.rng).slice(0, cfg.maxRounds || 8);
      return {
        phase: 'intro', round: 0, endsAt: 0, duration: 0, drawers, rounds: drawers.length, words: api.draw(cfg.content, drawers.length),
        correct: {}, feed: [], hintLevel: 0, guessesBy: {}, points: 0,
      };
    },
    bind(s, api) {
      function setPhase(p: S['phase'], ms: number) { s.phase = p; s.duration = ms; s.endsAt = api.now + ms; }
      const word = () => s.words[s.round - 1];
      const drawer = () => s.drawers[s.round - 1];
      const answers = () => [word().w, ...(word().alt || [])].map(norm);
      const strokes = () => api.blob<Stroke[]>('strokes') || [];

      function hint() {
        const w = word().w;
        return w.split('').map((ch, i) => (ch === ' ' ? ' ' : (s.hintLevel > 0 && i === 0) || (s.hintLevel > 1 && i === w.length - 1) ? ch.toUpperCase() : '_')).join('');
      }

      function nextRound() {
        api.clearTimers();
        s.round++;
        // Skip drawers who have left.
        while (s.round <= s.rounds && !api.player(drawer())?.connected) s.round++;
        if (s.round > s.rounds) return api.end();
        api.setBlob('strokes', []); s.points = 0;
        s.correct = {}; s.feed = []; s.hintLevel = 0; s.guessesBy = {};
        api.toHost('sketchSync', { round: s.round, strokes: [] });
        setPhase('draw', api.T(80000));
        api.timer(s.duration * 0.5, 'hint1');
        api.timer(s.duration * 0.75, 'hint2');
        api.timer(s.duration, 'reveal');
      }
      function reveal() {
        api.clearTimers();
        setPhase('reveal', api.T(6000));
        api.timer(s.duration, 'next');
      }
      const guessers = () => api.connectedPlayers().filter(p => p.id !== drawer());

      return {
        start() { setPhase('intro', api.T(4000)); api.timer(s.duration, 'next'); },
        onTimer(key) {
          if (key === 'hint1') s.hintLevel = 1;
          else if (key === 'hint2') s.hintLevel = 2;
          else if (key === 'reveal') reveal();
          else nextRound();
        },
        skip() { if (s.phase === 'draw') reveal(); else nextRound(); },
        onHostReconnect() { api.toHost('sketchSync', { round: s.round, strokes: strokes() }); },
        onPlayerLeave(pid) {
          if (s.phase === 'draw' && pid === drawer()) reveal();
          else if (s.phase === 'draw' && guessers().length && guessers().every(p => p.id in s.correct)) reveal();
        },
        onFast(pid, msg) {
          if (s.phase !== 'draw' || pid !== drawer()) return false;
          if (msg.t === 'stroke') {
            const st = cleanStroke(msg.s);
            if (!st) return false;
            api.toHost('sketch', { t: 'stroke', s: st });
            const cur = strokes();
            if (cur.length < MAX_STROKES && s.points + st.p.length <= MAX_POINTS) {
              api.setBlob('strokes', [...cur, st]);
              s.points += st.p.length;
              return true;
            }
          } else if (msg.t === 'undo') {
            // Undo removes every live segment of that stroke.
            const id = String(msg.id || '').slice(0, 20), cur = strokes(), keep = cur.filter(x => x.id !== id);
            if (keep.length === cur.length) return false;
            api.setBlob('strokes', keep); s.points = keep.reduce((n, x) => n + x.p.length, 0);
            api.toHost('sketch', { t: 'undo', id });
            return true;
          } else if (msg.t === 'clear') {
            api.setBlob('strokes', []); s.points = 0;
            api.toHost('sketch', { t: 'clear' });
            return true;
          }
          return false;
        },
        onAction(pid, msg) {
          if (msg.t !== 'guess' || s.phase !== 'draw' || pid === drawer() || pid in s.correct) return false;
          const text = String(msg.text || '').replace(/\s+/g, ' ').trim().slice(0, 30);
          if (!text) return false;
          const p = api.player(pid);
          if (!p) return false;
          s.guessesBy[pid] = [...(s.guessesBy[pid] || []), text].slice(-5);
          if (answers().includes(norm(text))) {
            const left = Math.max(0, s.endsAt - api.now) / s.duration;
            const pts = 300 + Math.round(700 * left);
            s.correct[pid] = pts;
            p.score += pts;
            const d = api.player(drawer()); if (d) { d.score += 200; api.stat(d.id, 'drawnGuessed', 1); }
            api.stat(pid, 'guessed', 1);
            api.stat(pid, 'guessMs', api.now - (s.endsAt - s.duration), 'min');
            s.feed.push({ ...sub(p), correct: true });
            if (guessers().every(g => g.id in s.correct)) reveal();
          } else s.feed.push({ ...sub(p), text });
          s.feed = s.feed.slice(-14);
        },
        hostView() {
          const v: any = { type: 'sketch', title: cfg.name, emoji: cfg.emoji, phase: s.phase, round: s.round, rounds: s.rounds, endsAt: s.endsAt, duration: s.duration, blurb: cfg.blurb };
          if (s.phase === 'intro') return v;
          const d = api.player(drawer());
          Object.assign(v, { drawer: d ? sub(d) : null, hint: hint(), letters: word().w.length, category: word().c || null, feed: s.feed, correctCount: Object.keys(s.correct).length, guessers: guessers().length });
          if (s.phase === 'reveal') Object.assign(v, { word: word().w, board: api.leaderboard().slice(0, 8) });
          return v;
        },
        playerView(pid) {
          const v: any = { type: 'sketch', phase: s.phase, round: s.round, rounds: s.rounds, endsAt: s.endsAt, duration: s.duration };
          if (s.phase === 'intro') return v;
          const d = api.player(drawer());
          v.drawerName = d ? d.name : '';
          if (pid === drawer()) Object.assign(v, { role: 'drawer', word: word().w, category: word().c || null, correctCount: Object.keys(s.correct).length });
          else Object.assign(v, { role: 'guesser', hint: hint(), correct: pid in s.correct, gained: s.correct[pid] || 0, mine: s.guessesBy[pid] || [] });
          if (s.phase === 'reveal') v.word = word().w;
          return v;
        },
      };
    },
  };
}
