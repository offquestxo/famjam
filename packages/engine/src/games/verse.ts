// Finish the Verse (owner spec, Phase 7c). Ten rounds; each player gets a verse for their age at the same
// time, like Trivia (Kids, Teens, Adults):
//   1 choice · 2 tiles · 3 start the verse · 4 tiles · 5 choice · 6 speed round (5 verses, 10 s each)
//   7 tiles · 8 choice · 9 review (the verse most missed so far) · 10 Confidence finale
// Kids always get one missing word with 4 picture options. Wrong options are real phrases from other
// verses, in the same Bible version. The reference appears at halfway. Book bonus: after answering, pick
// the book; only before the hint (the reference gives the book away), not in the speed round or finale.
// Points (owner approved): right 500 + up to 500 for speed; tiles all or nothing; book +250; speed round
// 250 + up to 250 per verse; Confidence finale: choose up to your score (or 500 if lower), right adds it,
// wrong takes it away.
import type { Served, Translation, VerseItem } from '@famjam/content';
import { TRANSLATION_LABEL } from '@famjam/content';
import type { Api, GameEngine, Player } from '../types.ts';
import { fillDivine, shuffle, sub, TIER_LABEL, TIER_OF_AGE } from '../util.ts';
import type { GameMeta } from './meta.ts';

export const FV_POINTS = { correct: 500, speed: 500, speedRoundCorrect: 250, speedRoundSpeed: 250, book: 250, stakeFloor: 500 };
export const FV_TIME = { intro: 5000, question: 30000, tiles: 45000, speed: 10000, stake: 20000, reveal: 7000, speedReveal: 3000 };
export type Mode = 'choice' | 'tiles' | 'start';
export type RoundKind = 'normal' | 'speed' | 'review' | 'confidence';
/** Round layout (owner approved). */
export const FV_LAYOUT: { kind: RoundKind; mode: Mode }[] = [
  { kind: 'normal', mode: 'choice' }, { kind: 'normal', mode: 'tiles' }, { kind: 'normal', mode: 'start' }, { kind: 'normal', mode: 'tiles' },
  { kind: 'normal', mode: 'choice' }, { kind: 'speed', mode: 'choice' }, { kind: 'normal', mode: 'tiles' }, { kind: 'normal', mode: 'choice' },
  { kind: 'review', mode: 'choice' }, { kind: 'confidence', mode: 'choice' },
];
export const SPEED_VERSES = 5;
/** Tiles: at most this many words; a longer ending shows its first words with the start and tiles the rest. */
export const TILE_MAX = 9;
const TIERS = ['easy', 'medium', 'hard'] as const;
type TierKey = typeof TIERS[number];

/** The 66 books (Genesis to Revelation), for the book bonus choices. */
export const BOOKS = ['Genesis', 'Exodus', 'Leviticus', 'Numbers', 'Deuteronomy', 'Joshua', 'Judges', 'Ruth', '1 Samuel', '2 Samuel', '1 Kings', '2 Kings',
  '1 Chronicles', '2 Chronicles', 'Ezra', 'Nehemiah', 'Esther', 'Job', 'Psalms', 'Proverbs', 'Ecclesiastes', 'Song of Solomon', 'Isaiah', 'Jeremiah',
  'Lamentations', 'Ezekiel', 'Daniel', 'Hosea', 'Joel', 'Amos', 'Obadiah', 'Jonah', 'Micah', 'Nahum', 'Habakkuk', 'Zephaniah', 'Haggai', 'Zechariah',
  'Malachi', 'Matthew', 'Mark', 'Luke', 'John', 'Acts', 'Romans', '1 Corinthians', '2 Corinthians', 'Galatians', 'Ephesians', 'Philippians',
  'Colossians', '1 Thessalonians', '2 Thessalonians', '1 Timothy', '2 Timothy', 'Titus', 'Philemon', 'Hebrews', 'James', '1 Peter', '2 Peter',
  '1 John', '2 John', '3 John', 'Jude', 'Revelation'];

export interface VerseCfg extends GameMeta { content: Record<TierKey, Served<VerseItem>[]> }

/** A verse in one version: start and ending, split at " | ". */
export function splitVerse(t: string): [string, string] {
  const i = t.indexOf(' | ');
  return i < 0 ? [t, ''] : [t.slice(0, i), t.slice(i + 3)];
}
const esc = (w: string) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** Kids: the verse with every whole-word use of the blank word hidden. */
export const blankOut = (full: string, word: string) => full.replace(new RegExp(`\\b${esc(word)}\\b`, 'gi'), '____');

interface Item extends VerseItem { id: string }
interface Card {
  key: string; id: string; ref: string; book: string; mode: Mode | 'blank'; start: string; end: string; full: string;
  prompt: string; options: string[]; answer: number; tiles: string[]; tileEnd: string; pics: { w: string; e: string }[] | null;
  books: string[]; bookAnswer: number;
}
interface Ans { correct: boolean; ms: number; gained: number; beforeHint: boolean; choice: number | null; order: number[] | null; book: number | null; bookOk: boolean }
interface S {
  phase: 'intro' | 'stake' | 'question' | 'reveal'; round: number; step: number; endsAt: number; duration: number; startedAt: number; hint: boolean;
  tr: Translation; pools: Record<TierKey, Item[]>; next: Record<TierKey, number>; played: Record<TierKey, string[]>;
  missed: Record<TierKey, Record<string, number>>; cards: Partial<Record<TierKey, Card>>; answers: Record<string, Ans>; stakes: Record<string, number>;
}

export function makeVerse(cfg: VerseCfg): GameEngine<S> {
  const rounds = FV_LAYOUT.length;
  return {
    init(api) {
      const tr = api.settings.translation;
      const need = rounds - 1 + SPEED_VERSES; // fresh verses per tier (the review round repeats one)
      const pools = {} as Record<TierKey, Item[]>;
      for (const t of TIERS) {
        // Only verses that have the chosen version; keep each item's id with it (voice slot, review round).
        const have = cfg.content[t].filter(x => x.payload.text[tr]).map(x => ({ ...x, payload: { ...x.payload, id: x.id } }));
        pools[t] = api.draw(have, need) as Item[];
      }
      const rec = <V>(v: () => V) => ({ easy: v(), medium: v(), hard: v() });
      return { phase: 'intro', round: 0, step: 0, endsAt: 0, duration: 0, startedAt: 0, hint: false, tr, pools,
        next: rec(() => 0), played: rec(() => [] as string[]), missed: rec(() => ({} as Record<string, number>)), cards: {}, answers: {}, stakes: {} };
    },
    bind(s, api: Api) {
      const tierOf = (p: Player): TierKey => TIER_OF_AGE[p.age];
      const round = () => FV_LAYOUT[s.round - 1];
      const players = () => api.connectedPlayers();
      const stakeMax = (p: Player) => Math.max(p.score, FV_POINTS.stakeFloor);
      function setPhase(p: S['phase'], ms: number) { s.phase = p; s.duration = ms; s.endsAt = api.now + ms; }
      // Every verse of a tier in this version, divine name filled: the source of wrong options.
      const all = (t: TierKey) => cfg.content[t].filter(x => x.payload.text[s.tr]).map(x => fillDivine(x.payload, api.settings.divineName));
      const parts = (it: VerseItem) => splitVerse(it.text[s.tr]!);

      function pickItem(t: TierKey, review: boolean): Item | null {
        if (review) {
          const m = s.missed[t];
          const key = s.played[t].slice().sort((a, b) => (m[b] || 0) - (m[a] || 0))[0];
          if (key && m[key]) return s.pools[t].find(x => x.id === key) || null;
        }
        return s.pools[t][s.next[t]++] || null;
      }
      function others<T>(list: T[], not: T, n: number) { return shuffle(Array.from(new Set(list.filter(x => x !== not))), api.rng).slice(0, n); }
      function buildCard(t: TierKey, mode: Mode, review: boolean): Card | null {
        const it = pickItem(t, review); if (!it) return null;
        const [start, end] = parts(it), full = `${start} ${end}`.trim();
        const books = shuffle([it.book, ...others(BOOKS, it.book, 3)], api.rng);
        const c: Card = { key: it.id, id: it.id, ref: it.ref, book: it.book, mode, start, end, full, prompt: '', options: [], answer: 0, tiles: [], tileEnd: '', pics: null, books, bookAnswer: books.indexOf(it.book) };
        const pool = all(t);
        if (t === 'easy' && it.blank) {
          const [w, e] = it.blank;
          const pics = shuffle([{ w, e }, ...others(pool.filter(x => x.blank && x.blank[0] !== w).map(x => x.blank![0]), w, 3)
            .map(o => ({ w: o, e: pool.find(x => x.blank && x.blank[0] === o)!.blank![1] }))], api.rng);
          return { ...c, mode: 'blank', prompt: blankOut(full, w), pics, options: pics.map(p => p.w), answer: pics.findIndex(p => p.w === w) };
        }
        const words = end.split(/\s+/).filter(Boolean);
        if (mode === 'tiles' && words.length > 1) {
          const lead = words.slice(0, Math.max(0, words.length - TILE_MAX)), tw = words.slice(lead.length);
          let order = shuffle(tw.map((_, i) => i), api.rng);
          if (order.every((x, i) => x === i)) order = order.slice(1).concat(order[0]); // never already in order
          return { ...c, prompt: [start, ...lead].join(' '), tiles: order.map(i => tw[i]), tileEnd: tw.join(' ') };
        }
        if (mode === 'start') {
          const opts = shuffle([start, ...others(pool.map(x => splitVerse(x.text[s.tr]!)[0]), start, 3)], api.rng);
          return { ...c, mode, prompt: end, options: opts, answer: opts.indexOf(start) };
        }
        const opts = shuffle([end, ...others(pool.map(x => splitVerse(x.text[s.tr]!)[1]), end, 3)], api.rng);
        return { ...c, mode: 'choice', prompt: start, options: opts, answer: opts.indexOf(end) };
      }

      function nextRound() {
        api.clearTimers();
        s.round++; s.step = 0;
        if (s.round > rounds) return api.end();
        if (round().kind === 'confidence') { s.stakes = {}; setPhase('stake', api.T(FV_TIME.stake)); api.timer(s.duration, 'go'); return; }
        startQuestion();
      }
      function startQuestion() {
        api.clearTimers();
        const r = round();
        if (r.kind === 'speed') s.step++;
        const active = new Set(players().map(tierOf));
        s.cards = {};
        for (const t of TIERS) if (active.has(t)) { const c = buildCard(t, r.mode, r.kind === 'review'); if (c) { s.cards[t] = c; if (!s.played[t].includes(c.id)) s.played[t].push(c.id); } }
        s.answers = {}; s.hint = false; s.startedAt = api.now;
        const tiles = Object.values(s.cards).some(c => c!.tiles.length);
        setPhase('question', api.T(r.kind === 'speed' ? FV_TIME.speed : tiles ? FV_TIME.tiles : FV_TIME.question));
        api.timer(s.duration / 2, 'hint');
        api.timer(s.duration, 'reveal');
      }
      const card = (pid: string) => { const p = api.player(pid); return p ? s.cards[tierOf(p)] || null : null; };
      const bookOpen = (a: Ans) => a.beforeHint && !s.hint && a.book == null && (round().kind === 'normal' || round().kind === 'review');
      const allDone = () => { const ps = players(); return ps.length > 0 && ps.every(p => !card(p.id) || (s.answers[p.id] && !bookOpen(s.answers[p.id]))); };
      function reveal() {
        api.clearTimers();
        for (const p of api.players()) {
          const c = s.cards[tierOf(p)]; if (!c) continue;
          const a = s.answers[p.id];
          if (!a || !a.correct) s.missed[tierOf(p)][c.id] = (s.missed[tierOf(p)][c.id] || 0) + 1;
          if (!a) continue;
          p.score += a.gained + (a.bookOk ? FV_POINTS.book : 0);
          if (a.correct) { api.stat(p.id, 'correct', 1); api.stat(p.id, 'fastMs', a.ms, 'min'); }
          if (a.bookOk) api.stat(p.id, 'books', 1);
        }
        const speed = round().kind === 'speed';
        setPhase('reveal', api.T(speed ? FV_TIME.speedReveal : FV_TIME.reveal));
        api.timer(s.duration, speed && s.step < SPEED_VERSES ? 'go' : 'next');
      }
      function score(correct: boolean, pid: string) {
        const r = round();
        if (r.kind === 'confidence') { const st = s.stakes[pid] || 0; return correct ? st : -st; }
        if (!correct) return 0;
        const left = Math.max(0, s.endsAt - api.now) / Math.max(1, s.duration);
        return r.kind === 'speed' ? FV_POINTS.speedRoundCorrect + Math.round(FV_POINTS.speedRoundSpeed * left) : FV_POINTS.correct + Math.round(FV_POINTS.speed * left);
      }

      return {
        start() { setPhase('intro', api.T(FV_TIME.intro)); api.timer(s.duration, 'next'); },
        onTimer(key) {
          if (key === 'hint') { s.hint = true; if (allDone()) reveal(); }
          else if (key === 'go') startQuestion();
          else if (key === 'reveal') reveal();
          else nextRound();
        },
        skip() {
          if (s.phase === 'stake') startQuestion();
          else if (s.phase === 'question') reveal();
          else if (s.phase === 'reveal' && round()?.kind === 'speed' && s.step < SPEED_VERSES) startQuestion(); // next speed verse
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
          const a = s.answers[pid];
          if (msg.t === 'book') {
            if (!a || !bookOpen(a)) return false;
            const n = Number(msg.choice); if (!(n >= 0 && n < c.books.length)) return false;
            a.book = n; a.bookOk = n === c.bookAnswer;
          } else {
            if (a) return false;
            let correct: boolean, choice: number | null = null, order: number[] | null = null;
            if (msg.t === 'tiles' && c.tiles.length) {
              const o: number[] = Array.isArray(msg.order) ? msg.order.map(Number) : [];
              if (o.length !== c.tiles.length || new Set(o).size !== o.length || o.some(i => !(i >= 0 && i < c.tiles.length))) return false;
              correct = o.map(i => c.tiles[i]).join(' ') === c.tileEnd; // all or nothing (same words in the same order)
              order = o;
            } else if (msg.t === 'answer' && !c.tiles.length) {
              choice = Number(msg.choice); if (!(choice >= 0 && choice < c.options.length)) return false;
              correct = choice === c.answer;
            } else return false;
            s.answers[pid] = { correct, ms: api.now - s.startedAt, gained: score(correct, pid), beforeHint: !s.hint, choice, order, book: null, bookOk: false };
          }
          if (allDone()) reveal();
          return true;
        },
        hostView() {
          const r = s.round ? round() : null;
          const v: any = { type: 'verse', title: cfg.name, emoji: cfg.emoji, blurb: cfg.blurb, phase: s.phase, round: s.round, rounds, endsAt: s.endsAt, duration: s.duration,
            kind: r?.kind || null, step: s.step, steps: SPEED_VERSES, version: TRANSLATION_LABEL[s.tr], final: r?.kind === 'confidence' };
          if (s.phase === 'intro') return v;
          if (s.phase === 'stake') return { ...v, staking: players().map(p => ({ ...sub(p), done: s.stakes[p.id] != null })) };
          const rev = s.phase === 'reveal';
          v.cards = TIERS.filter(t => s.cards[t]).map(t => {
            const c = s.cards[t]!;
            return { tier: t, label: TIER_LABEL[t], mode: c.mode, prompt: c.prompt, tiles: c.tiles.length, ref: s.hint || rev ? c.ref : null,
              // Ette reads the Kids verse (voice slot per version; Family Edition per divine name).
              voice: t === 'easy' ? `${c.id}/${s.tr}${s.tr === 'FE' && /\{DIVINE_NAME\}/.test(cfg.content.easy.find(x => x.id === c.id)?.payload.text.FE || '') ? '/' + api.settings.divineName : ''}` : null,
              ...(rev ? { full: c.full, book: c.book } : {}) };
          });
          v.done = Object.keys(s.answers).filter(pid => !bookOpen(s.answers[pid]));
          if (rev) {
            v.results = api.players().filter(p => s.answers[p.id] || s.cards[tierOf(p)]).map(p => {
              const a = s.answers[p.id];
              return { ...sub(p), tier: tierOf(p), correct: !!a?.correct, answered: !!a, gained: a ? a.gained + (a.bookOk ? FV_POINTS.book : 0) : 0, bookOk: !!a?.bookOk, stake: r?.kind === 'confidence' ? s.stakes[p.id] || 0 : null };
            });
            v.board = api.leaderboard().slice(0, 8);
          }
          return v;
        },
        playerView(pid) {
          const p = api.player(pid);
          const r = s.round ? round() : null;
          const v: any = { type: 'verse', phase: s.phase, round: s.round, rounds, endsAt: s.endsAt, duration: s.duration, kind: r?.kind || null, step: s.step, steps: SPEED_VERSES, version: TRANSLATION_LABEL[s.tr] };
          if (s.phase === 'intro' || !p) return v;
          if (s.phase === 'stake') return { ...v, max: stakeMax(p), score: p.score, stake: s.stakes[pid] ?? null };
          const c = card(pid);
          if (!c) return { ...v, waiting: true };
          const a = s.answers[pid];
          Object.assign(v, { mode: c.mode, prompt: c.prompt, options: c.tiles.length ? null : c.options, tiles: c.tiles.length ? c.tiles : null,
            pics: c.pics, ref: s.hint || s.phase === 'reveal' ? c.ref : null, answered: !!a, stake: r?.kind === 'confidence' ? s.stakes[pid] || 0 : null,
            books: a && bookOpen(a) ? c.books : null, choice: a?.choice ?? null });
          if (s.phase === 'reveal') Object.assign(v, { full: c.full, end: c.end, start: c.start, book: c.book, correct: !!a?.correct, bookOk: !!a?.bookOk,
            gained: a ? a.gained + (a.bookOk ? FV_POINTS.book : 0) : 0 });
          return v;
        },
      };
    },
  };
}
