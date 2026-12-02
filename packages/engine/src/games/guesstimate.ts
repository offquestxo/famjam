// Guesstimate (owner spec, Phase 7b): 8 rounds of number guesses, 25 s each, slider + keypad.
//   intro → [guess (range hint at halfway) → reveal] × 8, with a stake step before round 8
// Rounds 1–3 normal, 4 range round, 5–6 normal (round 5 becomes a question about the room when
// enough players answered a lobby number question), 7 don't go over, 8 Confidence Round.
// Kids' slider top: random 1.5×–3× the answer each round. Year questions: a 100-year hint window.
// Scoring (owner approved): 1000 × (1 − percent off), never below 0; exact +500.
//   Range round: inside your range scores 1000 × answer ÷ (answer + range width), at least 100.
//   Don't go over: over scores 0; the closest guess not over scores 1000; other guesses under score as normal.
//   Confidence Round: stake up to your score (at least 500); within 10% wins the stake, otherwise you lose it.
import type { GuessItem, LobbyNumber, Served } from '@famjam/content';
import type { GameEngine, Player } from '../types.ts';
import { sub } from '../util.ts';
import type { GameMeta } from './meta.ts';

/** Points (owner approved, Phase 7b). */
export const GS_POINTS = { max: 1000, exact: 500, rangeMin: 100, stakeFloor: 500, confidenceWithin: 0.10 };
/** Times in ms. Guess time is the brief's 25 s; the stake step matches Trivia's Confidence Round. */
export const GS_TIME = { intro: 4000, guess: 25000, stake: 20000, reveal: 9000 };
export type RoundKind = 'normal' | 'range' | 'over' | 'confidence';
/** Round layout (owner approved): which round is which. */
export const GS_LAYOUT: RoundKind[] = ['normal', 'normal', 'normal', 'range', 'normal', 'normal', 'over', 'confidence'];
/** Round 5 (index 4) becomes the room question when there is one. */
export const ROOM_ROUND = 4;
/**
 * Helpers (owner approved): slider tops as multiples of the answer, and what counts as a wild guess.
 * The kids' slider top is random each round, 1.5× to 3× the answer, so its middle never gives the answer away.
 */
export const GS_HELP = { kidTop: [1.5, 3] as const, slider: 10, wild: 5 };
/** Year questions (owner, Phase 7b): the hint is a window of ±50 years (100 in all), placed at random around the answer. */
export const YEAR_HINT = { span: 100, edge: 10 };
/** A room question needs at least this many answers, and at least half the players. DRAFT. */
export const ROOM_MIN = 2;

export interface GuesstimateCfg extends GameMeta { content: Served<GuessItem>[]; roomQs?: Served<LobbyNumber>[] }

interface Q { q: string; a: number; u: string; note: string | null; kind: RoundKind; voice: string | null; room: number; kidTop: number; hint: { lo: number; hi: number } }
interface Guess { n: number; hi?: number }
interface Res { n: number; hi: number | null; pts: number; exact: boolean; stake: number; gained: number; off: number; hit?: boolean }
interface S {
  phase: 'intro' | 'stake' | 'guess' | 'reveal'; round: number; endsAt: number; duration: number;
  qs: Q[]; guesses: Record<string, Guess>; results: Record<string, Res>; stakes: Record<string, number>; hint: boolean;
}

// ─── Scoring (pure, exported for tests) ─────────────────────────────────────────────────────

/** How far off, as a fraction of the answer (0.1 = 10% off). */
export const pctOff = (n: number, a: number) => Math.abs(n - a) / Math.max(1, Math.abs(a));
/** 1000 × (1 − percent off), never below 0. */
export const pctScore = (n: number, a: number) => Math.max(0, Math.round(GS_POINTS.max * (1 - pctOff(n, a))));
/** Range round: 0 outside the range; inside, 1000 × answer ÷ (answer + width), at least 100. */
export function rangeScore(lo: number, hi: number, a: number) {
  if (a < lo || a > hi) return 0;
  const A = Math.max(1, Math.abs(a));
  return Math.max(GS_POINTS.rangeMin, Math.round(GS_POINTS.max * A / (A + (hi - lo))));
}

// Round numbers for the hint: 44 → 40 down, 176 → 200 up.
const mag = (x: number) => Math.pow(10, Math.floor(Math.log10(Math.max(1, x))));
export const niceDown = (x: number) => (x < 1 ? 0 : Math.floor(x / mag(x)) * mag(x));
export const niceUp = (x: number) => (x <= 1 ? 1 : Math.ceil(x / mag(x)) * mag(x));
/** The halfway hint: a round-number range from half to double the answer. */
export const hintRange = (a: number) => ({ lo: niceDown(a / 2), hi: niceUp(a * 2) });
/**
 * Year questions: a 100-year window that holds the answer, starting on a decade. `r` (0..1) places it,
 * so the answer sits anywhere from 10 to 100 years after the window's start, not always in the middle.
 */
export function yearHint(a: number, r: number) {
  const back = YEAR_HINT.edge + r * (YEAR_HINT.span - 2 * YEAR_HINT.edge);
  const lo = Math.floor((a - back) / 10) * 10;
  return { lo, hi: lo + YEAR_HINT.span };
}
/** The kids' slider top for a round: 1.5× to 3× the answer, `r` (0..1) picks where. */
export const kidTop = (r: number) => GS_HELP.kidTop[0] + r * (GS_HELP.kidTop[1] - GS_HELP.kidTop[0]);

/** Host setting: metric units. Our own questions name the unit; the question and answer convert. */
const METRIC: Record<string, { to: string; f: (x: number) => number }> = {
  feet: { to: 'meters', f: x => x * 0.3048 },
  miles: { to: 'kilometers', f: x => x * 1.609344 },
  inches: { to: 'centimeters', f: x => x * 2.54 },
  pounds: { to: 'kilograms', f: x => x * 0.45359237 },
  '°F': { to: '°C', f: x => (x - 32) * 5 / 9 },
};
export function toMetric(it: { q: string; a: number; u?: string }) {
  const m = it.u && METRIC[it.u];
  if (!m) return null;
  const esc = it.u!.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return { q: it.q.replace(new RegExp(it.u === '°F' ? esc : `\\b${esc}\\b`, 'g'), m.to), a: Math.round(m.f(it.a)), u: m.to };
}

export function makeGuesstimate(cfg: GuesstimateCfg): GameEngine<S> {
  const rounds = GS_LAYOUT.length;
  // Keep each item's id with it, so Ette can read it (voice slot ette_q_<id>).
  const pool = cfg.content.map(x => ({ ...x, payload: { ...x.payload, id: x.id } }));

  return {
    init(api) {
      const metric = api.settings.units === 'metric';
      const drawn = api.draw(pool, rounds);
      const qs: Q[] = drawn.map((it, i) => {
        const m = metric ? toMetric(it) : null;
        const a = m ? m.a : it.a;
        return { q: m ? m.q : it.q, a, u: m ? m.u : it.u || '', note: it.note || null, kind: GS_LAYOUT[i], voice: m ? null : it.id, room: 0,
          kidTop: kidTop(api.rng()), hint: it.year ? yearHint(a, api.rng()) : hintRange(a) };
      });
      // Room question: the lobby number question most players answered (only the combined number is shown).
      const players = api.connectedPlayers();
      let best: { rq: Served<LobbyNumber>; ns: number[] } | null = null;
      for (const rq of cfg.roomQs || []) {
        const ns = players.map(p => p.answers.find(a => a.id === rq.id)?.n).filter((n): n is number => typeof n === 'number');
        if (ns.length >= ROOM_MIN && ns.length * 2 >= players.length && (!best || ns.length > best.ns.length)) best = { rq, ns };
      }
      if (best && qs.length > ROOM_ROUND) {
        const r = best.rq.payload;
        const a = r.agg === 'max' ? Math.max(...best.ns) : best.ns.reduce((x, y) => x + y, 0);
        qs[ROOM_ROUND] = { ...qs[ROOM_ROUND], q: r.room, a, u: r.u || '', note: `From ${best.ns.length} players' lobby answers.`, voice: best.rq.id, room: best.ns.length, hint: hintRange(a) };
      }
      return { phase: 'intro', round: 0, endsAt: 0, duration: 0, qs, guesses: {}, results: {}, stakes: {}, hint: false };
    },
    bind(s, api) {
      const rounds = s.qs.length;
      function setPhase(p: S['phase'], ms: number) { s.phase = p; s.duration = ms; s.endsAt = api.now + ms; }
      const q = () => s.qs[s.round - 1];
      const kind = () => q().kind;
      const stakeMax = (p: Player) => Math.max(p.score, GS_POINTS.stakeFloor);

      function nextRound() {
        api.clearTimers();
        s.round++;
        if (s.round > rounds) return api.end();
        s.guesses = {}; s.results = {}; s.stakes = {}; s.hint = false;
        if (kind() === 'confidence') { setPhase('stake', api.T(GS_TIME.stake)); api.timer(s.duration, 'guess'); return; }
        startGuess();
      }
      function startGuess() {
        api.clearTimers();
        setPhase('guess', api.T(GS_TIME.guess));
        api.timer(s.duration / 2, 'hint');
        api.timer(s.duration, 'reveal');
      }
      function reveal() {
        api.clearTimers();
        const { a } = q(), k = kind();
        const entries = Object.entries(s.guesses);
        // Don't go over: the closest guess that isn't over (ties share it).
        const notOver = entries.filter(([, g]) => g.n <= a).map(([, g]) => g.n);
        const bestUnder = notOver.length ? Math.max(...notOver) : null;
        let closestOff = Infinity;
        for (const [pid, g] of entries) {
          const exact = k === 'range' ? g.n === a && g.hi === a : g.n === a;
          let pts: number, hit: boolean | undefined;
          if (k === 'range') { pts = rangeScore(g.n, g.hi!, a); hit = pts > 0; }
          else if (k === 'over') { pts = g.n > a ? 0 : g.n === bestUnder ? GS_POINTS.max : pctScore(g.n, a); hit = g.n <= a; }
          else pts = pctScore(g.n, a);
          if (exact) pts += GS_POINTS.exact;
          let stake = 0;
          if (k === 'confidence') { const st = s.stakes[pid] || 0; hit = pctOff(g.n, a) <= GS_POINTS.confidenceWithin; stake = hit ? st : -st; }
          const off = k === 'range' ? Math.abs((g.n + g.hi!) / 2 - a) : Math.abs(g.n - a);
          if (k !== 'range' && !(k === 'over' && g.n > a)) closestOff = Math.min(closestOff, off);
          s.results[pid] = { n: g.n, hi: g.hi ?? null, pts, exact, stake, gained: pts + stake, off, hit };
          const p = api.player(pid); if (p) p.score += pts + stake;
          if (exact) api.stat(pid, 'exact', 1);
          api.stat(pid, 'wildPct', Math.round(100 * pctOff(k === 'range' ? (g.n + g.hi!) / 2 : g.n, a)), 'max');
        }
        for (const [pid, r] of Object.entries(s.results)) if (r.off === closestOff) api.stat(pid, 'closest', 1);
        setPhase('reveal', api.T(GS_TIME.reveal));
        api.timer(s.duration, 'next');
      }
      const allIn = () => { const c = api.connectedPlayers(); return c.length > 0 && c.every(p => p.id in s.guesses); };
      const allStaked = () => { const c = api.connectedPlayers(); return c.length > 0 && c.every(p => s.stakes[p.id] != null); };
      const num = (x: unknown) => { const n = Number(String(x ?? '').replace(/[, ]/g, '')); return Number.isFinite(n) && Math.abs(n) <= 1e12 && String(x ?? '').trim() !== '' ? n : null; };
      /** Wild guess: more than 5× or under a fifth of the answer. */
      const wild = (n: number, a: number) => a > 0 && (n > a * GS_HELP.wild || n < a / GS_HELP.wild);

      return {
        start() { setPhase('intro', api.T(GS_TIME.intro)); api.timer(s.duration, 'next'); },
        onTimer(key) {
          if (key === 'hint') s.hint = true;
          else if (key === 'guess') startGuess();
          else if (key === 'reveal') reveal();
          else nextRound();
        },
        skip() { if (s.phase === 'stake') startGuess(); else if (s.phase === 'guess') reveal(); else nextRound(); },
        onPlayerLeave() {
          if (s.phase === 'guess' && allIn()) reveal();
          else if (s.phase === 'stake' && allStaked()) startGuess();
        },
        onAction(pid, msg) {
          const p = api.player(pid); if (!p) return false;
          if (msg.t === 'stake') {
            if (s.phase !== 'stake' || s.stakes[pid] != null) return false;
            const n = num(msg.n); if (n == null || n < 0) return false;
            s.stakes[pid] = Math.min(Math.round(n), stakeMax(p));
            if (allStaked()) startGuess();
            return true;
          }
          if (msg.t !== 'guess' || s.phase !== 'guess' || pid in s.guesses) return false;
          const n = num(msg.n); if (n == null) return false;
          if (kind() === 'range') {
            const hi = num(msg.hi); if (hi == null) return false;
            s.guesses[pid] = { n: Math.min(n, hi), hi: Math.max(n, hi) };
          } else s.guesses[pid] = { n };
          if (allIn()) reveal();
          return true;
        },
        hostView() {
          const v: any = { type: 'guesstimate', title: cfg.name, emoji: cfg.emoji, phase: s.phase, round: s.round, rounds, endsAt: s.endsAt, duration: s.duration, blurb: cfg.blurb };
          if (s.phase === 'intro') return v;
          const Q = q();
          Object.assign(v, { kind: Q.kind, q: Q.q, unit: Q.u, voice: Q.voice, room: Q.room || null, final: Q.kind === 'confidence' });
          if (s.phase === 'stake') return { ...v, staking: api.connectedPlayers().map(p => ({ ...sub(p), done: s.stakes[p.id] != null })) };
          Object.assign(v, { done: Object.keys(s.guesses), total: api.connectedPlayers().length, hint: s.hint || s.phase === 'reveal' ? Q.hint : null });
          if (s.phase === 'reveal') {
            const list = Object.entries(s.results).map(([pid, r]) => { const p = api.player(pid); return p ? { ...sub(p), ...r, wild: wild(r.hi != null ? (r.n + r.hi) / 2 : r.n, Q.a) } : null; }).filter(Boolean) as any[];
            list.sort((x, y) => y.gained - x.gained || x.off - y.off);
            Object.assign(v, {
              answer: Q.a, note: Q.note, ranked: list,
              exact: list.some(r => r.exact), wild: list.some(r => r.wild),
              board: api.leaderboard().slice(0, 8),
            });
          }
          return v;
        },
        playerView(pid) {
          const p = api.player(pid);
          const v: any = { type: 'guesstimate', phase: s.phase, round: s.round, rounds, endsAt: s.endsAt, duration: s.duration };
          if (s.phase === 'intro' || !p) return v;
          const Q = q();
          const kid = p.age === 'kid';
          Object.assign(v, { kind: Q.kind, q: Q.q, unit: Q.u, final: Q.kind === 'confidence' });
          if (s.phase === 'stake') return { ...v, max: stakeMax(p), score: p.score, stake: s.stakes[pid] ?? null };
          const g = s.guesses[pid];
          Object.assign(v, {
            // Kids get a slider scaled to the answer (random top); Teens and Adults a wider slider plus the keypad.
            slider: { max: Math.max(10, Math.round(Math.abs(Q.a) * (kid ? Q.kidTop : GS_HELP.slider))) }, keypad: !kid,
            guess: g ? g.n : null, hi: g?.hi ?? null, stake: Q.kind === 'confidence' ? s.stakes[pid] || 0 : null,
            hint: s.hint || s.phase === 'reveal' ? Q.hint : null,
          });
          if (s.phase === 'reveal') { const r = s.results[pid]; Object.assign(v, { answer: Q.a, note: Q.note, res: r || null, gained: r ? r.gained : 0 }); }
          return v;
        },
      };
    },
  };
}
