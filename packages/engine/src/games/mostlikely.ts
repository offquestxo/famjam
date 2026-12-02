// Most Likely To (owner spec, HANDOFF.md section 6; built in Phase 7a).
// 10 rounds, 15 s votes, self-votes allowed. Everyone votes for a player and predicts how many votes
// they'll get themselves. Counts only are ever shown, never who voted for whom. A tie at the top goes
// to a 10 s runoff between the tied players. The picked player gets a 20 s "defend yourself" countdown
// on the TV. Prompts come from the host's packs plus the family's own prompts (custom content); a
// bonus "Who wrote this?" round at the end asks who wrote one of the players' prompts. No host voice.
// The end screen is a yearbook page of every title each player earned.
import type { Prompt, Served } from '@famjam/content';
import type { GameEngine } from '../types.ts';
import { sub } from '../util.ts';
import type { GameMeta } from './meta.ts';

export interface MostLikelyCfg extends GameMeta { rounds?: number; content: Served<Prompt>[] }

/** Points (owner, Phase 7 plan). WROTE (guessing who wrote the bonus prompt) is a DRAFT value. */
export const ML_POINTS = { match: 500, predictExact: 300, predictNear: 100, perVote: 50, wrote: 300 };
/** Times in ms (owner spec). */
export const ML_TIME = { intro: 4000, vote: 15000, runoff: 10000, reveal: 7000, defend: 20000, wrote: 15000, wroteReveal: 7000 };
/** Players needed for the Who wrote this? round (as for Know Your Family). */
const WROTE_MIN_PLAYERS = 3;

interface Card { text: string; by: string | null }
interface Gain { match: number; predict: number; picked: number; total: number }
interface S {
  phase: 'intro' | 'vote' | 'runoff' | 'reveal' | 'defend' | 'wrote' | 'wroteReveal';
  round: number; rounds: number; endsAt: number; duration: number;
  prompts: Card[];
  votes: Record<string, string>; predicts: Record<string, number>;
  /** Runoff: the tied players, and the new votes. */
  among: string[]; runoff: Record<string, string> | null;
  counts: Record<string, number>; top: string[]; gained: Record<string, Gain>;
  /** Yearbook: titles each player earned (prompt text). */
  titles: Record<string, string[]>;
  /** The bonus round's prompt (a player's own), chosen at the start and kept out of the normal rounds. */
  wrote: { text: string; by: string } | null; wroteVotes: Record<string, string>; wroteRight: string[];
}

/** Title for the yearbook: the prompt as written, without a trailing ellipsis. */
const title = (t: string) => t.trim().replace(/[.…]+$/, '');

export function makeMostLikely(cfg: MostLikelyCfg): GameEngine<S> {
  return {
    init(api) {
      // The family's own prompts join the pack prompts. A player-written one may be held back for the bonus round.
      const custom = api.custom('prompt');
      const connected = new Set(api.connectedPlayers().map(p => p.id));
      const mine = custom.filter(c => c.pid && connected.has(c.pid));
      const wroteItem = connected.size >= WROTE_MIN_PLAYERS && mine.length ? mine[Math.floor(api.rng() * mine.length)] : null;
      const pool: Served<Prompt>[] = [
        ...cfg.content,
        ...custom.filter(c => c !== wroteItem).map(c => ({ id: 'custom/' + c.id, pack: 'custom', ageTier: 'all' as const, payload: c.text })),
      ];
      const want = cfg.rounds || 10;
      const byText = new Map(custom.map(c => [c.text, c.pid || null]));
      const prompts = api.draw(pool, want).map(text => ({ text, by: byText.get(text) ?? null }));
      return {
        phase: 'intro', round: 0, rounds: prompts.length, endsAt: 0, duration: 0, prompts,
        votes: {}, predicts: {}, among: [], runoff: null, counts: {}, top: [], gained: {}, titles: {},
        wrote: wroteItem ? { text: wroteItem.text, by: wroteItem.pid! } : null, wroteVotes: {}, wroteRight: [],
      };
    },
    bind(s, api) {
      function setPhase(p: S['phase'], ms: number) { s.phase = p; s.duration = ms; s.endsAt = api.now + ms; }
      const card = () => s.prompts[s.round - 1];
      const add = (pid: string, n: number) => { const p = api.player(pid); if (p && n) p.score += n; };

      function nextRound() {
        api.clearTimers();
        s.round++;
        if (s.round > s.rounds) return s.wrote && api.connectedPlayers().length >= WROTE_MIN_PLAYERS ? startWrote() : finish();
        s.votes = {}; s.predicts = {}; s.among = []; s.runoff = null; s.counts = {}; s.top = []; s.gained = {};
        setPhase('vote', api.T(ML_TIME.vote));
        api.timer(s.duration, 'close');
      }

      const tally = (votes: Record<string, string>) => {
        const t: Record<string, number> = {};
        for (const target of Object.values(votes)) t[target] = (t[target] || 0) + 1;
        return t;
      };
      const leaders = (t: Record<string, number>) => {
        const max = Math.max(0, ...Object.values(t));
        return max ? Object.keys(t).filter(k => t[k] === max) : [];
      };

      /** Votes are in: a clear winner goes to the reveal; a tie at the top goes to a runoff (once). */
      function closeVote() {
        api.clearTimers();
        s.counts = tally(s.votes);
        const top = leaders(s.counts);
        if (top.length > 1 && !s.runoff) {
          s.among = top; s.runoff = {};
          setPhase('runoff', api.T(ML_TIME.runoff));
          api.timer(s.duration, 'close');
          return;
        }
        reveal(top);
      }
      function closeRunoff() {
        api.clearTimers();
        const t = tally(s.runoff || {});
        const top = leaders(t);
        reveal(top.length ? top : s.among); // nobody voted in the runoff: the tie stands
      }

      function reveal(top: string[]) {
        s.top = top;
        // After a runoff, matching the majority means picking the runoff winner.
        const decided = s.runoff && Object.keys(s.runoff).length ? s.runoff : s.votes;
        for (const p of api.players()) {
          const g: Gain = { match: 0, predict: 0, picked: 0, total: 0 };
          const mine = decided[p.id];
          if (mine && top.includes(mine)) g.match = ML_POINTS.match;
          if (p.id in s.predicts) {
            const off = Math.abs(s.predicts[p.id] - (s.counts[p.id] || 0));
            g.predict = off === 0 ? ML_POINTS.predictExact : off === 1 ? ML_POINTS.predictNear : 0;
            if (off === 0) api.stat(p.id, 'predicted', 1);
          }
          g.picked = (s.counts[p.id] || 0) * ML_POINTS.perVote;
          g.total = g.match + g.predict + g.picked;
          if (g.total) { s.gained[p.id] = g; add(p.id, g.total); }
          if (g.match) api.stat(p.id, 'matched', 1);
        }
        for (const pid of top) (s.titles[pid] || (s.titles[pid] = [])).push(title(card().text));
        setPhase('reveal', api.T(ML_TIME.reveal));
        api.timer(s.duration, top.length ? 'defend' : 'next');
      }
      function defend() {
        api.clearTimers();
        setPhase('defend', api.T(ML_TIME.defend));
        api.timer(s.duration, 'next');
      }

      // ---- Bonus: Who wrote this? ----
      function startWrote() {
        api.clearTimers();
        s.wroteVotes = {}; s.wroteRight = [];
        setPhase('wrote', api.T(ML_TIME.wrote));
        api.timer(s.duration, 'wroteClose');
      }
      function closeWrote() {
        api.clearTimers();
        const by = s.wrote!.by;
        s.wroteRight = Object.keys(s.wroteVotes).filter(pid => s.wroteVotes[pid] === by);
        for (const pid of s.wroteRight) { add(pid, ML_POINTS.wrote); api.stat(pid, 'spottedWriter', 1); }
        setPhase('wroteReveal', api.T(ML_TIME.wroteReveal));
        api.timer(s.duration, 'end');
      }

      function finish() {
        api.clearTimers();
        const yearbook = api.leaderboard().map(p => ({ player: sub(api.player(p.id)!), titles: s.titles[p.id] || [] }));
        api.end({ yearbook });
      }

      const voters = () => api.connectedPlayers();
      const allIn = () => {
        const c = voters();
        if (!c.length) return false;
        if (s.phase === 'vote') return c.every(p => p.id in s.votes && p.id in s.predicts);
        if (s.phase === 'runoff') return c.every(p => p.id in s.runoff!);
        if (s.phase === 'wrote') return c.filter(p => p.id !== s.wrote!.by).every(p => p.id in s.wroteVotes);
        return false;
      };
      const maybeClose = () => {
        if (!allIn()) return;
        if (s.phase === 'vote') closeVote(); else if (s.phase === 'runoff') closeRunoff(); else if (s.phase === 'wrote') closeWrote();
      };

      return {
        start() { setPhase('intro', api.T(ML_TIME.intro)); api.timer(s.duration, 'next'); },
        onTimer(key) {
          if (key === 'close') { if (s.phase === 'vote') closeVote(); else if (s.phase === 'runoff') closeRunoff(); }
          else if (key === 'defend') defend();
          else if (key === 'wroteClose') closeWrote();
          else if (key === 'end') finish();
          else nextRound();
        },
        skip() {
          if (s.phase === 'vote') closeVote();
          else if (s.phase === 'runoff') closeRunoff();
          else if (s.phase === 'reveal' && s.top.length) defend();
          else if (s.phase === 'wrote') closeWrote();
          else if (s.phase === 'wroteReveal') finish();
          else nextRound();
        },
        onPlayerLeave() { maybeClose(); },
        onAction(pid, msg) {
          if (msg.t === 'vote' && s.phase === 'vote') {
            const target = api.player(msg.pid);
            const n = Number(msg.predict);
            const okPredict = Number.isInteger(n) && n >= 0 && n <= voters().length;
            if (pid in s.votes) {
              // The vote is locked once cast; a missing prediction can still be added.
              if (!(pid in s.predicts) && msg.predict != null && okPredict) s.predicts[pid] = n; else return false;
            } else {
              if (!target || !target.connected) return false;
              s.votes[pid] = target.id;
              if (msg.predict != null) { if (!okPredict) return false; s.predicts[pid] = n; }
            }
            maybeClose();
            return;
          }
          if (msg.t === 'vote' && s.phase === 'runoff') {
            if (pid in s.runoff! || !s.among.includes(msg.pid)) return false;
            s.runoff![pid] = msg.pid;
            maybeClose();
            return;
          }
          if (msg.t === 'wrote' && s.phase === 'wrote') {
            const target = api.player(msg.pid);
            if (pid === s.wrote!.by || pid in s.wroteVotes || !target || target.id === pid) return false;
            s.wroteVotes[pid] = target.id;
            maybeClose();
            return;
          }
          return false;
        },
        hostView() {
          const v: any = { type: 'mostlikely', title: cfg.name, emoji: cfg.emoji, phase: s.phase, round: s.round, rounds: s.rounds, endsAt: s.endsAt, duration: s.duration, blurb: cfg.blurb };
          if (s.phase === 'intro') return v;
          if (s.phase === 'wrote' || s.phase === 'wroteReveal') {
            const writers = voters().filter(p => p.id !== s.wrote!.by);
            Object.assign(v, { bonus: true, prompt: s.wrote!.text, done: Object.keys(s.wroteVotes), total: writers.length });
            if (s.phase === 'wroteReveal') {
              const by = api.player(s.wrote!.by);
              Object.assign(v, { author: by ? sub(by) : null, right: s.wroteRight.map(id => api.player(id)).filter(Boolean).map(p => sub(p!)), board: api.leaderboard().slice(0, 8) });
            }
            return v;
          }
          Object.assign(v, { prompt: card().text, mine: !!card().by });
          if (s.phase === 'vote') Object.assign(v, { done: voters().filter(p => p.id in s.votes && p.id in s.predicts).map(p => p.id), total: voters().length });
          if (s.phase === 'runoff') Object.assign(v, { among: s.among.map(id => api.player(id)).filter(Boolean).map(p => sub(p!)), done: Object.keys(s.runoff!), total: voters().length });
          if (s.phase === 'reveal' || s.phase === 'defend') {
            // Counts only: never who voted for whom.
            v.tally = api.players().filter(p => p.connected || s.counts[p.id]).map(p => ({ ...sub(p), votes: s.counts[p.id] || 0, top: s.top.includes(p.id) })).sort((a, b) => b.votes - a.votes);
            v.top = s.top.map(id => api.player(id)).filter(Boolean).map(p => sub(p!));
            v.runoff = !!s.runoff;
            v.board = api.leaderboard().slice(0, 8);
          }
          return v;
        },
        playerView(pid) {
          const v: any = { type: 'mostlikely', phase: s.phase, round: s.round, rounds: s.rounds, endsAt: s.endsAt, duration: s.duration };
          if (s.phase === 'intro') return v;
          if (s.phase === 'wrote' || s.phase === 'wroteReveal') {
            Object.assign(v, { bonus: true, prompt: s.wrote!.text, author: pid === s.wrote!.by,
              choices: voters().filter(p => p.id !== pid).map(sub), voted: s.wroteVotes[pid] || null });
            if (s.phase === 'wroteReveal') {
              const by = api.player(s.wrote!.by);
              Object.assign(v, { authorName: by?.name || '', gained: s.wroteRight.includes(pid) ? ML_POINTS.wrote : 0 });
            }
            return v;
          }
          Object.assign(v, { prompt: card().text });
          if (s.phase === 'vote') Object.assign(v, { choices: voters().map(sub), voted: s.votes[pid] || null, predict: pid in s.predicts ? s.predicts[pid] : null, maxPredict: voters().length });
          if (s.phase === 'runoff') Object.assign(v, { choices: s.among.map(id => api.player(id)).filter(Boolean).map(p => sub(p!)), voted: s.runoff![pid] || null });
          if (s.phase === 'reveal' || s.phase === 'defend') {
            const g = s.gained[pid];
            Object.assign(v, {
              gained: g ? g.total : 0, parts: g || null, myVotes: s.counts[pid] || 0, predict: pid in s.predicts ? s.predicts[pid] : null,
              top: s.top.map(id => api.player(id)?.name).filter(Boolean), picked: s.top.includes(pid),
            });
          }
          return v;
        },
      };
    },
  };
}

