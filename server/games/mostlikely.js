// Most Likely To: vote for the player who fits the prompt. Match the majority to score.
const { sample, sub } = require('./util');

module.exports = function makeMostLikely(cfg) {
  return function (api) {
    const rounds = cfg.rounds || 8;
    const prompts = sample(cfg.content, rounds);
    let phase = 'intro', round = 0, endsAt = 0, duration = 0;
    let votes = new Map(), gained = {}, top = [];

    function setPhase(p, ms) { phase = p; duration = ms; endsAt = api.now() + ms; }

    function nextRound() {
      api.clearTimers();
      round++;
      if (round > rounds) return api.end();
      votes = new Map(); gained = {}; top = [];
      setPhase('vote', api.T(20000));
      api.timer(duration, reveal);
    }
    function tally() {
      const t = {};
      for (const target of votes.values()) t[target] = (t[target] || 0) + 1;
      return t;
    }
    function reveal() {
      api.clearTimers();
      const t = tally();
      const max = Math.max(0, ...Object.values(t));
      top = max ? Object.keys(t).filter(k => t[k] === max) : [];
      for (const [pid, target] of votes) if (top.includes(target)) {
        gained[pid] = 500;
        const p = api.player(pid); if (p) p.score += 500;
      }
      setPhase('reveal', api.T(8000));
      api.timer(duration, nextRound);
    }
    const allIn = () => { const c = api.connectedPlayers(); return c.length && c.every(p => votes.has(p.id)); };

    return {
      start() { setPhase('intro', api.T(4000)); api.timer(duration, nextRound); },
      skip() { if (phase === 'vote') reveal(); else nextRound(); },
      onPlayerLeave() { if (phase === 'vote' && allIn()) reveal(); },
      onAction(pid, msg) {
        if (msg.t !== 'vote' || phase !== 'vote' || votes.has(pid)) return false;
        const target = api.player(msg.pid);
        if (!target) return false;
        votes.set(pid, target.id);
        if (allIn()) reveal();
      },
      hostView() {
        const v = { type: 'mostlikely', title: cfg.name, emoji: cfg.emoji, phase, round, rounds, endsAt, duration, blurb: cfg.blurb };
        if (phase === 'intro') return v;
        Object.assign(v, { prompt: prompts[round - 1], done: [...votes.keys()], total: api.connectedPlayers().length });
        if (phase === 'reveal') {
          const t = tally();
          v.tally = api.players().map(p => ({ ...sub(p), votes: t[p.id] || 0, top: top.includes(p.id) })).sort((a, b) => b.votes - a.votes);
          v.board = api.leaderboard().slice(0, 8);
        }
        return v;
      },
      playerView(pid) {
        const v = { type: 'mostlikely', phase, round, rounds, endsAt, duration };
        if (phase === 'intro') return v;
        Object.assign(v, { prompt: prompts[round - 1], choices: api.connectedPlayers().map(sub), voted: votes.get(pid) || null });
        if (phase === 'reveal') Object.assign(v, { gained: gained[pid] || 0, top: top.map(id => (api.player(id) || {}).name).filter(Boolean) });
        return v;
      },
    };
  };
};
