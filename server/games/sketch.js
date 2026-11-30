// Sketch & Guess: one player draws on their phone (streamed live to the TV),
// everyone else types guesses. Faster correct guesses score more.
const { shuffle, sample, norm, sub } = require('./util');

module.exports = function makeSketch(cfg) {
  return function (api) {
    const drawers = shuffle(api.connectedPlayers().map(p => p.id)).slice(0, cfg.maxRounds || 8);
    const rounds = drawers.length;
    const words = sample(cfg.content, rounds);
    let phase = 'intro', round = 0, endsAt = 0, duration = 0;
    let strokes = [], correct = new Map(), feed = [], hintLevel = 0, guessesBy = new Map();

    function setPhase(p, ms) { phase = p; duration = ms; endsAt = api.now() + ms; }
    const word = () => words[round - 1];
    const drawer = () => drawers[round - 1];
    const answers = () => [word().w, ...(word().alt || [])].map(norm);

    function hint() {
      const w = word().w;
      return w.split('').map((ch, i) => (ch === ' ' ? ' ' : (hintLevel > 0 && i === 0) || (hintLevel > 1 && i === w.length - 1) ? ch.toUpperCase() : '_')).join('');
    }

    function nextRound() {
      api.clearTimers();
      round++;
      // Skip drawers who have left.
      while (round <= rounds && !(api.player(drawer()) || {}).connected) round++;
      if (round > rounds) return api.end();
      strokes = []; correct = new Map(); feed = []; hintLevel = 0; guessesBy = new Map();
      api.toHost('sketchSync', { round, strokes });
      setPhase('draw', api.T(80000));
      api.timer(duration * 0.5, () => { hintLevel = 1; });
      api.timer(duration * 0.75, () => { hintLevel = 2; });
      api.timer(duration, reveal);
    }
    function reveal() {
      api.clearTimers();
      setPhase('reveal', api.T(6000));
      api.timer(duration, nextRound);
    }
    const guessers = () => api.connectedPlayers().filter(p => p.id !== drawer());

    return {
      start() { setPhase('intro', api.T(4000)); api.timer(duration, nextRound); },
      skip() { if (phase === 'draw') reveal(); else nextRound(); },
      onHostReconnect() { api.toHost('sketchSync', { round, strokes }); },
      onPlayerLeave(pid) {
        if (phase === 'draw' && pid === drawer()) reveal();
        else if (phase === 'draw' && guessers().length && guessers().every(p => correct.has(p.id))) reveal();
      },
      onFast(pid, msg) {
        if (phase !== 'draw' || pid !== drawer()) return;
        if (msg.t === 'stroke' && msg.s && Array.isArray(msg.s.p) && msg.s.p.length <= 200) {
          const s = { id: String(msg.s.id).slice(0, 20), c: String(msg.s.c || '#000').slice(0, 9), w: Math.min(40, Math.max(1, Number(msg.s.w) || 4)), p: msg.s.p.map(pt => [+pt[0] || 0, +pt[1] || 0]) };
          if (strokes.length < 4000) strokes.push(s);
          api.toHost('sketch', { t: 'stroke', s });
        } else if (msg.t === 'clear') { strokes = []; api.toHost('sketch', { t: 'clear' }); }
      },
      onAction(pid, msg) {
        if (msg.t !== 'guess' || phase !== 'draw' || pid === drawer() || correct.has(pid)) return false;
        const text = String(msg.text || '').replace(/\s+/g, ' ').trim().slice(0, 30);
        if (!text) return false;
        const p = api.player(pid);
        const mine = guessesBy.get(pid) || [];
        mine.push(text); guessesBy.set(pid, mine.slice(-5));
        if (answers().includes(norm(text))) {
          const left = Math.max(0, endsAt - api.now()) / duration;
          const pts = 300 + Math.round(700 * left);
          correct.set(pid, pts);
          p.score += pts;
          const d = api.player(drawer()); if (d) d.score += 200;
          feed.push({ ...sub(p), correct: true });
          if (guessers().every(g => correct.has(g.id))) reveal();
        } else feed.push({ ...sub(p), text });
        feed = feed.slice(-14);
      },
      hostView() {
        const v = { type: 'sketch', title: cfg.name, emoji: cfg.emoji, phase, round, rounds, endsAt, duration, blurb: cfg.blurb };
        if (phase === 'intro') return v;
        const d = api.player(drawer());
        Object.assign(v, { drawer: d ? sub(d) : null, hint: hint(), letters: word().w.length, category: word().c || null, feed, correctCount: correct.size, guessers: guessers().length });
        if (phase === 'reveal') Object.assign(v, { word: word().w, board: api.leaderboard().slice(0, 8) });
        return v;
      },
      playerView(pid) {
        const v = { type: 'sketch', phase, round, rounds, endsAt, duration };
        if (phase === 'intro') return v;
        const d = api.player(drawer());
        v.drawerName = d ? d.name : '';
        if (pid === drawer()) Object.assign(v, { role: 'drawer', word: word().w, category: word().c || null, correctCount: correct.size });
        else Object.assign(v, { role: 'guesser', hint: hint(), correct: correct.has(pid), gained: correct.get(pid) || 0, mine: guessesBy.get(pid) || [] });
        if (phase === 'reveal') v.word = word().w;
        return v;
      },
    };
  };
};
