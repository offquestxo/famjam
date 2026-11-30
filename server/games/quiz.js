// Kahoot-style multiple choice. "tiered" quizzes give each player a question
// matched to their age group (Kids / Teens / Adults) in the same round.
const { shuffle, sample, TIER_OF_AGE, TIER_LABEL, sub } = require('./util');

module.exports = function makeQuiz(cfg) {
  return function (api) {
    const rounds = cfg.rounds || 8;
    const time = cfg.time || 20000;
    const tiers = cfg.tiered ? ['easy', 'medium', 'hard'] : ['all'];
    const pools = {};
    for (const t of tiers) pools[t] = sample(cfg.tiered ? cfg.content[t] : cfg.content, rounds);

    let phase = 'intro', round = 0, endsAt = 0, duration = 0;
    let cards = {}; // tier -> {q, options, answer, ref}
    let answers = new Map(); // pid -> {choice, gained}
    let activeTiers = [];

    const tierOf = p => cfg.tiered ? TIER_OF_AGE[p.age] : 'all';

    function setPhase(p, ms) { phase = p; duration = ms; endsAt = api.now() + ms; }

    function nextQuestion() {
      api.clearTimers();
      round++;
      if (round > rounds) return api.end();
      answers = new Map();
      cards = {};
      for (const t of tiers) {
        const item = pools[t][round - 1];
        const options = shuffle([item.a, ...item.w.slice(0, 3)]);
        cards[t] = { q: item.q, options, answer: options.indexOf(item.a), ref: item.ref || null };
      }
      activeTiers = tiers.filter(t => api.connectedPlayers().some(p => tierOf(p) === t));
      if (!activeTiers.length) activeTiers = [tiers[tiers.length - 1]];
      setPhase('question', api.T(time));
      api.timer(duration, reveal);
    }

    function reveal() {
      api.clearTimers();
      for (const [pid, a] of answers) { const p = api.player(pid); if (p) p.score += a.gained; }
      setPhase('reveal', api.T(7000));
      api.timer(duration, nextQuestion);
    }

    function allAnswered() {
      const c = api.connectedPlayers();
      return c.length > 0 && c.every(p => answers.has(p.id));
    }

    return {
      start() { setPhase('intro', api.T(3500)); api.timer(duration, nextQuestion); },
      skip() { if (phase === 'question') reveal(); else nextQuestion(); },
      onPlayerLeave() { if (phase === 'question' && allAnswered()) reveal(); },
      onAction(pid, msg) {
        if (msg.t !== 'answer' || phase !== 'question' || answers.has(pid)) return false;
        const p = api.player(pid);
        const card = cards[tierOf(p)];
        const choice = Number(msg.choice);
        if (!card || !(choice >= 0 && choice < card.options.length)) return false;
        const left = Math.max(0, endsAt - api.now()) / duration;
        const gained = choice === card.answer ? 500 + Math.round(500 * left) : 0;
        answers.set(pid, { choice, gained });
        if (allAnswered()) reveal();
      },
      hostView() {
        const v = { type: 'quiz', title: cfg.name, emoji: cfg.emoji, phase, round, rounds, endsAt, duration };
        if (phase === 'intro') return { ...v, blurb: cfg.blurb, tiered: !!cfg.tiered };
        const shown = phase === 'question' ? activeTiers : activeTiers;
        v.cards = shown.map(t => {
          const c = cards[t];
          const card = { tier: t, label: cfg.tiered ? TIER_LABEL[t] : null, q: c.q, options: c.options, ref: phase === 'reveal' ? c.ref : null };
          if (phase === 'reveal') {
            card.answer = c.answer;
            card.counts = c.options.map((_, i) => [...answers].filter(([pid, a]) => a.choice === i && tierOf(api.player(pid) || {}) === t).length);
          }
          return card;
        });
        v.answered = answers.size;
        v.total = api.connectedPlayers().length;
        if (phase === 'reveal') {
          v.results = api.players().map(p => ({ ...sub(p), gained: (answers.get(p.id) || {}).gained || 0, answered: answers.has(p.id) }));
          v.board = api.leaderboard().slice(0, 8);
        }
        return v;
      },
      playerView(pid) {
        const p = api.player(pid);
        const v = { type: 'quiz', phase, round, rounds, endsAt, duration, title: cfg.name };
        if (phase === 'intro') return v;
        const c = cards[tierOf(p)];
        const a = answers.get(pid);
        Object.assign(v, { q: c.q, options: c.options, label: cfg.tiered ? TIER_LABEL[tierOf(p)] : null, chosen: a ? a.choice : null });
        if (phase === 'reveal') Object.assign(v, { answer: c.answer, gained: a ? a.gained : 0, ref: c.ref, rank: api.leaderboard().findIndex(x => x.id === pid) + 1 });
        return v;
      },
    };
  };
};
