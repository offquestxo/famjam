// Kahoot-style multiple choice. "tiered" quizzes give each player a question
// matched to their age group (Kids / Teens / Adults) in the same round.
import type { QuizItem, Served, Tiered } from '@famjam/content';
import type { Api, GameEngine, Player } from '../types.ts';
import { shuffle, TIER_OF_AGE, TIER_LABEL, sub, size } from '../util.ts';
import type { GameMeta } from './meta.ts';

export interface QuizCfg extends GameMeta { tiered?: boolean; rounds?: number; time?: number; content: Served<QuizItem>[] | Tiered<Served<QuizItem>> }
interface Card { q: string; options: string[]; answer: number; ref: string | null }
interface S {
  phase: 'intro' | 'question' | 'reveal'; round: number; endsAt: number; duration: number;
  tiers: string[]; pools: Record<string, QuizItem[]>;
  cards: Record<string, Card>; answers: Record<string, { choice: number; gained: number }>; activeTiers: string[];
  /** Correct answers in a row, per player (for the Streak award). */
  streak?: Record<string, number>;
}

export function makeQuiz(cfg: QuizCfg): GameEngine<S> {
  const rounds = cfg.rounds || 8;
  const time = cfg.time || 20000;
  return {
    init(api) {
      const tiers = cfg.tiered ? ['easy', 'medium', 'hard'] : ['all'];
      const pools: Record<string, QuizItem[]> = {};
      for (const t of tiers) pools[t] = api.draw(cfg.tiered ? (cfg.content as Tiered<Served<QuizItem>>)[t as 'easy'] : cfg.content as Served<QuizItem>[], rounds);
      return { phase: 'intro', round: 0, endsAt: 0, duration: 0, tiers, pools, cards: {}, answers: {}, activeTiers: [], streak: {} };
    },
    bind(s, api: Api) {
      const tierOf = (p: Player) => cfg.tiered ? TIER_OF_AGE[p.age] : 'all';
      function setPhase(p: S['phase'], ms: number) { s.phase = p; s.duration = ms; s.endsAt = api.now + ms; }

      function nextQuestion() {
        api.clearTimers();
        s.round++;
        if (s.round > rounds) return api.end();
        s.answers = {};
        s.cards = {};
        for (const t of s.tiers) {
          const item = s.pools[t][s.round - 1];
          const options = shuffle([item.a, ...item.w.slice(0, 3)], api.rng);
          s.cards[t] = { q: item.q, options, answer: options.indexOf(item.a), ref: item.ref || null };
        }
        s.activeTiers = s.tiers.filter(t => api.connectedPlayers().some(p => tierOf(p) === t));
        if (!s.activeTiers.length) s.activeTiers = [s.tiers[s.tiers.length - 1]];
        setPhase('question', api.T(time));
        api.timer(s.duration, 'reveal');
      }

      function reveal() {
        api.clearTimers();
        for (const [pid, a] of Object.entries(s.answers)) { const p = api.player(pid); if (p) p.score += a.gained; }
        // Award stats: streaks and each player's lowest place so far (for Comeback).
        const streak = s.streak || (s.streak = {});
        for (const p of api.connectedPlayers()) {
          streak[p.id] = (s.answers[p.id]?.gained || 0) > 0 ? (streak[p.id] || 0) + 1 : 0;
          api.stat(p.id, 'bestStreak', streak[p.id], 'max');
        }
        api.leaderboard().forEach((p, i) => api.stat(p.id, 'lowRank', i + 1, 'max'));
        setPhase('reveal', api.T(7000));
        api.timer(s.duration, 'next');
      }

      function allAnswered() {
        const c = api.connectedPlayers();
        return c.length > 0 && c.every(p => s.answers[p.id]);
      }

      return {
        start() { setPhase('intro', api.T(3500)); api.timer(s.duration, 'next'); },
        onTimer(key) { if (key === 'reveal') reveal(); else nextQuestion(); },
        skip() { if (s.phase === 'question') reveal(); else nextQuestion(); },
        onPlayerLeave() { if (s.phase === 'question' && allAnswered()) reveal(); },
        onAction(pid, msg) {
          if (msg.t !== 'answer' || s.phase !== 'question' || s.answers[pid]) return false;
          const p = api.player(pid);
          if (!p) return false;
          const card = s.cards[tierOf(p)];
          const choice = Number(msg.choice);
          if (!card || !(choice >= 0 && choice < card.options.length)) return false;
          const left = Math.max(0, s.endsAt - api.now) / s.duration;
          const gained = choice === card.answer ? 500 + Math.round(500 * left) : 0;
          s.answers[pid] = { choice, gained };
          api.stat(pid, 'answered', 1);
          if (gained) { api.stat(pid, 'correct', 1); api.stat(pid, 'fastMs', api.now - (s.endsAt - s.duration), 'min'); }
          if (allAnswered()) reveal();
        },
        hostView() {
          const v: any = { type: 'quiz', title: cfg.name, emoji: cfg.emoji, phase: s.phase, round: s.round, rounds, endsAt: s.endsAt, duration: s.duration };
          if (s.phase === 'intro') return { ...v, blurb: cfg.blurb, tiered: !!cfg.tiered };
          v.cards = s.activeTiers.map(t => {
            const c = s.cards[t];
            const card: any = { tier: t, label: cfg.tiered ? TIER_LABEL[t] : null, q: c.q, options: c.options, ref: s.phase === 'reveal' ? c.ref : null };
            if (s.phase === 'reveal') {
              card.answer = c.answer;
              card.counts = c.options.map((_, i) => Object.entries(s.answers).filter(([pid, a]) => { const p = api.player(pid); return a.choice === i && !!p && tierOf(p) === t; }).length);
            }
            return card;
          });
          v.answered = size(s.answers);
          v.total = api.connectedPlayers().length;
          if (s.phase === 'reveal') {
            v.results = api.players().map(p => ({ ...sub(p), gained: s.answers[p.id]?.gained || 0, answered: !!s.answers[p.id] }));
            v.board = api.leaderboard().slice(0, 8);
          }
          return v;
        },
        playerView(pid) {
          const p = api.player(pid)!;
          const v: any = { type: 'quiz', phase: s.phase, round: s.round, rounds, endsAt: s.endsAt, duration: s.duration, title: cfg.name };
          if (s.phase === 'intro') return v;
          const c = s.cards[tierOf(p)];
          const a = s.answers[pid];
          Object.assign(v, { q: c.q, options: c.options, label: cfg.tiered ? TIER_LABEL[tierOf(p)] : null, chosen: a ? a.choice : null });
          if (s.phase === 'reveal') Object.assign(v, { answer: c.answer, gained: a ? a.gained : 0, ref: c.ref, rank: api.leaderboard().findIndex(x => x.id === pid) + 1 });
          return v;
        },
      };
    },
  };
}
