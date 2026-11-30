// Timeline: tap events in the order they happened.
const { shuffle, sample, sub } = require('./util');

module.exports = function makeTimeline(cfg) {
  return function (api) {
    const rounds = cfg.rounds || 5;
    const sets = sample(cfg.content, rounds);
    let phase = 'intro', round = 0, endsAt = 0, duration = 0;
    let items = [], orders = new Map(), gained = {};

    function setPhase(p, ms) { phase = p; duration = ms; endsAt = api.now() + ms; }
    const set = () => sets[round - 1];

    function nextRound() {
      api.clearTimers();
      round++;
      if (round > rounds) return api.end();
      items = set().items.map((text, i) => ({ id: 'e' + i, text }));
      // Shuffle until the display order differs from the answer.
      let sh; do { sh = shuffle(items); } while (sh.every((x, i) => x.id === 'e' + i));
      items = sh;
      orders = new Map(); gained = {};
      setPhase('order', api.T(cfg.time || 45000));
      api.timer(duration, reveal);
    }
    function reveal() {
      api.clearTimers();
      for (const [pid, ids] of orders) {
        const right = ids.filter((id, i) => id === 'e' + i).length;
        let pts = right * 250 + (right === ids.length ? 500 : 0);
        gained[pid] = pts;
        const p = api.player(pid); if (p) p.score += pts;
      }
      setPhase('reveal', api.T(9000));
      api.timer(duration, nextRound);
    }
    const allIn = () => { const c = api.connectedPlayers(); return c.length && c.every(p => orders.has(p.id)); };

    return {
      start() { setPhase('intro', api.T(4000)); api.timer(duration, nextRound); },
      skip() { if (phase === 'order') reveal(); else nextRound(); },
      onPlayerLeave() { if (phase === 'order' && allIn()) reveal(); },
      onAction(pid, msg) {
        if (msg.t !== 'order' || phase !== 'order' || orders.has(pid) || !Array.isArray(msg.ids)) return false;
        const ids = msg.ids.map(String);
        if (ids.length !== items.length || new Set(ids).size !== ids.length || !ids.every(id => items.some(x => x.id === id))) return false;
        orders.set(pid, ids);
        if (allIn()) reveal();
      },
      hostView() {
        const v = { type: 'timeline', title: cfg.name, emoji: cfg.emoji, phase, round, rounds, endsAt, duration, blurb: cfg.blurb };
        if (phase === 'intro') return v;
        Object.assign(v, { setTitle: set().title, items, done: [...orders.keys()], total: api.connectedPlayers().length });
        if (phase === 'reveal') Object.assign(v, {
          correct: set().items,
          results: api.players().filter(p => orders.has(p.id)).map(p => ({ ...sub(p), gained: gained[p.id] || 0, right: orders.get(p.id).filter((id, i) => id === 'e' + i).length })),
          board: api.leaderboard().slice(0, 8),
        });
        return v;
      },
      playerView(pid) {
        const v = { type: 'timeline', phase, round, rounds, endsAt, duration };
        if (phase === 'intro') return v;
        Object.assign(v, { setTitle: set().title, items, submitted: orders.has(pid) });
        if (phase === 'reveal') Object.assign(v, { correct: set().items, gained: gained[pid] || 0, mine: (orders.get(pid) || []).map(id => items.find(x => x.id === id).text) });
        return v;
      },
    };
  };
};
