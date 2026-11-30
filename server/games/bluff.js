// Bluffing game: everyone writes a fake answer, then votes for the real one.
const { shuffle, sample, norm, sub } = require('./util');

module.exports = function makeBluff(cfg) {
  return function (api) {
    const rounds = cfg.rounds || 5;
    const prompts = sample(cfg.content, rounds);
    let phase = 'intro', round = 0, endsAt = 0, duration = 0;
    let writes = new Map(), rejected = new Set(), votes = new Map(), options = [], results = null;

    const cur = () => prompts[round - 1];
    function setPhase(p, ms) { phase = p; duration = ms; endsAt = api.now() + ms; }
    const isTruth = text => [cur().a, ...(cur().alt || [])].some(t => norm(t) === norm(text));

    function nextRound() {
      api.clearTimers();
      round++;
      if (round > rounds) return api.end();
      writes = new Map(); rejected = new Set(); votes = new Map(); options = []; results = null;
      setPhase('write', api.T(cfg.writeTime || 60000));
      api.timer(duration, startVote);
    }

    function startVote() {
      api.clearTimers();
      const groups = new Map();
      for (const [pid, text] of writes) {
        const k = norm(text);
        if (!groups.has(k)) groups.set(k, { id: 'o' + groups.size, text, authors: [], truth: false });
        groups.get(k).authors.push(pid);
      }
      options = shuffle([...groups.values(), { id: 'truth', text: cur().a, authors: [], truth: true }]);
      setPhase('vote', api.T(30000));
      api.timer(duration, reveal);
    }

    function reveal() {
      api.clearTimers();
      const gained = {};
      const add = (pid, n) => { gained[pid] = (gained[pid] || 0) + n; };
      for (const [pid, oid] of votes) {
        const o = options.find(x => x.id === oid);
        if (!o) continue;
        if (o.truth) add(pid, 1000);
        else o.authors.forEach(a => add(a, 500));
      }
      for (const [pid, n] of Object.entries(gained)) { const p = api.player(pid); if (p) p.score += n; }
      results = gained;
      setPhase('reveal', api.T(12000));
      api.timer(duration, nextRound);
    }

    const everyone = m => { const c = api.connectedPlayers(); return c.length > 0 && c.every(p => m.has(p.id)); };
    const canVote = pid => options.some(o => !o.authors.includes(pid));
    const allVoted = () => { const c = api.connectedPlayers().filter(p => canVote(p.id)); return c.every(p => votes.has(p.id)); };

    return {
      start() { setPhase('intro', api.T(4000)); api.timer(duration, nextRound); },
      skip() { if (phase === 'write') startVote(); else if (phase === 'vote') reveal(); else nextRound(); },
      onPlayerLeave() { if (phase === 'write' && everyone(writes)) startVote(); else if (phase === 'vote' && allVoted()) reveal(); },
      onAction(pid, msg) {
        if (phase === 'write' && msg.t === 'write') {
          const text = String(msg.text || '').replace(/\s+/g, ' ').trim().slice(0, 40);
          if (!text) return false;
          if (isTruth(text)) { rejected.add(pid); return; }
          rejected.delete(pid);
          writes.set(pid, text);
          if (everyone(writes)) startVote();
        } else if (phase === 'vote' && msg.t === 'vote') {
          const o = options.find(x => x.id === msg.id);
          if (!o || o.authors.includes(pid) || votes.has(pid)) return false;
          votes.set(pid, o.id);
          if (allVoted()) reveal();
        } else return false;
      },
      hostView() {
        const v = { type: 'bluff', title: cfg.name, emoji: cfg.emoji, phase, round, rounds, endsAt, duration, blurb: cfg.blurb };
        if (phase === 'intro') return v;
        v.prompt = cur().q;
        v.done = phase === 'write' ? [...writes.keys()] : [...votes.keys()];
        v.total = api.connectedPlayers().length;
        if (phase === 'vote') v.options = options.map(o => ({ id: o.id, text: o.text }));
        if (phase === 'reveal') {
          v.options = options.map(o => ({
            id: o.id, text: o.text, truth: o.truth,
            authors: o.authors.map(a => api.player(a)).filter(Boolean).map(sub),
            voters: [...votes].filter(([, oid]) => oid === o.id).map(([pid]) => api.player(pid)).filter(Boolean).map(sub),
          }));
          v.board = api.leaderboard().slice(0, 8);
        }
        return v;
      },
      playerView(pid) {
        const v = { type: 'bluff', phase, round, rounds, endsAt, duration };
        if (phase === 'intro') return v;
        v.prompt = cur().q;
        if (phase === 'write') Object.assign(v, { submitted: writes.get(pid) || null, rejected: rejected.has(pid) });
        if (phase === 'vote') Object.assign(v, { options: options.filter(o => !o.authors.includes(pid)).map(o => ({ id: o.id, text: o.text })), voted: votes.get(pid) || null });
        if (phase === 'reveal') Object.assign(v, { truth: cur().a, gained: (results && results[pid]) || 0 });
        return v;
      },
    };
  };
};
