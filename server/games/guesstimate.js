// Guesstimate: guess a number, closest wins.
const { sample, sub } = require('./util');
const PRIZES = [1000, 600, 300];

module.exports = function makeGuesstimate(cfg) {
  return function (api) {
    const rounds = cfg.rounds || 7;
    const qs = sample(cfg.content, rounds);
    let phase = 'intro', round = 0, endsAt = 0, duration = 0;
    let guesses = new Map(), ranked = [];

    function setPhase(p, ms) { phase = p; duration = ms; endsAt = api.now() + ms; }
    const q = () => qs[round - 1];

    function nextRound() {
      api.clearTimers();
      round++;
      if (round > rounds) return api.end();
      guesses = new Map(); ranked = [];
      setPhase('guess', api.T(30000));
      api.timer(duration, reveal);
    }
    function reveal() {
      api.clearTimers();
      const a = q().a;
      const list = [...guesses].map(([pid, n]) => ({ pid, n, off: Math.abs(n - a) })).sort((x, y) => x.off - y.off);
      // Ties share a place.
      let place = 0;
      list.forEach((g, i) => { if (i > 0 && g.off !== list[i - 1].off) place = i; g.place = place; g.gained = (PRIZES[place] || 0) + (g.off === 0 ? 500 : 0); });
      for (const g of list) { const p = api.player(g.pid); if (p) p.score += g.gained; }
      ranked = list;
      setPhase('reveal', api.T(9000));
      api.timer(duration, nextRound);
    }
    const allIn = () => { const c = api.connectedPlayers(); return c.length && c.every(p => guesses.has(p.id)); };

    return {
      start() { setPhase('intro', api.T(4000)); api.timer(duration, nextRound); },
      skip() { if (phase === 'guess') reveal(); else nextRound(); },
      onPlayerLeave() { if (phase === 'guess' && allIn()) reveal(); },
      onAction(pid, msg) {
        if (msg.t !== 'guess' || phase !== 'guess' || guesses.has(pid)) return false;
        const n = Number(String(msg.n).replace(/[, ]/g, ''));
        if (!Number.isFinite(n) || Math.abs(n) > 1e12) return false;
        guesses.set(pid, n);
        if (allIn()) reveal();
      },
      hostView() {
        const v = { type: 'guesstimate', title: cfg.name, emoji: cfg.emoji, phase, round, rounds, endsAt, duration, blurb: cfg.blurb };
        if (phase === 'intro') return v;
        Object.assign(v, { q: q().q, unit: q().u || '', done: [...guesses.keys()], total: api.connectedPlayers().length });
        if (phase === 'reveal') Object.assign(v, {
          answer: q().a, note: q().note || null,
          ranked: ranked.map(g => { const p = api.player(g.pid); return p ? { ...sub(p), n: g.n, place: g.place, gained: g.gained } : null; }).filter(Boolean),
          board: api.leaderboard().slice(0, 8),
        });
        return v;
      },
      playerView(pid) {
        const v = { type: 'guesstimate', phase, round, rounds, endsAt, duration };
        if (phase === 'intro') return v;
        Object.assign(v, { q: q().q, unit: q().u || '', guess: guesses.has(pid) ? guesses.get(pid) : null });
        if (phase === 'reveal') { const g = ranked.find(x => x.pid === pid); Object.assign(v, { answer: q().a, gained: g ? g.gained : 0, place: g ? g.place + 1 : null }); }
        return v;
      },
    };
  };
};
