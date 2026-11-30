// FamJam party server: rooms, players, and the shared game engine.
// Every game runs on the server (authoritative) except PartyKart, whose physics
// run on the host screen; the server just relays controller input to it.
const path = require('path');
const http = require('http');
const express = require('express');
const { Server } = require('socket.io');
const QRCode = require('qrcode');
const { GAMES, createGame } = require('./games/registry');

const PORT = process.env.PORT || 3000;
const SPEED = Number(process.env.SPEED || 1); // <1 = faster timers (used by tests)
const MAX_PLAYERS = 16;
const COLORS = ['#ff4d6d', '#4d96ff', '#ffc93c', '#2ec4b6', '#9b5de5', '#ff8c42', '#06d6a0', '#f15bb5',
  '#00bbf9', '#e63946', '#8ac926', '#ffca3a', '#6a4c93', '#1982c4', '#ff595e', '#c77dff'];

const app = express();
const PUB = path.join(__dirname, '..', 'public');
app.use(express.static(PUB));
app.get('/host', (req, res) => res.sendFile(path.join(PUB, 'host.html')));
app.get('/play', (req, res) => res.sendFile(path.join(PUB, 'play.html')));
app.get('/qr', async (req, res) => {
  const url = String(req.query.u || '').slice(0, 300);
  try {
    const svg = await QRCode.toString(url, { type: 'svg', margin: 1, color: { dark: '#1b1035', light: '#ffffff' } });
    res.type('image/svg+xml').send(svg);
  } catch (e) { res.status(400).end(); }
});
app.get('/api/games', (req, res) => res.json(GAMES.map(g => ({ key: g.key, name: g.name, emoji: g.emoji, blurb: g.blurb, category: g.category, minPlayers: g.minPlayers }))));
app.get('/healthz', (req, res) => res.send('ok'));

const server = http.createServer(app);
const io = new Server(server, { maxHttpBufferSize: 2e6, cors: { origin: '*' } });

const rooms = new Map();

function makeCode() {
  const letters = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  let code;
  do { code = Array.from({ length: 4 }, () => letters[Math.floor(Math.random() * letters.length)]).join(''); }
  while (rooms.has(code));
  return code;
}

function cleanName(s) { return String(s || '').replace(/\s+/g, ' ').trim().slice(0, 14); }

function createRoom() {
  const room = {
    code: makeCode(), hostSocket: null, hostToken: Math.random().toString(36).slice(2),
    players: new Map(), state: 'lobby', game: null, gameKey: null, final: null,
    timers: new Set(), leaderId: null, lastActive: Date.now(), totals: {},
  };
  rooms.set(room.code, room);
  return room;
}

function playersList(room) {
  return [...room.players.values()].map(p => ({ id: p.id, name: p.name, emoji: p.emoji, color: p.color, age: p.age, score: p.score, connected: p.connected }));
}

function leaderboard(room) {
  return playersList(room).sort((a, b) => b.score - a.score);
}

function ensureLeader(room) {
  const cur = room.players.get(room.leaderId);
  if (cur && cur.connected) return;
  const next = [...room.players.values()].find(p => p.connected);
  room.leaderId = next ? next.id : null;
}

function clearTimers(room) { for (const t of room.timers) clearTimeout(t); room.timers.clear(); }

// The API handed to every game instance.
function gameApi(room) {
  return {
    speed: SPEED,
    T: ms => Math.max(50, Math.round(ms * SPEED)),
    now: () => Date.now(),
    players: () => [...room.players.values()],
    connectedPlayers: () => [...room.players.values()].filter(p => p.connected),
    player: id => room.players.get(id),
    leaderboard: () => leaderboard(room),
    update: () => broadcast(room),
    timer(ms, fn) {
      const t = setTimeout(() => { room.timers.delete(t); try { fn(); } catch (e) { console.error(e); } broadcast(room); }, ms);
      room.timers.add(t);
      return t;
    },
    clearTimers: () => clearTimers(room),
    toHost(evt, data) { if (room.hostSocket) io.to(room.hostSocket).emit(evt, data); },
    toPlayer(pid, evt, data) { const p = room.players.get(pid); if (p && p.socketId) io.to(p.socketId).emit(evt, data); },
    end() { endGame(room); },
  };
}

function startGame(room, key) {
  const def = GAMES.find(g => g.key === key);
  if (!def) return 'Unknown game';
  const connected = [...room.players.values()].filter(p => p.connected).length;
  if (connected < def.minPlayers) return `${def.name} needs at least ${def.minPlayers} players`;
  clearTimers(room);
  if (room.game && room.game.destroy) room.game.destroy();
  // Drop players who left before the new game starts.
  for (const [id, p] of room.players) if (!p.connected) room.players.delete(id);
  for (const p of room.players.values()) p.score = 0;
  room.gameKey = key;
  room.state = 'game';
  room.final = null;
  room.game = createGame(key, gameApi(room));
  room.game.start();
  broadcast(room);
  return null;
}

function endGame(room) {
  clearTimers(room);
  if (room.game && room.game.destroy) room.game.destroy();
  const def = GAMES.find(g => g.key === room.gameKey);
  const board = leaderboard(room);
  board.forEach((p, i) => { room.totals[p.id] = (room.totals[p.id] || 0) + Math.max(0, 5 - i); });
  room.final = { game: def ? def.name : '', emoji: def ? def.emoji : '', board };
  room.game = null;
  room.state = 'final';
  broadcast(room);
}

function toLobby(room) {
  clearTimers(room);
  if (room.game && room.game.destroy) room.game.destroy();
  room.game = null; room.state = 'lobby'; room.final = null; room.gameKey = null;
  broadcast(room);
}

function baseInfo(room) {
  return { code: room.code, state: room.state, gameKey: room.gameKey, players: playersList(room), leaderId: room.leaderId, serverNow: Date.now() };
}

function broadcast(room) {
  if (rooms.get(room.code) !== room) return;
  const base = baseInfo(room);
  let hostView;
  if (room.state === 'game' && room.game) hostView = room.game.hostView();
  else if (room.state === 'final') hostView = { type: 'final', ...room.final };
  else hostView = { type: 'lobby', totals: room.totals };
  if (room.hostSocket) io.to(room.hostSocket).emit('view', { ...base, view: hostView });
  for (const p of room.players.values()) {
    if (!p.socketId) continue;
    let pv;
    if (room.state === 'game' && room.game) pv = room.game.playerView(p.id) || { type: 'wait', msg: 'Look at the big screen!' };
    else if (room.state === 'final') {
      const rank = room.final.board.findIndex(b => b.id === p.id) + 1;
      pv = { type: 'final', rank, score: p.score, total: room.final.board.length, game: room.final.game };
    } else pv = { type: 'lobby' };
    io.to(p.socketId).emit('view', { ...base, me: { id: p.id, name: p.name, emoji: p.emoji, color: p.color, age: p.age, score: p.score, isLeader: room.leaderId === p.id }, view: pv });
  }
}

io.on('connection', socket => {
  let room = null; let role = null; let pid = null;

  socket.on('host:create', (data, cb) => {
    const prev = data && data.code && rooms.get(String(data.code).toUpperCase());
    if (prev && data.token === prev.hostToken) room = prev; // host reclaiming after refresh
    else room = createRoom();
    role = 'host';
    room.hostSocket = socket.id;
    room.lastActive = Date.now();
    cb && cb({ code: room.code, token: room.hostToken });
    broadcast(room);
    if (room.game && room.game.onHostReconnect) room.game.onHostReconnect();
  });

  socket.on('player:join', (data, cb) => {
    data = data || {};
    const r = rooms.get(String(data.code || '').toUpperCase().trim());
    if (!r) return cb && cb({ error: 'Room not found. Check the code on the TV.' });
    const name = cleanName(data.name);
    if (!name) return cb && cb({ error: 'Please enter a name.' });
    let p = data.pid && r.players.get(data.pid);
    if (!p) {
      if (r.players.size >= MAX_PLAYERS) return cb && cb({ error: 'Room is full (16 players).' });
      if ([...r.players.values()].some(x => x.name.toLowerCase() === name.toLowerCase() && x.connected)) return cb && cb({ error: 'Someone already has that name.' });
      const used = new Set([...r.players.values()].map(x => x.color));
      p = { id: Math.random().toString(36).slice(2, 10), score: 0, color: COLORS.find(c => !used.has(c)) || COLORS[r.players.size % COLORS.length] };
      r.players.set(p.id, p);
    }
    p.name = name;
    p.emoji = String(data.emoji || '😀').slice(0, 4);
    p.age = ['kid', 'teen', 'adult'].includes(data.age) ? data.age : 'adult';
    p.connected = true;
    p.socketId = socket.id;
    room = r; role = 'player'; pid = p.id;
    r.lastActive = Date.now();
    ensureLeader(r);
    cb && cb({ ok: true, pid: p.id, code: r.code });
    if (r.game && r.game.onPlayerJoin) r.game.onPlayerJoin(p.id);
    broadcast(r);
  });

  function isController() { return room && (role === 'host' || (role === 'player' && room.leaderId === pid)); }

  socket.on('control', (msg, cb) => {
    if (!isController() || !msg) return;
    room.lastActive = Date.now();
    let err = null;
    if (msg.t === 'start') err = startGame(room, msg.game);
    else if (msg.t === 'lobby') toLobby(room);
    else if (msg.t === 'end' && room.game) endGame(room);
    else if (msg.t === 'next' && room.game && room.game.skip) { room.game.skip(); broadcast(room); }
    else if (msg.t === 'kick' && role === 'host') { const p = room.players.get(msg.pid); if (p) { if (p.socketId) io.to(p.socketId).emit('kicked'); room.players.delete(msg.pid); ensureLeader(room); broadcast(room); } }
    cb && cb({ error: err });
  });

  // Game-specific messages from a player.
  socket.on('act', msg => {
    if (role !== 'player' || !room || !room.game || !msg) return;
    room.lastActive = Date.now();
    if (room.game.onAction(pid, msg) !== false) broadcast(room);
  });

  // High-frequency messages (kart input, sketch strokes): no full broadcast.
  socket.on('fast', msg => {
    if (role !== 'player' || !room || !room.game || !room.game.onFast || !msg) return;
    room.game.onFast(pid, msg);
  });

  // Game-specific messages from the host screen (e.g. kart results).
  socket.on('hostact', msg => {
    if (role !== 'host' || !room || !room.game || !room.game.onHostAction || !msg) return;
    if (room.game.onHostAction(msg) !== false) broadcast(room);
  });

  socket.on('disconnect', () => {
    if (!room) return;
    if (role === 'host' && room.hostSocket === socket.id) room.hostSocket = null;
    if (role === 'player') {
      const p = room.players.get(pid);
      if (p && p.socketId === socket.id) {
        p.connected = false; p.socketId = null;
        if (room.state === 'lobby') room.players.delete(pid);
        ensureLeader(room);
        if (room.game && room.game.onPlayerLeave) room.game.onPlayerLeave(pid);
        broadcast(room);
      }
    }
  });
});

// Remove rooms idle for 2 hours or with no host for 30 minutes.
setInterval(() => {
  const now = Date.now();
  for (const [code, r] of rooms) {
    const idle = now - r.lastActive;
    if (idle > 2 * 3600e3 || (!r.hostSocket && idle > 30 * 60e3)) { clearTimers(r); rooms.delete(code); }
  }
}, 60e3).unref();

server.listen(PORT, () => console.log(`FamJam running on http://localhost:${PORT}`));
module.exports = { server };
