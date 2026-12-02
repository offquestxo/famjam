// Who Said It? (owner-approved plan, Phase 7d). Ten quotes; each player gets one for their age at the
// same time, like Trivia (Kids, Teens, Adults):
//   1 who said it · 2 who said it · 3 speaker → quote · 4 who said it · 5 true or false · 6 odd one out
//   7 said to whom? · 8 clue round · 9 who said it · 10 Confidence finale (who said it)
// Always 4 options, except true or false (2). Scoring like Trivia: right 500 + up to 500 for speed + a
// streak bonus (+100 per right answer in a row after the first, max +300); a wrong answer loses nothing.
// "To whom" bonus (+250): after a right answer in a who-said-it round, pick who it was said to, only
// before halfway (not in the finale). Clue round: up to 4 quotes from one speaker appear one by one,
// one every 6 s; right on clue 1 scores 1000, then 750, 500, 250; no speed or streak bonus; a wrong
// answer ends your round. Power-ups like Trivia (one each per game): 50/50, Double, Swap.
// Confidence finale: choose up to your score (or 500 if lower), right adds it, wrong takes it away.
import type { QuoteItem, Served, Translation } from '@famjam/content';
import { SPEAKERS, TRANSLATION_LABEL } from '@famjam/content';
import type { Api, GameEngine, Player } from '../types.ts';
import { fillDivine, shuffle, sub, TIER_LABEL, TIER_OF_AGE } from '../util.ts';
import type { GameMeta } from './meta.ts';

export const WS_POINTS = { correct: 500, speed: 500, streakStep: 100, streakMax: 300, whom: 250, clue: [1000, 750, 500, 250], stakeFloor: 500 };
export const WS_TIME = { intro: 5000, question: 20000, clueStep: 6000, stake: 20000, reveal: 7000 };
export const CLUES = 4;
export type Mode = 'who' | 'quote' | 'tf' | 'odd' | 'whom' | 'clue';
/** Round layout (owner approved). */
export const WS_LAYOUT: Mode[] = ['who', 'who', 'quote', 'who', 'tf', 'odd', 'whom', 'clue', 'who', 'who'];
export const WS_POWERS = ['fifty', 'double', 'swap'] as const;
export type Power = typeof WS_POWERS[number];
/** Speakers read in the narrator's voice; everyone else gets a character voice. */
export const NARRATED = new Set(['god', 'jesus']);
const TIERS = ['easy', 'medium', 'hard'] as const;
type TierKey = typeof TIERS[number];

export interface WhoSaidCfg extends GameMeta { content: Record<TierKey, Served<QuoteItem>[]> }

interface Item extends QuoteItem { id: string; tier: TierKey }
interface Opt { text: string; sid: string | null }
interface Card {
  id: string; mode: Mode; ref: string; speaker: string; name: string; context: string;
  /** The quote (who, tf, whom), the speaker's name (quote, odd), or the clues (clue). */
  prompt: string; clues: string[]; claim: Opt | null;
  options: Opt[]; answer: number; whom: string[] | null; whomAnswer: number;
  /** Reveal lines: each option quote with who said it (quote, odd) or each clue's reference. */
  notes: { text: string; who: string; ref: string }[];
}
interface Ans { correct: boolean; choice: number; ms: number; left: number; clues: number; early: boolean; whom: number | null; whomOk: boolean }
interface Res { gained: number; correct: boolean; power: Power | null; swap: { with: string; before: number } | null; whomOk: boolean }
interface S {
  phase: 'intro' | 'stake' | 'question' | 'reveal'; round: number; endsAt: number; duration: number; startedAt: number; half: boolean; clues: number;
  tr: Translation; pools: Record<TierKey, Item[]>; used: string[]; groupUsed: string[]; cards: Partial<Record<TierKey, Card>>;
  answers: Record<string, Ans>; results: Record<string, Res>; stakes: Record<string, number>; streak: Record<string, number>;
  powers: Record<string, Power[]>; armed: Record<string, Power>; fifty: Record<string, number[]>; leader: string | null;
}

export function makeWhoSaid(cfg: WhoSaidCfg): GameEngine<S> {
  const rounds = WS_LAYOUT.length;
  return {
    init(api) {
      const tr = api.settings.translation;
      const pools = {} as Record<TierKey, Item[]>;
      const need = WS_LAYOUT.filter(m => m !== 'odd' && m !== 'clue').length;
      for (const t of TIERS) {
        const have = cfg.content[t].filter(x => x.payload.quote[tr]).map(x => ({ ...x, payload: { ...x.payload, id: x.id, tier: t } }));
        pools[t] = api.draw(have, need) as Item[];
      }
      return { phase: 'intro', round: 0, endsAt: 0, duration: 0, startedAt: 0, half: false, clues: 0, tr, pools, used: [], groupUsed: [], cards: {},
        answers: {}, results: {}, stakes: {}, streak: {}, powers: {}, armed: {}, fifty: {}, leader: null };
    },
    bind(s, api: Api) {
      const dn = api.settings.divineName;
      const tierOf = (p: Player): TierKey => TIER_OF_AGE[p.age];
      const mode = () => WS_LAYOUT[s.round - 1];
      const isConfidence = () => s.round === rounds;
      const players = () => api.connectedPlayers();
      const stakeMax = (p: Player) => Math.max(p.score, WS_POINTS.stakeFloor);
      const nameOf = (sid: string) => fillDivine(SPEAKERS[sid] || sid, dn);
      const spk = (sid: string): Opt => ({ text: nameOf(sid), sid });
      const text = (it: QuoteItem) => fillDivine(it, dn).quote[s.tr]!;
      const fill = (it: Item) => fillDivine(it, dn);
      // Every quote with the chosen version, any age group: the source for odd one out, clues and wrong quotes.
      const every = (): Item[] => TIERS.flatMap(t => cfg.content[t].filter(x => x.payload.quote[s.tr]).map(x => ({ ...x.payload, id: x.id, tier: t })));
      const powersOf = (pid: string) => s.powers[pid] || (s.powers[pid] = [...WS_POWERS]);
      const canSwap = (pid: string) => { const L = s.leader && api.player(s.leader), me = api.player(pid); return !!L && !!me && L.id !== pid && me.score < L.score; };
      function setPhase(p: S['phase'], ms: number) { s.phase = p; s.duration = ms; s.endsAt = api.now + ms; }

      function take(t: TierKey, ok: (x: Item) => boolean = () => true): Item | null {
        const it = s.pools[t].find(x => !s.used.includes(x.id) && ok(x)) || s.pools[t].find(x => ok(x)) || null;
        if (it && !s.used.includes(it.id)) s.used.push(it.id);
        return it;
      }
      /** A speaker with at least n quotes (preferring one heard in this age group), and n of their quotes, this group's first. */
      function group(t: TierKey, n: number): { sid: string; items: Item[] } | null {
        const all = every(), by: Record<string, Item[]> = {};
        for (const x of all) (by[x.speaker] ||= []).push(x);
        const ok = Object.keys(by).filter(k => by[k].length >= n).sort();
        const fresh = ok.filter(k => !s.groupUsed.includes(k));
        const pref = (l: string[]) => l.filter(k => by[k].some(x => x.tier === t));
        const sid = shuffle(pref(fresh).length ? pref(fresh) : fresh.length ? fresh : ok, api.rng)[0];
        if (!sid) return null;
        s.groupUsed.push(sid);
        const mine = shuffle(by[sid].filter(x => x.tier === t), api.rng), rest = shuffle(by[sid].filter(x => x.tier !== t), api.rng);
        return { sid, items: [...mine, ...rest].slice(0, n) };
      }
      function buildCard(t: TierKey, m: Mode): Card | null {
        const base = (it: Item, mm: Mode): Card => {
          const f = fill(it);
          return { id: it.id, mode: mm, ref: it.ref, speaker: it.speaker, name: nameOf(it.speaker), context: f.context, prompt: text(it), clues: [], claim: null,
            options: [], answer: 0, whom: null, whomAnswer: -1, notes: [] };
        };
        const speakerOpts = (it: Item, c: Card) => {
          const opts = shuffle([it.speaker, ...it.wrong.filter(w => w !== it.speaker)].slice(0, 4), api.rng);
          c.options = opts.map(spk); c.answer = opts.indexOf(it.speaker);
        };
        if (m === 'odd' || m === 'clue') {
          const g = group(t, m === 'odd' ? 3 : CLUES);
          if (!g) return buildCard(t, 'who');
          const lead = g.items[0], c = base(lead, m);
          if (m === 'clue') {
            c.clues = g.items.map(text); c.prompt = '';
            c.notes = g.items.map(x => ({ text: text(x), who: nameOf(x.speaker), ref: x.ref }));
            const wrong = Array.from(new Set(g.items.flatMap(x => x.wrong).filter(w => w !== g.sid)));
            const opts = shuffle([g.sid, ...shuffle(wrong, api.rng).slice(0, 3)], api.rng);
            c.options = opts.map(spk); c.answer = opts.indexOf(g.sid);
            return c;
          }
          // Odd one out: three of this speaker's quotes and one from someone else (prefer one of the usual mix-ups).
          const others = every().filter(x => x.speaker !== g.sid);
          const odd = shuffle(others.filter(x => x.tier === t && lead.wrong.includes(x.speaker)), api.rng)[0]
            || shuffle(others.filter(x => x.tier === t), api.rng)[0] || shuffle(others, api.rng)[0];
          if (!odd) return buildCard(t, 'who');
          const list = shuffle([...g.items, odd], api.rng);
          Object.assign(c, { prompt: nameOf(g.sid), claim: spk(g.sid), options: list.map(x => ({ text: text(x), sid: null })), answer: list.indexOf(odd),
            notes: list.map(x => ({ text: text(x), who: nameOf(x.speaker), ref: x.ref })) });
          return c;
        }
        const it = take(t, m === 'whom' ? x => !!x.to : undefined);
        if (!it) return null;
        if (m === 'whom' && !it.to) return buildCard(t, 'who');
        const c = base(it, m), f = fill(it);
        if (m === 'quote') {
          // Speaker → quote: this quote and three said by other people (same age group first).
          const pool = every().filter(x => x.speaker !== it.speaker);
          const pick = [...shuffle(pool.filter(x => x.tier === t), api.rng), ...shuffle(pool.filter(x => x.tier !== t), api.rng)];
          const wrong: Item[] = [];
          for (const x of pick) if (wrong.length < 3 && !wrong.some(w => w.speaker === x.speaker)) wrong.push(x);
          const list = shuffle([it, ...wrong], api.rng);
          Object.assign(c, { prompt: nameOf(it.speaker), claim: spk(it.speaker), options: list.map(x => ({ text: text(x), sid: null })), answer: list.indexOf(it),
            notes: list.map(x => ({ text: text(x), who: nameOf(x.speaker), ref: x.ref })) });
        } else if (m === 'tf') {
          const real = api.rng() < 0.5, claim = real ? it.speaker : it.wrong[0];
          Object.assign(c, { claim: spk(claim), options: [{ text: 'True', sid: null }, { text: 'False', sid: null }], answer: real ? 0 : 1 });
        } else if (m === 'whom') {
          const opts = shuffle([f.to!, ...f.toWrong!.filter(w => w !== f.to)].slice(0, 4), api.rng);
          Object.assign(c, { claim: spk(it.speaker), options: opts.map(o => ({ text: o, sid: null })), answer: opts.indexOf(f.to!) });
        } else {
          speakerOpts(it, c);
          if (f.to && f.toWrong) { const w = shuffle([f.to, ...f.toWrong.filter(x => x !== f.to)].slice(0, 4), api.rng); c.whom = w; c.whomAnswer = w.indexOf(f.to); }
        }
        return c;
      }

      function nextRound() {
        api.clearTimers();
        s.round++;
        if (s.round > rounds) return api.end();
        if (isConfidence()) { s.stakes = {}; setPhase('stake', api.T(WS_TIME.stake)); api.timer(s.duration, 'go'); return; }
        startQuestion();
      }
      function startQuestion() {
        api.clearTimers();
        const active = new Set(players().map(tierOf));
        s.cards = {};
        for (const t of TIERS) if (active.has(t)) { const c = buildCard(t, mode()); if (c) s.cards[t] = c; }
        s.answers = {}; s.results = {}; s.armed = {}; s.fifty = {}; s.half = false; s.startedAt = api.now;
        const top = api.leaderboard()[0];
        s.leader = top && top.score > 0 ? top.id : null;
        const clue = Object.values(s.cards).some(c => c!.mode === 'clue');
        s.clues = clue ? 1 : 0;
        setPhase('question', api.T(clue ? WS_TIME.clueStep * CLUES : WS_TIME.question));
        if (clue) for (let i = 1; i < CLUES; i++) api.timer(api.T(WS_TIME.clueStep) * i, 'clue');
        api.timer(s.duration / 2, 'half');
        api.timer(s.duration, 'reveal');
      }
      const card = (pid: string) => { const p = api.player(pid); return p ? s.cards[tierOf(p)] || null : null; };
      const whomOpen = (pid: string) => { const a = s.answers[pid], c = card(pid); return !!a && !!c?.whom && a.correct && a.early && !s.half && a.whom == null && !isConfidence(); };
      const allDone = () => { const ps = players().filter(p => card(p.id)); return ps.length > 0 && ps.every(p => s.answers[p.id] && !whomOpen(p.id)); };

      function reveal() {
        api.clearTimers();
        const res: S['results'] = {}, delta: Record<string, number> = {};
        for (const p of players()) {
          const c = card(p.id); if (!c) continue;
          const a = s.answers[p.id], power = s.armed[p.id] || null, correct = !!a?.correct;
          let g = 0;
          if (isConfidence()) { const st = s.stakes[p.id] || 0; g = a ? (correct ? st : -st) : 0; }
          else if (correct && c.mode === 'clue') g = WS_POINTS.clue[a.clues - 1] ?? 0;
          else if (correct) {
            const n = (s.streak[p.id] || 0) + 1;
            g = WS_POINTS.correct + Math.round(WS_POINTS.speed * a.left) + Math.min(WS_POINTS.streakMax, WS_POINTS.streakStep * (n - 1));
          }
          if (correct && power === 'double' && !isConfidence()) g *= 2;
          if (a?.whomOk) g += WS_POINTS.whom;
          s.streak[p.id] = correct ? (s.streak[p.id] || 0) + 1 : 0;
          res[p.id] = { gained: g, correct, power, swap: null, whomOk: !!a?.whomOk };
          delta[p.id] = g;
          if (correct) { api.stat(p.id, 'correct', 1); api.stat(p.id, 'fastMs', Math.round(a.ms / (api.speed || 1)), 'min'); }
          if (a?.whomOk) api.stat(p.id, 'whom', 1);
          if (correct && c.mode === 'clue') api.stat(p.id, 'clue', g, 'max');
        }
        // Swap (as in Trivia): your points on this quote and the leader's trade places. Nobody takes points.
        const L = s.leader;
        if (L && res[L]) for (const id of Object.keys(s.armed)) {
          if (s.armed[id] !== 'swap' || id === L || !res[id]) continue;
          const mine = delta[id], theirs = delta[L];
          res[id].swap = { with: L, before: mine }; res[L].swap = { with: id, before: theirs };
          delta[id] = theirs; delta[L] = mine;
        }
        for (const [id, g] of Object.entries(delta)) {
          const p = api.player(id); if (!p) continue;
          const before = p.score; p.score = Math.max(0, p.score + g); res[id].gained = p.score - before;
        }
        s.results = res;
        setPhase('reveal', api.T(WS_TIME.reveal));
        api.timer(s.duration, 'next');
      }

      return {
        start() { setPhase('intro', api.T(WS_TIME.intro)); api.timer(s.duration, 'next'); },
        onTimer(key) {
          if (key === 'clue') s.clues = Math.min(CLUES, s.clues + 1);
          else if (key === 'half') { s.half = true; if (allDone()) reveal(); }
          else if (key === 'go') startQuestion();
          else if (key === 'reveal') reveal();
          else nextRound();
        },
        skip() {
          if (s.phase === 'stake') startQuestion();
          else if (s.phase === 'question') reveal();
          else nextRound();
        },
        onPlayerLeave() { if (s.phase === 'question' && allDone()) reveal(); else if (s.phase === 'stake' && players().every(p => s.stakes[p.id] != null)) startQuestion(); },
        onAction(pid, msg) {
          const p = api.player(pid); if (!p) return false;
          if (msg.t === 'stake') {
            if (s.phase !== 'stake' || s.stakes[pid] != null) return false;
            const n = Math.round(Number(msg.n)); if (!Number.isFinite(n) || n < 0) return false;
            s.stakes[pid] = Math.min(n, stakeMax(p));
            if (players().every(x => s.stakes[x.id] != null)) startQuestion();
            return true;
          }
          if (s.phase !== 'question') return false;
          const c = card(pid); if (!c) return false;
          if (msg.t === 'power') {
            const k = msg.kind as Power, left = powersOf(pid);
            if (isConfidence() || s.answers[pid] || s.armed[pid] || !left.includes(k)) return false;
            if (k === 'fifty' && c.options.length <= 2) return false;
            if (k === 'swap' && !canSwap(pid)) return false;
            left.splice(left.indexOf(k), 1);
            s.armed[pid] = k;
            if (k === 'fifty') s.fifty[pid] = shuffle(c.options.map((_, i) => i).filter(i => i !== c.answer), api.rng).slice(0, c.options.length - 2).sort();
            return true;
          }
          if (msg.t === 'whom') {
            if (!whomOpen(pid)) return false;
            const n = Number(msg.choice); if (!(Number.isInteger(n) && n >= 0 && n < c.whom!.length)) return false;
            const a = s.answers[pid]; a.whom = n; a.whomOk = n === c.whomAnswer;
          } else if (msg.t === 'answer') {
            if (s.answers[pid]) return false;
            const choice = Number(msg.choice);
            if (!Number.isInteger(choice) || choice < 0 || choice >= c.options.length || s.fifty[pid]?.includes(choice)) return false;
            if (isConfidence() && s.stakes[pid] == null) s.stakes[pid] = 0;
            s.answers[pid] = { correct: choice === c.answer, choice, ms: api.now - s.startedAt, left: Math.max(0, s.endsAt - api.now) / Math.max(1, s.duration),
              clues: s.clues, early: !s.half, whom: null, whomOk: false };
          } else return false;
          if (allDone()) reveal();
          return true;
        },
        hostView() {
          const m = s.round ? mode() : null;
          const v: any = { type: 'whosaid', title: cfg.name, emoji: cfg.emoji, blurb: cfg.blurb, phase: s.phase, round: s.round, rounds, endsAt: s.endsAt, duration: s.duration,
            mode: m, version: TRANSLATION_LABEL[s.tr], final: isConfidence(), clues: s.clues, clueTotal: CLUES };
          if (s.phase === 'intro') return v;
          if (s.phase === 'stake') return { ...v, staking: players().map(p => ({ ...sub(p), done: s.stakes[p.id] != null })) };
          const rev = s.phase === 'reveal';
          v.cards = TIERS.filter(t => s.cards[t]).map(t => {
            const c = s.cards[t]!;
            const one = c.mode === 'who' || c.mode === 'tf' || c.mode === 'whom';
            // Ette reads the Kids quote: voice slot per quote and version (Family Edition per divine name), narrator for God and Jesus.
            const fe = s.tr === 'FE' && /\{DIVINE_NAME\}/.test(cfg.content.easy.find(x => x.id === c.id)?.payload.quote.FE || '');
            return { tier: t, label: TIER_LABEL[t], mode: c.mode, prompt: c.prompt, claim: c.claim, clues: c.clues.slice(0, rev ? CLUES : s.clues),
              options: c.options,
              voice: t === 'easy' && one ? `${c.id}/${s.tr}${fe ? '/' + dn : ''}` : null, narrator: NARRATED.has(c.speaker),
              ...(rev ? { answer: c.answer, speaker: { text: c.name, sid: c.speaker }, ref: c.ref, context: c.context, notes: c.notes,
                to: c.whom ? c.whom[c.whomAnswer] : null } : {}) };
          });
          v.done = Object.keys(s.answers).filter(pid => !whomOpen(pid));
          v.powered = Object.entries(s.armed).map(([id, k]) => { const p = api.player(id); return p ? { ...sub(p), power: k } : null; }).filter(Boolean);
          if (rev) {
            v.results = api.players().filter(p => s.results[p.id]).map(p => ({ ...sub(p), tier: tierOf(p), ...s.results[p.id], answered: !!s.answers[p.id],
              swapWith: s.results[p.id].swap ? sub(api.player(s.results[p.id].swap!.with)!) : null, stake: isConfidence() ? s.stakes[p.id] || 0 : null }));
            v.board = api.leaderboard().slice(0, 8);
          }
          return v;
        },
        playerView(pid) {
          const p = api.player(pid);
          const m = s.round ? mode() : null;
          const v: any = { type: 'whosaid', phase: s.phase, round: s.round, rounds, endsAt: s.endsAt, duration: s.duration, mode: m, version: TRANSLATION_LABEL[s.tr], final: isConfidence() };
          if (s.phase === 'intro' || !p) return v;
          if (s.phase === 'stake') return { ...v, max: stakeMax(p), score: p.score, stake: s.stakes[pid] ?? null };
          const c = card(pid);
          if (!c) return { ...v, waiting: true };
          const a = s.answers[pid];
          Object.assign(v, { mode: c.mode, prompt: c.prompt, claim: c.claim, clues: c.clues.slice(0, s.phase === 'reveal' ? CLUES : s.clues), options: c.options,
            answered: !!a, choice: a?.choice ?? null, hidden: s.fifty[pid] || [], armed: s.armed[pid] || null,
            powers: isConfidence() ? [] : powersOf(pid).filter(k => (k !== 'fifty' || c.options.length > 2) && (k !== 'swap' || canSwap(pid))),
            whom: whomOpen(pid) ? c.whom : null, stake: isConfidence() ? s.stakes[pid] || 0 : null, streak: s.streak[pid] || 0 });
          if (s.phase === 'reveal') {
            const r = s.results[pid];
            Object.assign(v, { answer: c.answer, speaker: { text: c.name, sid: c.speaker }, ref: c.ref, context: c.context, correct: !!r?.correct, gained: r?.gained ?? 0,
              whomOk: !!r?.whomOk, to: c.whom ? c.whom[c.whomAnswer] : null, swap: r?.swap ? { name: api.player(r.swap.with)?.name || '?', before: r.swap.before } : null });
          }
          return v;
        },
      };
    },
  };
}
