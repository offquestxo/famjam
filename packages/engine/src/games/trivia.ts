// Family Trivia and Bible Trivia (HANDOFF.md sections 6 and 7, owner's Phase 4 rules).
//
//   intro → [vote → Q → reveal ×3] ×3 rounds → confidence → Q10 → reveal (→ Bible bonus Q → reveal) → end
//
// Each player gets a question for their age group (Kids / Teens / Adults), same points.
// Before each round of 3 the players vote a category; Family Trivia also offers
// "Know Your Family" ("Who said this?" from the lobby answers). Scoring: 500 for correct
// + up to 500 for speed + streak bonus (+100 per answer in a row after the first, max
// +300); -100 for a wrong answer in round 3. Power-ups (one of each per player, one per
// question): 50/50, Double points, Swap (your score on this question trades places with the leader's).
// Q10 is the Confidence Round: put up to your score (or 500) on it; right adds it, wrong takes it away.
import type { MemoryVerse, QuizItem, Served, Tiered, VerseText } from '@famjam/content';
import { TRANSLATION_LABEL } from '@famjam/content';
import type { Api, GameEngine, Player } from '../types.ts';
import { shuffle, TIER_OF_AGE, TIER_LABEL, sub, size, fillDivine } from '../util.ts';
import type { GameMeta } from './meta.ts';

export interface TriviaCat { id: string; label: string; emoji: string }
export interface TriviaCfg extends GameMeta {
  content: Tiered<Served<QuizItem>>;
  cats: TriviaCat[];
  /** Offer the Know Your Family category (Family Trivia). */
  family?: boolean;
  /** Bible Trivia: verse quotes on reveals, memory verse at the start, bonus question at the end. */
  memory?: Served<MemoryVerse>[];
}

export const QUESTIONS = 10;
export const PER_ROUND = 3;
export const Q_TIME = 30000;
export const VOTE_TIME = 15000;
export const CONFIDENCE_TIME = 20000;
export const REVEAL_TIME = 7000;
export const STREAK_STEP = 100, STREAK_MAX = 300;
export const PENALTY = 100;
export const STAKE_FLOOR = 500;
export const POWERS = ['fifty', 'double', 'swap'] as const;
export type Power = typeof POWERS[number];
export const KYF: TriviaCat = { id: 'kyf', label: 'Know Your Family', emoji: '👪' };
const MIXED: TriviaCat = { id: 'mixed', label: 'Mixed bag', emoji: '🎲' };

type Kind = 'mc' | 'tf' | 'pic' | 'snd' | 'kyf';
interface Card {
  q: string; options: string[]; answer: number; kind: Kind; ref: string | null;
  /** Content id (art and sound slots), or null. */
  id: string | null;
  /** Kids picture answers: slot number (1-4) per option. */
  pics: number[] | null;
  quote: VerseText | null;
}
interface Answer { choice: number; left: number }
interface S {
  phase: 'intro' | 'vote' | 'question' | 'reveal' | 'confidence';
  q: number; endsAt: number; duration: number;
  tiers: string[]; activeTiers: string[];
  cat: string;
  choices: string[]; votes: Record<string, string>;
  used: string[];
  cards: Record<string, Card>;
  /** Know Your Family: the player who wrote the answer (sits the question out). */
  author: string | null;
  answers: Record<string, Answer>;
  results: Record<string, { gained: number; correct: boolean; power: Power | null; swap: { with: string; before: number } | null }>;
  streak: Record<string, number>;
  powers: Record<string, Power[]>;
  armed: Record<string, Power>;
  fifty: Record<string, number[]>;
  leader: string | null;
  stakes: Record<string, number>;
  catRight: Record<string, Record<string, number>>;
  memory: MemoryVerse | null;
}

export function makeTrivia(cfg: TriviaCfg): GameEngine<S> {
  const allCats = [...cfg.cats, ...(cfg.family ? [KYF] : []), MIXED];
  const catInfo = (id: string) => allCats.find(c => c.id === id) || MIXED;
  return {
    init(api) {
      const memory = cfg.memory?.length ? api.draw(cfg.memory, 1)[0] || null : null;
      return {
        phase: 'intro', q: 0, endsAt: 0, duration: 0, tiers: ['easy', 'medium', 'hard'], activeTiers: [],
        cat: 'mixed', choices: [], votes: {}, used: [], cards: {}, author: null,
        answers: {}, results: {}, streak: {}, powers: {}, armed: {}, fifty: {}, leader: null, stakes: {}, catRight: {}, memory,
      };
    },
    bind(s, api: Api) {
      const tierOf = (p: Player) => TIER_OF_AGE[p.age];
      const cardFor = (p: Player): Card | undefined => s.cards.all || s.cards[tierOf(p)];
      const setPhase = (p: S['phase'], ms: number) => { s.phase = p; s.duration = ms; s.endsAt = api.now + ms; };
      /** 1-3 (the round being voted on during a vote), 0 for the finale and bonus. */
      const round = () => (s.phase === 'vote' ? s.q / PER_ROUND + 1 : s.q <= QUESTIONS - 1 ? Math.ceil(s.q / PER_ROUND) : 0);
      const isConfidence = () => s.q === QUESTIONS;
      const isBonus = () => s.q > QUESTIONS;
      const penaltyOn = () => s.q > PER_ROUND * 2 && s.q < QUESTIONS;
      const powersOf = (pid: string) => s.powers[pid] || (s.powers[pid] = [...POWERS]);
      /** Swap needs a leader ahead of you: not when you lead or are tied for the lead. */
      const canSwap = (pid: string) => { const L = s.leader && api.player(s.leader), me = api.player(pid); return !!L && !!me && L.id !== pid && me.score < L.score; };
      const stakeMax = (p: Player) => Math.max(p.score, STAKE_FLOOR);
      const players = () => api.connectedPlayers();
      const answering = () => players().filter(p => p.id !== s.author && cardFor(p));

      // ---------- content ----------
      const unused = (t: string, cat: string) => cfg.content[t as 'easy'].filter(x => !s.used.includes(x.id) && (cat === 'mixed' || x.payload.cat === cat));
      const lobbyPool = () => {
        const out: { pid: string; id: string; q: string; a: string }[] = [];
        for (const p of players()) for (const a of p.answers) if (a.a.trim() && !s.used.includes(`kyf:${p.id}:${a.id}`)) out.push({ pid: p.id, id: a.id, q: a.q, a: a.a });
        return out;
      };
      const kyfOk = (n: number) => !!cfg.family && players().length >= 3 && lobbyPool().length >= n;
      function available(): string[] {
        const tiers = activeTiers();
        const out = cfg.cats.filter(c => tiers.every(t => unused(t, c.id).length > 0)).map(c => c.id);
        if (kyfOk(PER_ROUND)) out.push(KYF.id);
        return out;
      }
      function activeTiers() {
        const t = s.tiers.filter(x => players().some(p => tierOf(p) === x));
        return t.length ? t : [s.tiers[s.tiers.length - 1]];
      }
      function makeCard(it: Served<QuizItem>): Card {
        const p = fillDivine(it.payload, api.settings.divineName);
        const kind: Kind = p.kind === 'tf' || p.kind === 'pic' || p.kind === 'snd' ? p.kind : 'mc';
        let options: string[], pics: number[] | null = null;
        if (kind === 'tf') options = ['True', 'False'];
        else {
          const order = shuffle([0, 1, 2, 3].slice(0, 1 + Math.min(3, p.w.length)), api.rng);
          options = order.map(i => (i === 0 ? p.a : p.w[i - 1]));
          if (p.picAnswers) pics = order.map(i => i + 1);
        }
        const answer = kind === 'tf' ? (p.a.trim().toLowerCase() === 'true' ? 0 : 1) : options.indexOf(p.a);
        return { q: p.q, options, answer, kind, ref: p.ref || null, id: it.id, pics, quote: p.quote || null };
      }
      function pickItem(t: string, cat: string): Served<QuizItem> | null {
        for (const pool of [unused(t, cat), unused(t, 'mixed'), cfg.content[t as 'easy']]) {
          if (!pool.length) continue;
          // api.draw keeps the no-repeat memory; it returns payloads, so carry the id inside.
          const got = api.draw(pool.map(x => ({ ...x, payload: { x } })), 1)[0] as { x: Served<QuizItem> } | undefined;
          if (got) return got.x;
        }
        return null;
      }
      function kyfCard(): boolean {
        const pool = lobbyPool();
        if (!pool.length || players().length < 3) return false;
        const pick = pool[Math.floor(api.rng() * pool.length)];
        const author = api.player(pick.pid)!;
        const others = shuffle(players().filter(p => p.id !== pick.pid), api.rng).slice(0, 3);
        const names = shuffle([author, ...others], api.rng);
        s.used.push(`kyf:${pick.pid}:${pick.id}`);
        s.author = pick.pid;
        s.cards = { all: { q: `Who answered “${pick.q}” with “${pick.a.trim()}”?`, options: names.map(p => p.name), answer: names.indexOf(author), kind: 'kyf', ref: null, id: null, pics: null, quote: null } };
        return true;
      }

      // ---------- flow ----------
      function advance() {
        api.clearTimers();
        if (s.q === QUESTIONS) return s.memory && !isBonus() ? startQuestion() : api.end();
        if (s.q > QUESTIONS) return api.end();
        if (s.q === QUESTIONS - 1) return startConfidence();
        if (s.q % PER_ROUND === 0) return startVote();
        startQuestion();
      }
      function startVote() {
        s.choices = available();
        s.votes = {};
        if (s.choices.length < 2) { s.cat = s.choices[0] || 'mixed'; return startQuestion(); }
        setPhase('vote', api.T(VOTE_TIME));
        api.timer(s.duration, 'vote');
      }
      function endVote() {
        api.clearTimers();
        const n: Record<string, number> = {};
        for (const c of Object.values(s.votes)) n[c] = (n[c] || 0) + 1;
        const top = Math.max(0, ...Object.values(n));
        const best = top ? s.choices.filter(c => n[c] === top) : s.choices;
        s.cat = best[Math.floor(api.rng() * best.length)];
        startQuestion();
      }
      function startConfidence() {
        const av = available().filter(c => c !== KYF.id);
        s.cat = av.length ? av[Math.floor(api.rng() * av.length)] : 'mixed';
        s.stakes = {};
        setPhase('confidence', api.T(CONFIDENCE_TIME));
        api.timer(s.duration, 'confidence');
      }
      function startQuestion() {
        api.clearTimers();
        s.q++;
        s.answers = {}; s.results = {}; s.armed = {}; s.fifty = {}; s.author = null; s.cards = {};
        s.activeTiers = activeTiers();
        const top = api.leaderboard()[0];
        s.leader = top && top.score > 0 ? top.id : null;
        if (isBonus() && s.memory) {
          s.cards = { all: makeCard({ id: 'memory', pack: '', ageTier: 'all', payload: s.memory.bonus }) };
        } else if (!(s.cat === KYF.id && !isConfidence() && kyfCard())) {
          for (const t of s.activeTiers) {
            const it = pickItem(t, s.cat === KYF.id ? 'mixed' : s.cat);
            if (!it) continue;
            s.used.push(it.id);
            s.cards[t] = makeCard(it);
          }
        }
        setPhase('question', api.T(Q_TIME));
        api.timer(s.duration, 'reveal');
      }
      function reveal() {
        api.clearTimers();
        const res: S['results'] = {};
        const delta: Record<string, number> = {};
        for (const p of players()) {
          const a = s.answers[p.id], c = cardFor(p);
          if (!c || p.id === s.author) continue;
          const power = s.armed[p.id] || null;
          const correct = !!a && a.choice === c.answer;
          let g = 0;
          if (isConfidence()) { const stake = s.stakes[p.id] || 0; g = a ? (correct ? stake : -stake) : 0; }
          else if (correct) {
            const n = (s.streak[p.id] || 0) + 1;
            g = 500 + Math.round(500 * a.left) + Math.min(STREAK_MAX, STREAK_STEP * (n - 1));
            if (power === 'double') g *= 2;
          } else if (a && penaltyOn()) g = -PENALTY;
          s.streak[p.id] = correct ? (s.streak[p.id] || 0) + 1 : 0;
          res[p.id] = { gained: g, correct, power, swap: null };
          delta[p.id] = g;
          if (a) api.stat(p.id, 'answered', 1);
          if (correct) {
            api.stat(p.id, 'correct', 1);
            api.stat(p.id, 'fastMs', Math.round((1 - a.left) * s.duration / (api.speed || 1)), 'min');
            api.stat(p.id, 'bestStreak', s.streak[p.id], 'max');
            if (s.cat !== 'mixed' && !isConfidence() && !isBonus()) {
              const cr = s.catRight[p.id] || (s.catRight[p.id] = {});
              cr[s.cat] = (cr[s.cat] || 0) + 1;
              api.stat(p.id, 'catBest', cr[s.cat], 'max');
            }
          }
        }
        // Swap: your score on this question and the leader's trade places (after Double, streak and
        // penalty). Nobody takes points. Two swaps with the same leader apply in the order they were played.
        const L = s.leader;
        if (L && res[L]) for (const id of Object.keys(s.armed)) {
          if (s.armed[id] !== 'swap' || id === L || !res[id]) continue;
          const mine = delta[id], theirs = delta[L];
          res[id].swap = { with: L, before: mine }; res[L].swap = { with: id, before: theirs };
          delta[id] = theirs; delta[L] = mine;
          api.stat(id, 'swaps', 1);
        }
        for (const [id, g] of Object.entries(delta)) {
          const p = api.player(id); if (!p) continue;
          const before = p.score; p.score = Math.max(0, p.score + g); res[id].gained = p.score - before;
        }
        s.results = res;
        api.leaderboard().forEach((p, i) => api.stat(p.id, 'lowRank', i + 1, 'max'));
        setPhase('reveal', api.T(REVEAL_TIME));
        api.timer(s.duration, 'next');
      }
      const allAnswered = () => { const c = answering(); return c.length > 0 && c.every(p => s.answers[p.id]); };
      const allVoted = () => players().every(p => s.votes[p.id]);
      const allStaked = () => players().every(p => s.stakes[p.id] != null);
      function settle() {
        if (s.phase === 'question' && allAnswered()) reveal();
        else if (s.phase === 'vote' && allVoted()) endVote();
        else if (s.phase === 'confidence' && allStaked()) startQuestion();
      }

      // ---------- views ----------
      const tr = () => api.settings.translation;
      const catView = (id: string) => { const c = catInfo(id); return { id: c.id, label: c.label, emoji: c.emoji }; };
      const cardView = (c: Card, t: string | null) => ({
        tier: t, label: t && t !== 'all' ? TIER_LABEL[t] : null, q: c.q, options: c.options, kind: c.kind,
        img: c.kind === 'pic' && c.id ? `pic.question.${c.id}` : null,
        snd: c.kind === 'snd' && c.id ? `snd.question.${c.id}` : null,
        voice: c.id || null, // Ette reads it: slot ette_q_<id> (packages/ui/src/voice)
        pics: c.pics && c.id ? c.pics.map(n => `pic.answer.${c.id}.${n}`) : null,
      });
      const common = () => ({
        type: 'trivia', title: cfg.name, emoji: cfg.emoji, bible: !!cfg.memory, phase: s.phase, qn: s.q, questions: QUESTIONS,
        round: round(), final: isConfidence() || s.phase === 'confidence', bonus: isBonus(), penalty: penaltyOn(), endsAt: s.endsAt, duration: s.duration, cat: catView(s.cat),
      });
      const memoryView = () => (s.memory?.text[tr()] ? { ref: s.memory.ref, text: s.memory.text[tr()], translation: TRANSLATION_LABEL[tr()] } : null);

      return {
        start() { setPhase('intro', api.T(s.memory ? 10000 : 4000)); api.timer(s.duration, 'next'); },
        onTimer(key) {
          if (key === 'reveal') reveal();
          else if (key === 'vote') endVote();
          else if (key === 'confidence') startQuestion();
          else advance();
        },
        skip() {
          if (s.phase === 'question') reveal();
          else if (s.phase === 'vote') endVote();
          else if (s.phase === 'confidence') startQuestion();
          else advance();
        },
        onPlayerLeave() { settle(); },
        onAction(pid, msg) {
          const p = api.player(pid);
          if (!p || !msg || typeof msg !== 'object') return false;
          if (msg.t === 'vote') {
            if (s.phase !== 'vote' || !s.choices.includes(msg.cat) || s.votes[pid]) return false;
            s.votes[pid] = msg.cat; settle(); return true;
          }
          if (msg.t === 'confidence') {
            if (s.phase !== 'confidence' || s.stakes[pid] != null) return false;
            const n = Math.floor(Number(msg.n));
            if (!(n >= 0)) return false;
            s.stakes[pid] = Math.min(n, stakeMax(p)); settle(); return true;
          }
          if (s.phase !== 'question' || pid === s.author) return false;
          const card = cardFor(p);
          if (!card) return false;
          if (msg.t === 'power') {
            const k = msg.kind as Power;
            const left = powersOf(pid);
            if (isConfidence() || isBonus() || s.answers[pid] || s.armed[pid] || !left.includes(k)) return false;
            if (k === 'fifty' && card.options.length <= 2) return false;
            if (k === 'swap' && !canSwap(pid)) return false;
            left.splice(left.indexOf(k), 1);
            s.armed[pid] = k;
            if (k === 'fifty') {
              const wrong = shuffle(card.options.map((_, i) => i).filter(i => i !== card.answer), api.rng);
              s.fifty[pid] = wrong.slice(0, card.options.length - 2).sort();
            }
            return true;
          }
          if (msg.t === 'answer') {
            const choice = Number(msg.choice);
            if (s.answers[pid] || !Number.isInteger(choice) || choice < 0 || choice >= card.options.length || s.fifty[pid]?.includes(choice)) return false;
            if (isConfidence() && s.stakes[pid] == null) s.stakes[pid] = 0;
            s.answers[pid] = { choice, left: Math.max(0, s.endsAt - api.now) / s.duration };
            settle();
            return true;
          }
          return false;
        },
        hostView() {
          const v: any = common();
          if (s.phase === 'intro') return { ...v, blurb: cfg.blurb, memory: memoryView() };
          if (s.phase === 'vote') {
            return { ...v, choices: s.choices.map(id => ({ ...catView(id), voters: players().filter(p => s.votes[p.id] === id).map(sub) })), voted: size(s.votes), total: players().length };
          }
          if (s.phase === 'confidence') return { ...v, staking: players().map(p => ({ ...sub(p), done: s.stakes[p.id] != null })) };
          const shared = !!s.cards.all;
          v.cards = (shared ? ['all'] : s.activeTiers.filter(t => s.cards[t])).map(t => {
            const c = s.cards[t];
            const cv: any = cardView(c, shared ? null : t);
            if (s.phase === 'reveal') {
              cv.answer = c.answer;
              cv.ref = c.ref;
              cv.quote = c.quote?.[tr()] ?? null;
              cv.counts = c.options.map((_, i) => players().filter(p => (shared || tierOf(p) === t) && s.answers[p.id]?.choice === i).length);
            }
            return cv;
          });
          v.author = s.author ? sub(api.player(s.author)!) : null;
          v.answered = size(s.answers);
          v.total = answering().length;
          v.powered = Object.entries(s.armed).map(([id, k]) => { const p = api.player(id); return p ? { ...sub(p), power: k } : null; }).filter(Boolean);
          if (s.phase === 'reveal') {
            v.results = api.players().filter(p => s.results[p.id]).map(p => ({ ...sub(p), ...s.results[p.id], answered: !!s.answers[p.id], choice: s.answers[p.id]?.choice ?? null, swapWith: s.results[p.id].swap ? sub(api.player(s.results[p.id].swap!.with)!) : null, stake: isConfidence() ? s.stakes[p.id] || 0 : null }));
            v.board = api.leaderboard().slice(0, 8);
          }
          return v;
        },
        playerView(pid) {
          const p = api.player(pid)!;
          const v: any = common();
          if (s.phase === 'intro') return { ...v, memory: memoryView() };
          if (s.phase === 'vote') return { ...v, choices: s.choices.map(catView), myVote: s.votes[pid] || null };
          if (s.phase === 'confidence') return { ...v, max: stakeMax(p), score: p.score, stake: s.stakes[pid] ?? null };
          const c = cardFor(p);
          if (!c) return { ...v, waiting: true };
          const a = s.answers[pid];
          Object.assign(v, cardView(c, s.cards.all ? null : tierOf(p)), {
            sitOut: pid === s.author, chosen: a ? a.choice : null, armed: s.armed[pid] || null, hidden: s.fifty[pid] || [],
            powers: isConfidence() || isBonus() ? [] : powersOf(pid),
            canSwap: canSwap(pid), stake: isConfidence() ? s.stakes[pid] || 0 : null, streak: s.streak[pid] || 0,
          });
          if (s.phase === 'reveal') {
            const r = s.results[pid];
            Object.assign(v, { answer: c.answer, ref: c.ref, quote: c.quote?.[tr()] ?? null, gained: r ? r.gained : 0, correct: !!r?.correct, swap: r?.swap ? { name: api.player(r.swap.with)?.name || '?', before: r.swap.before } : null, rank: api.leaderboard().findIndex(x => x.id === pid) + 1 });
          }
          return v;
        },
      };
    },
  };
}
