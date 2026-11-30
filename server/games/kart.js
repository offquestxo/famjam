// PartyKart: the race simulation runs on the host screen (public/js/kart.js).
// The server relays each phone's gamepad input to the host and scores the finish order.
const { sub } = require('./util');
const PLACE_POINTS = [1000, 800, 650, 500, 400, 320, 260, 200];

module.exports = function makeKart(cfg) {
  return function (api) {
    const racers = api.connectedPlayers().map(sub);
    const raceId = Math.random().toString(36).slice(2, 8);
    const track = Math.floor(Math.random() * 3);
    let results = null;

    return {
      start() { api.timer(api.T(8 * 60000), () => api.end()); }, // safety net
      skip() { api.end(); },
      onFast(pid, msg) {
        if (msg.t === 'in' && racers.some(r => r.id === pid)) api.toHost('kartIn', { pid, s: msg.s });
      },
      onHostAction(msg) {
        if (msg.t !== 'kartDone' || results || !Array.isArray(msg.order)) return false;
        results = msg.order.filter(id => racers.some(r => r.id === id));
        results.forEach((id, i) => { const p = api.player(id); if (p) p.score += PLACE_POINTS[i] || 150; });
        api.end();
        return false;
      },
      hostView() { return { type: 'kart', title: cfg.name, emoji: cfg.emoji, raceId, racers, laps: cfg.laps || 3, track }; },
      playerView(pid) {
        const r = racers.find(x => x.id === pid);
        if (!r) return { type: 'wait', msg: 'Race in progress — you\'ll be in the next one!' };
        return { type: 'kart', color: r.color, emoji: r.emoji, raceId };
      },
    };
  };
};
