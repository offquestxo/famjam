// Bible Timeline (owner spec, Phase 7e). Six rounds of 45 s; every player orders cards from the same set,
// sized for their age: Kids 3, Teens 4, Adults 5 (Grand Timeline finale: 4, 6, 8, double points).
//   1 within one story · 2 one person's life · 3 across the whole Bible · 4 order of books
//   5 within one story · 6 Grand Timeline
// Kids and Teens get events spread through the set (first, middle, last), so their order stays clear-cut.
// Points (owner approved): 1000 shared across the neighbouring pairs (a pair scores when the first card
// really came first); a perfect order adds up to 500 for speed. "Lock it in" (optional, with "Submit
// order"): a perfect order adds 500, anything else takes 500 away. Grand Timeline: everything ×2. A score
// never goes below 0. Order only: players never see dates. The reveal shows the true order with
// references and each player's order; a big-picture timeline of eras grows across the rounds.
import type { Served, TimelineKind, TimelineSet } from '@famjam/content';
import { ERAS, timelineNarration } from '@famjam/content';
import type { Api, GameEngine, Player } from '../types.ts';
import { shuffle, sub, TIER_LABEL, TIER_OF_AGE } from '../util.ts';
import type { GameMeta } from './meta.ts';

export const TL_TIME = { intro: 5000, order: 45000, reveal: 12000 };
export const TL_POINTS = { pairs: 1000, speed: 500, lock: 500, grand: 2 };
export const TL_LAYOUT: TimelineKind[] = ['story', 'life', 'bible', 'books', 'story', 'grand'];
const TIERS = ['easy', 'medium', 'hard'] as const;
type TierKey = typeof TIERS[number];
/** Cards per age group (owner approved). */
export const TL_COUNT: Record<'normal' | 'grand', Record<TierKey, number>> = { normal: { easy: 3, medium: 4, hard: 5 }, grand: { easy: 4, medium: 6, hard: 8 } };

export interface TimelineCfg extends GameMeta { content: Served<TimelineSet>[] }

/** k indexes spread evenly through n (always the first and the last). */
export function spread(n: number, k: number): number[] {
  if (k >= n) return Array.from({ length: n }, (_, i) => i);
  if (k <= 1) return [0];
  return Array.from({ length: k }, (_, i) => Math.round(i * (n - 1) / (k - 1)));
}
/** Neighbouring pairs in the right order (ids are 'e' + true position). */
export const pairsRight = (ids: string[]) => ids.slice(1).filter((id, i) => +id.slice(1) > +ids[i].slice(1)).length;

type TSet = TimelineSet & { id: string };
interface Card { id: string; text: string; e: string; n: number }
interface Sub { at: number; ids: string[]; lock: boolean; left: number; ms: number }
interface Res { gained: number; right: number; pairs: number; perfect: boolean; lock: boolean; lockPts: number }
interface S {
  phase: 'intro' | 'order' | 'reveal'; round: number; endsAt: number; duration: number; startedAt: number;
  sets: TSet[]; cards: Partial<Record<TierKey, Card[]>>; tv: Card[];
  orders: Record<string, Sub>; results: Record<string, Res>; big: { text: string; e: string; era: string }[];
}

export function makeTimeline(cfg: TimelineCfg): GameEngine<S> {
  const rounds = TL_LAYOUT.length;
  return {
    init(api) {
      // One set per round, of the round's kind; when packs leave too few, any unused set fills in.
      const all: Served<TSet>[] = cfg.content.map(x => ({ ...x, payload: { ...x.payload, id: x.id } }));
      const sets: (TSet | null)[] = TL_LAYOUT.map(() => null);
      const used = new Set<string>();
      for (const kind of Array.from(new Set(TL_LAYOUT))) {
        const slots = TL_LAYOUT.map((k, i) => k === kind ? i : -1).filter(i => i >= 0);
        const got = api.draw(all.filter(x => x.payload.kind === kind), slots.length) as TSet[];
        slots.forEach((i, j) => { if (got[j]) { sets[i] = got[j]; used.add(got[j].id); } });
      }
      for (let i = 0; i < rounds; i++) if (!sets[i]) {
        const spare = shuffle(all.filter(x => !used.has(x.id)), api.rng).sort((a, b) => b.payload.events.length - a.payload.events.length)[0]
          || all[i % all.length];
        sets[i] = spare.payload; used.add(spare.id);
      }
      return { phase: 'intro', round: 0, endsAt: 0, duration: 0, startedAt: 0, sets: sets as TSet[], cards: {}, tv: [], orders: {}, results: {}, big: [] };
    },
    bind(s, api: Api) {
      const tierOf = (p: Player): TierKey => TIER_OF_AGE[p.age];
      const set = () => s.sets[s.round - 1];
      const grand = () => TL_LAYOUT[s.round - 1] === 'grand';
      const players = () => api.connectedPlayers();
      function setPhase(p: S['phase'], ms: number) { s.phase = p; s.duration = ms; s.endsAt = api.now + ms; }
      const cardsOf = (idx: number[]): Card[] => idx.map(n => { const ev = set().events[n]; return { id: 'e' + n, text: ev.text, e: ev.e, n }; });
      /** Shuffled, never already in order. */
      function mix(c: Card[]) {
        let sh = shuffle(c, api.rng);
        if (c.length > 1 && sh.every((x, i) => x.id === c[i].id)) sh = sh.slice(1).concat(sh[0]);
        return sh;
      }
      const kidsIn = () => players().some(p => tierOf(p) === 'easy');

      function nextRound() {
        api.clearTimers();
        s.round++;
        if (s.round > rounds) return api.end();
        const n = set().events.length, size = TL_COUNT[grand() ? 'grand' : 'normal'];
        s.cards = {};
        for (const t of TIERS) s.cards[t] = mix(cardsOf(spread(n, size[t])));
        s.tv = mix(cardsOf(spread(n, n)));
        s.orders = {}; s.results = {}; s.startedAt = api.now;
        setPhase('order', api.T(TL_TIME.order));
        api.timer(s.duration, 'reveal');
      }
      function reveal() {
        api.clearTimers();
        const mult = grand() ? TL_POINTS.grand : 1;
        for (const p of api.players()) {
          const o = s.orders[p.id]; if (!o) continue;
          const pairs = o.ids.length - 1, right = pairsRight(o.ids), perfect = right === pairs;
          let pts = Math.round(TL_POINTS.pairs * right / Math.max(1, pairs)) + (perfect ? Math.round(TL_POINTS.speed * o.left) : 0);
          const lockPts = o.lock ? (perfect ? TL_POINTS.lock : -TL_POINTS.lock) * mult : 0;
          pts = pts * mult + lockPts;
          const before = p.score; p.score = Math.max(0, p.score + pts);
          s.results[p.id] = { gained: p.score - before, right, pairs, perfect, lock: o.lock, lockPts };
          if (perfect) { api.stat(p.id, 'perfect', 1); api.stat(p.id, 'perfectMs', Math.round(o.ms / (api.speed || 1)), 'min'); }
          if (lockPts > 0) api.stat(p.id, 'lockWon', lockPts);
        }
        // The big picture grows with every round's events (not the order of books).
        for (const ev of set().events) if (ev.era && !s.big.some(b => b.text === ev.text)) s.big.push({ text: ev.text, e: ev.e, era: ev.era });
        setPhase('reveal', api.T(TL_TIME.reveal));
        api.timer(s.duration, 'next');
      }
      const allIn = () => { const c = players(); return c.length > 0 && c.every(p => p.id in s.orders); };
      const bigView = () => ERAS.map(([key, label]) => ({ key, label, events: s.big.filter(b => b.era === key).map(b => ({ text: b.text, e: b.e })) }));

      return {
        start() { setPhase('intro', api.T(TL_TIME.intro)); api.timer(s.duration, 'next'); },
        onTimer(key) { if (key === 'reveal') reveal(); else nextRound(); },
        skip() { if (s.phase === 'order') reveal(); else nextRound(); },
        onPlayerLeave() { if (s.phase === 'order' && allIn()) reveal(); },
        onAction(pid, msg) {
          const p = api.player(pid);
          if (!p || msg.t !== 'order' || s.phase !== 'order' || pid in s.orders || !Array.isArray(msg.ids)) return false;
          const mine = s.cards[tierOf(p)] || [];
          const ids: string[] = msg.ids.map(String);
          if (ids.length !== mine.length || new Set(ids).size !== ids.length || !ids.every(id => mine.some(x => x.id === id))) return false;
          s.orders[pid] = { at: api.now, ids, lock: msg.lock === true, left: Math.max(0, s.endsAt - api.now) / Math.max(1, s.duration), ms: api.now - s.startedAt };
          if (allIn()) reveal();
          return true;
        },
        hostView() {
          const kind = s.round ? TL_LAYOUT[s.round - 1] : null;
          const v: any = { type: 'timeline', title: cfg.name, emoji: cfg.emoji, phase: s.phase, round: s.round, rounds, endsAt: s.endsAt, duration: s.duration, blurb: cfg.blurb,
            kind, grand: kind === 'grand', big: bigView() };
          if (s.phase === 'intro') return v;
          const st = set();
          const tiers = TIERS.filter(t => players().some(p => tierOf(p) === t)).map(t => ({ tier: t, label: TIER_LABEL[t], count: s.cards[t]!.length }));
          Object.assign(v, { setId: st.id, setTitle: st.title, items: s.tv, tiers, done: Object.keys(s.orders), locked: Object.keys(s.orders).filter(id => s.orders[id].lock),
            total: players().length });
          if (s.phase === 'reveal') {
            const evs = st.events;
            Object.assign(v, {
              correct: evs.map((ev, n) => ({ text: ev.text, ref: ev.ref, e: ev.e, n })),
              // Ette narrates the order only when a Kids player is in the room (owner, Phase 7e).
              narrate: kidsIn() ? { id: `${st.id}/order`, text: timelineNarration(evs.map(e => e.text)) } : null,
              results: api.players().filter(p => s.results[p.id]).map(p => {
                const r = s.results[p.id], ids = s.orders[p.id].ids;
                return { ...sub(p), tier: tierOf(p), ...r, order: ids.map((id, i) => ({ n: +id.slice(1), e: evs[+id.slice(1)].e, ok: i === 0 ? null : +id.slice(1) > +ids[i - 1].slice(1) })) };
              }),
              board: api.leaderboard().slice(0, 8),
            });
          }
          return v;
        },
        playerView(pid) {
          const p = api.player(pid);
          const kind = s.round ? TL_LAYOUT[s.round - 1] : null;
          const v: any = { type: 'timeline', phase: s.phase, round: s.round, rounds, endsAt: s.endsAt, duration: s.duration, kind, grand: kind === 'grand',
            lockPts: TL_POINTS.lock * (kind === 'grand' ? TL_POINTS.grand : 1) };
          if (s.phase === 'intro' || !p) return v;
          const st = set(), mine = s.cards[tierOf(p)] || [];
          Object.assign(v, { setId: st.id, setTitle: st.title, items: mine, submitted: pid in s.orders, locked: !!s.orders[pid]?.lock });
          if (s.phase === 'reveal') {
            const r = s.results[pid], evs = st.events;
            Object.assign(v, { correct: mine.slice().sort((a, b) => a.n - b.n).map(c => ({ text: c.text, ref: evs[c.n].ref, e: c.e })),
              mine: (s.orders[pid]?.ids || []).map(id => mine.find(x => x.id === id)!.text),
              gained: r?.gained ?? 0, right: r?.right ?? 0, pairs: r?.pairs ?? mine.length - 1, perfect: !!r?.perfect, lockGained: r?.lockPts ?? 0 });
          }
          return v;
        },
      };
    },
  };
}
