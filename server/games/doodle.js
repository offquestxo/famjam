// Doodle Duel: everyone draws the same prompt, then votes for the best drawing.
const { sample, shuffle, sub } = require('./util');

module.exports = function makeDoodle(cfg) {
  return function (api) {
    const rounds = cfg.rounds || 3;
    const prompts = sample(cfg.content, rounds);
    let phase = 'intro', round = 0, endsAt = 0, duration = 0;
    let drawings = new Map(), order = [], votes = new Map(), gained = {};

    function setPhase(p, ms) { phase = p; duration = ms; endsAt = api.now() + ms; }
    const sendImages = () => api.toHost('doodles', { round, imgs: order.map(pid => ({ pid, img: drawings.get(pid) })) });

    function nextRound() {
      api.clearTimers();
      round++;
      if (round > rounds) return api.end();
      drawings = new Map(); order = []; votes = new Map(); gained = {};
      setPhase('draw', api.T(80000));
      api.timer(duration, startVote);
    }
    function startVote() {
      api.clearTimers();
      order = shuffle([...drawings.keys()]);
      if (order.length < 2) { setPhase('reveal', api.T(5000)); api.timer(duration, nextRound); sendImages(); return; }
      sendImages();
      setPhase('vote', api.T(25000));
      api.timer(duration, reveal);
    }
    function reveal() {
      api.clearTimers();
      for (const target of votes.values()) gained[target] = (gained[target] || 0) + 500;
      for (const [pid, n] of Object.entries(gained)) { const p = api.player(pid); if (p) p.score += n; }
      setPhase('reveal', api.T(9000));
      api.timer(duration, nextRound);
    }
    const allDrew = () => { const c = api.connectedPlayers(); return c.length && c.every(p => drawings.has(p.id)); };
    const allVoted = () => api.connectedPlayers().every(p => votes.has(p.id) || !order.some(o => o !== p.id));

    return {
      start() { setPhase('intro', api.T(4000)); api.timer(duration, nextRound); },
      skip() { if (phase === 'draw') startVote(); else if (phase === 'vote') reveal(); else nextRound(); },
      onHostReconnect() { if (order.length) sendImages(); },
      onPlayerLeave() { if (phase === 'draw' && allDrew()) startVote(); else if (phase === 'vote' && allVoted()) reveal(); },
      onAction(pid, msg) {
        if (phase === 'draw' && msg.t === 'submit') {
          const img = String(msg.img || '');
          if (!img.startsWith('data:image/') || img.length > 600000) return false;
          drawings.set(pid, img);
          if (allDrew()) startVote();
        } else if (phase === 'vote' && msg.t === 'vote') {
          if (msg.pid === pid || !order.includes(msg.pid) || votes.has(pid)) return false;
          votes.set(pid, msg.pid);
          if (allVoted()) reveal();
        } else return false;
      },
      hostView() {
        const v = { type: 'doodle', title: cfg.name, emoji: cfg.emoji, phase, round, rounds, endsAt, duration, blurb: cfg.blurb };
        if (phase === 'intro') return v;
        v.prompt = prompts[round - 1];
        v.total = api.connectedPlayers().length;
        v.done = phase === 'draw' ? [...drawings.keys()] : [...votes.keys()];
        if (phase !== 'draw') v.order = order.map((pid, i) => {
          const p = api.player(pid);
          const o = { pid, num: i + 1 };
          if (phase === 'reveal') Object.assign(o, { by: p ? sub(p) : null, votes: [...votes.values()].filter(t => t === pid).length });
          return o;
        });
        if (phase === 'reveal') v.board = api.leaderboard().slice(0, 8);
        return v;
      },
      playerView(pid) {
        const v = { type: 'doodle', phase, round, rounds, endsAt, duration };
        if (phase === 'intro') return v;
        v.prompt = prompts[round - 1];
        if (phase === 'draw') v.submitted = drawings.has(pid);
        if (phase === 'vote') Object.assign(v, { choices: order.map((id, i) => ({ pid: id, num: i + 1, mine: id === pid })), voted: votes.get(pid) || null });
        if (phase === 'reveal') v.gained = gained[pid] || 0;
        return v;
      },
    };
  };
};
