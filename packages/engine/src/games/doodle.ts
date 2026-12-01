// Doodle Duel: everyone draws the same prompt, then votes in three categories.
//
// Owner rules (HANDOFF.md, Phase 6):
// - 3 rounds: 1 a normal prompt, 2 a random twist (opposite hand, finish the doodle from a shared
//   squiggle, or draw a player), 3 a prompt written by one of the players.
// - Optional caption, read aloud on the TV. Drawings stay hidden until the vote.
// - Vote separately for Funniest, Best Art and Most Creative: 500 per vote, +250 for the round
//   winner (most total votes), +100 for each category where you voted for its winner.
// - A majority of the other players flagging a drawing, or the host hiding it, means no points for it.
// - Awards: Picasso (Best Art votes), Mad Genius (Most Creative votes), Speed Sketcher (first done).
//
// Drawings are stroke lists (so the TV can play a time-lapse). They live in room blobs
// ('doodle:<pid>'), not the game state, and go to the TV one per message.
import type { Prompt, Served } from '@famjam/content';
import type { GameEngine } from '../types.ts';
import { shuffle, sub } from '../util.ts';
import type { GameMeta } from './meta.ts';
import { cleanDrawing, type Stroke } from './draw.ts';

export interface DoodleCfg extends GameMeta { rounds?: number; content: Served<Prompt>[] }
export const CATS = ['funny', 'art', 'creative'] as const;
export type Cat = typeof CATS[number];
export const CAT_LABEL: Record<Cat, string> = { funny: 'Funniest', art: 'Best Art', creative: 'Most Creative' };
export type Twist = 'opposite' | 'finish' | 'player';
/** What the TV and phones say for each twist (the content filter scans these too). */
export const TWIST_TEXT: Record<Twist, string> = { opposite: '✋ Twist: draw with your other hand!', finish: '🌀 Twist: finish the doodle!', player: '👤 Twist: draw a player!' };
export const VOTE_PTS = 500, WIN_BONUS = 250, WITH_WINNER = 100;
const WRITE_MS = 25000, VOTE_MS = 35000, REVEAL_MS = 12000;
/** Caps on one drawing: keeps a saved drawing and its message to the TV well under the size limits. */
const MAX_STROKES = 2000, MAX_POINTS = 30000, MAX_CAPTION = 60, MAX_PROMPT = 60;

interface S {
  phase: 'intro' | 'write' | 'draw' | 'vote' | 'reveal'; round: number; endsAt: number; duration: number;
  prompts: Prompt[];
  prompt: string; twist: Twist | null; target: string | null; base: Stroke[] | null;
  /** Round 3: who writes the prompt, and whether it was theirs (or a built-in fallback). */
  writer: string | null; written: boolean;
  drew: string[]; captions: Record<string, string>;
  order: string[]; votes: Record<string, Partial<Record<Cat, string>>>;
  flags: Record<string, string[]>; hidden: string[];
  gained: Record<string, number>;
  winners: Record<Cat, string[]>; roundWinners: string[];
}

/** The shared starting squiggle for "finish the doodle" (pure: from the game's random numbers). */
export function squiggle(rng: () => number): Stroke[] {
  const n = 6 + Math.floor(rng() * 4);
  let x = 0.3 + rng() * 0.4, y = 0.3 + rng() * 0.4;
  const p: [number, number][] = [];
  for (let i = 0; i < n; i++) {
    p.push([+x.toFixed(3), +y.toFixed(3)]);
    x = Math.min(0.8, Math.max(0.2, x + (rng() - 0.5) * 0.3));
    y = Math.min(0.8, Math.max(0.2, y + (rng() - 0.5) * 0.3));
  }
  return [{ id: 'base', c: '#111111', w: 6, p }];
}

export function makeDoodle(cfg: DoodleCfg): GameEngine<S> {
  const rounds = cfg.rounds || 3;
  return {
    init(api) {
      return {
        phase: 'intro', round: 0, endsAt: 0, duration: 0, prompts: api.draw(cfg.content, rounds),
        prompt: '', twist: null, target: null, base: null, writer: null, written: false,
        drew: [], captions: {}, order: [], votes: {}, flags: {}, hidden: [], gained: {},
        winners: { funny: [], art: [], creative: [] }, roundWinners: [],
      };
    },
    bind(s, api) {
      function setPhase(p: S['phase'], ms: number) { s.phase = p; s.duration = ms; s.endsAt = api.now + ms; }
      const name = (pid: string | null) => (pid ? api.player(pid)?.name || '' : '');
      const sendImages = () => {
        if (!s.order.length) api.toHost('doodles', { round: s.round, imgs: [] });
        for (const pid of s.order) api.toHost('doodles', { round: s.round, imgs: [{ pid, strokes: api.blob<Stroke[]>('doodle:' + pid) || [] }] });
      };
      const clearImages = () => { for (const pid of s.drew) api.setBlob('doodle:' + pid, undefined); };
      const visible = () => s.order.filter(pid => !s.hidden.includes(pid));
      /** Categories a player still has to vote in (none when every visible drawing is theirs). */
      const toVote = (pid: string): Cat[] => (visible().some(o => o !== pid) ? CATS.filter(c => !s.votes[pid]?.[c]) : []);

      function nextRound() {
        api.clearTimers();
        clearImages();
        s.round++;
        if (s.round > rounds) return api.end();
        Object.assign(s, { drew: [], captions: {}, order: [], votes: {}, flags: {}, hidden: [], gained: {}, winners: { funny: [], art: [], creative: [] }, roundWinners: [] });
        s.twist = null; s.target = null; s.base = null; s.writer = null; s.written = false;
        s.prompt = s.prompts[(s.round - 1) % Math.max(1, s.prompts.length)] || '';
        const conn = api.connectedPlayers();
        if (s.round === 2) {
          const twists: Twist[] = conn.length >= 2 ? ['opposite', 'finish', 'player'] : ['opposite', 'finish'];
          s.twist = twists[Math.floor(api.rng() * twists.length)];
          if (s.twist === 'finish') s.base = squiggle(api.rng);
          if (s.twist === 'player') { s.target = conn[Math.floor(api.rng() * conn.length)].id; s.prompt = `Draw ${name(s.target)}!`; }
        }
        if (s.round === 3 && conn.length) {
          s.writer = conn[Math.floor(api.rng() * conn.length)].id;
          setPhase('write', api.T(WRITE_MS));
          api.timer(s.duration, 'draw');
          return;
        }
        startDraw();
      }
      function startDraw() {
        api.clearTimers();
        // Host setting: 60 s, 80 s, or 0 = until everyone submits (no countdown; the host can skip).
        const secs = api.settings.doodleTime;
        if (secs) { setPhase('draw', api.T(secs * 1000)); api.timer(s.duration, 'vote'); }
        else { s.phase = 'draw'; s.duration = 0; s.endsAt = 0; }
      }
      function startVote() {
        api.clearTimers();
        s.order = shuffle(s.drew, api.rng);
        sendImages();
        if (s.order.length < 2) { setPhase('reveal', api.T(5000)); api.timer(s.duration, 'next'); return; }
        setPhase('vote', api.T(VOTE_MS));
        api.timer(s.duration, 'reveal');
      }
      function reveal() {
        api.clearTimers();
        const shown = visible();
        const tally: Record<string, Record<Cat, number>> = {};
        for (const pid of shown) tally[pid] = { funny: 0, art: 0, creative: 0 };
        for (const v of Object.values(s.votes)) for (const c of CATS) { const t = v[c]; if (t && tally[t]) tally[t][c]++; }
        const add = (pid: string, n: number) => { s.gained[pid] = (s.gained[pid] || 0) + n; };
        for (const [pid, t] of Object.entries(tally)) {
          const n = t.funny + t.art + t.creative;
          if (n) add(pid, n * VOTE_PTS);
          api.stat(pid, 'bestArt', t.art); api.stat(pid, 'creative', t.creative); api.stat(pid, 'funny', t.funny);
        }
        for (const c of CATS) {
          const max = Math.max(0, ...shown.map(pid => tally[pid][c]));
          s.winners[c] = max ? shown.filter(pid => tally[pid][c] === max) : [];
        }
        const totals = shown.map(pid => tally[pid].funny + tally[pid].art + tally[pid].creative);
        const top = Math.max(0, ...totals);
        s.roundWinners = top ? shown.filter((_, i) => totals[i] === top) : [];
        for (const pid of s.roundWinners) add(pid, WIN_BONUS);
        for (const [voter, v] of Object.entries(s.votes)) for (const c of CATS) if (v[c] && s.winners[c].includes(v[c]!)) add(voter, WITH_WINNER);
        for (const [pid, n] of Object.entries(s.gained)) { const p = api.player(pid); if (p) p.score += n; }
        setPhase('reveal', api.T(REVEAL_MS));
        api.timer(s.duration, 'next');
      }
      const allDrew = () => { const c = api.connectedPlayers(); return c.length > 0 && c.every(p => s.drew.includes(p.id)); };
      const allVoted = () => api.connectedPlayers().every(p => toVote(p.id).length === 0);
      /** Majority flag or host hide: the drawing leaves the vote and earns nothing. Votes for it are cleared. */
      function hide(pid: string) {
        if (s.phase !== 'vote' || !s.order.includes(pid) || s.hidden.includes(pid)) return false;
        s.hidden.push(pid);
        for (const v of Object.values(s.votes)) for (const c of CATS) if (v[c] === pid) delete v[c];
        api.toHost('doodleHidden', { round: s.round, pid });
        if (visible().length < 2) reveal(); else if (allVoted()) reveal();
        return true;
      }

      return {
        start() { setPhase('intro', api.T(4000)); api.timer(s.duration, 'next'); },
        onTimer(key) { if (key === 'draw') startDraw(); else if (key === 'vote') startVote(); else if (key === 'reveal') reveal(); else nextRound(); },
        skip() { if (s.phase === 'write') startDraw(); else if (s.phase === 'draw') startVote(); else if (s.phase === 'vote') reveal(); else nextRound(); },
        onHostReconnect() { if (s.order.length) sendImages(); },
        onPlayerLeave(pid) {
          if (s.phase === 'write' && pid === s.writer) startDraw();
          else if (s.phase === 'draw' && allDrew()) startVote();
          else if (s.phase === 'vote' && allVoted()) reveal();
        },
        onHostAction(msg) { if (msg && msg.t === 'hide') return hide(String(msg.pid || '')); return false; },
        onAction(pid, msg) {
          if (s.phase === 'write' && msg.t === 'prompt' && pid === s.writer) {
            const t = String(msg.text || '').replace(/\s+/g, ' ').trim().slice(0, MAX_PROMPT);
            if (!t) return false;
            s.prompt = t; s.written = true;
            startDraw();
          } else if (s.phase === 'draw' && msg.t === 'submit') {
            const drawing = cleanDrawing(msg.strokes, MAX_STROKES, MAX_POINTS);
            if (!drawing || !drawing.length) return false;
            api.setBlob('doodle:' + pid, drawing);
            const cap = String(msg.caption || '').replace(/\s+/g, ' ').trim().slice(0, MAX_CAPTION);
            if (cap) s.captions[pid] = cap; else delete s.captions[pid];
            if (!s.drew.includes(pid)) { if (!s.drew.length) api.stat(pid, 'firstDone', 1); s.drew.push(pid); }
            if (allDrew()) startVote();
          } else if (s.phase === 'vote' && msg.t === 'vote') {
            const c = msg.cat as Cat;
            if (!CATS.includes(c) || msg.pid === pid || !visible().includes(msg.pid) || s.votes[pid]?.[c]) return false;
            (s.votes[pid] ||= {})[c] = msg.pid;
            if (allVoted()) reveal();
          } else if (s.phase === 'vote' && msg.t === 'flag') {
            const target = String(msg.pid || '');
            if (target === pid || !visible().includes(target)) return false;
            const f = (s.flags[target] ||= []);
            if (f.includes(pid)) return false;
            f.push(pid);
            const voters = api.connectedPlayers().filter(p => p.id !== target).length;
            if (f.length * 2 > voters) hide(target);
          } else return false;
        },
        hostView() {
          const v: any = { type: 'doodle', title: cfg.name, emoji: cfg.emoji, phase: s.phase, round: s.round, rounds, endsAt: s.endsAt, duration: s.duration, blurb: cfg.blurb };
          if (s.phase === 'intro') return v;
          const writer = s.writer ? api.player(s.writer) : null;
          Object.assign(v, { twist: s.twist, twistText: s.twist ? TWIST_TEXT[s.twist] : null, writer: writer ? sub(writer) : null });
          if (s.phase === 'write') return v;
          Object.assign(v, { prompt: s.prompt, written: s.written, base: s.base });
          v.total = api.connectedPlayers().length;
          v.done = s.phase === 'draw' ? s.drew.slice() : Object.keys(s.votes).filter(id => toVote(id).length === 0);
          if (s.phase !== 'draw') v.order = s.order.map((pid, i) => {
            const p = api.player(pid);
            const o: any = { pid, num: i + 1, caption: s.captions[pid] || null, hidden: s.hidden.includes(pid), flags: (s.flags[pid] || []).length };
            if (s.phase === 'reveal') {
              const votes: Record<Cat, number> = { funny: 0, art: 0, creative: 0 };
              for (const vv of Object.values(s.votes)) for (const c of CATS) if (vv[c] === pid) votes[c]++;
              Object.assign(o, { by: p ? sub(p) : null, votes, won: CATS.filter(c => s.winners[c].includes(pid)), roundWinner: s.roundWinners.includes(pid), gained: s.gained[pid] || 0 });
            }
            return o;
          });
          if (s.phase === 'reveal') v.board = api.leaderboard().slice(0, 8);
          return v;
        },
        playerView(pid) {
          const v: any = { type: 'doodle', phase: s.phase, round: s.round, rounds, endsAt: s.endsAt, duration: s.duration };
          if (s.phase === 'intro') return v;
          v.twist = s.twist; v.twistText = s.twist ? TWIST_TEXT[s.twist] : null;
          if (s.phase === 'write') { Object.assign(v, { writer: pid === s.writer, writerName: name(s.writer) }); return v; }
          v.prompt = s.target === pid ? 'Draw yourself!' : s.prompt;
          v.writtenBy = s.written ? name(s.writer) : null;
          if (s.phase === 'draw') Object.assign(v, { submitted: s.drew.includes(pid), base: s.base });
          if (s.phase === 'vote') Object.assign(v, {
            choices: s.order.filter(id => !s.hidden.includes(id)).map(id => ({ pid: id, num: s.order.indexOf(id) + 1, mine: id === pid, flagged: (s.flags[id] || []).includes(pid) })),
            voted: s.votes[pid] || {}, left: toVote(pid),
          });
          if (s.phase === 'reveal') v.gained = s.gained[pid] || 0;
          return v;
        },
      };
    },
  };
}

