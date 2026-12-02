// In-memory room driver for tests: a fake clock, a host and bot players that act
// on their views exactly like test/bots.js does over the network.
import { reduce, createRoom, nextAlarm, views, type RoomEvent, type RoomState, type Effect } from '../src/index.ts';

function deepFreeze<T>(o: T): T {
  if (o && typeof o === 'object' && !Object.isFrozen(o)) { Object.freeze(o); for (const v of Object.values(o)) deepFreeze(v); }
  return o;
}

export interface Bot { name: string; age: 'kid' | 'teen' | 'adult'; pid: string; conn: string; view: any; acted: string }

export class Sim {
  now = 1_000_000;
  state: RoomState;
  bots: Bot[] = [];
  hostEvents: { evt: string; data: any }[] = [];
  seen = new Set<string>();
  steps = 0;
  sketchWord: string | null = null;
  rand: () => number;

  constructor(seed = 42, public opts: { roundTrip?: boolean } = {}) {
    this.state = createRoom({ code: 'TEST', hostToken: 'tok', seed, speed: 0.03, drafts: true, now: this.now });
    let x = seed;
    this.rand = () => { x = (x * 1103515245 + 12345) & 0x7fffffff; return x / 0x7fffffff; };
    this.send({ t: 'hostConnect', now: this.now });
  }

  send(ev: RoomEvent) {
    // Frozen input: any mutation of the previous state throws.
    const r = reduce(deepFreeze(this.state), ev);
    // Optionally simulate hibernation on every step: only what survives JSON comes back.
    this.state = this.opts.roundTrip ? { ...JSON.parse(JSON.stringify({ ...r.state, blobs: undefined })), blobs: JSON.parse(JSON.stringify(r.state.blobs)) } : r.state;
    this.steps++;
    for (const e of r.effects) this.effect(e);
    if (r.broadcast) this.render();
    return r;
  }

  effect(e: Effect) {
    if (e.t === 'toHost') { this.hostEvents.push({ evt: e.evt, data: e.data }); this.seen.add(e.evt); }
  }

  render() {
    const v = views(this.state, this.now);
    this.seen.add(`${v.host.view.type}:${v.host.view.phase || ''}`);
    for (const pv of v.players) { const b = this.bots.find(x => x.pid === pv.pid); if (b) b.view = pv.msg; }
  }

  join(name: string, age: Bot['age']) {
    const conn = 'c-' + name;
    const r = this.send({ t: 'join', now: this.now, conn, data: { name, age, emoji: '🙂' } });
    const pid = (r.reply as any).pid as string;
    const b: Bot = { name, age, pid, conn, view: null, acted: '' };
    this.bots.push(b);
    this.render();
    return b;
  }

  hostView() { return views(this.state, this.now).host.view; }

  /** One bot decision per phase, as in test/bots.js. */
  act(bot: Bot) {
    if (!bot.view) return false;
    const v = bot.view.view;
    const key = [bot.view.gameKey, v.type, v.phase, v.round, v.qn, v.role].join('|');
    const vkey = v.type === 'verse' ? `|${v.step}|${v.answered}|${!!v.books}` // speed-round steps and the book pick
      : v.type === 'whosaid' ? `|${v.answered}|${!!v.whom}` : ''; // the "to whom" pick
    if (bot.acted === key + vkey) return false;
    const rnd = <T>(a: T[]) => a[Math.floor(this.rand() * a.length)];
    const act = (msg: any) => { bot.acted = key + vkey; this.send({ t: 'act', now: this.now, pid: bot.pid, msg }); return true; };
    const fast = (msg: any) => { this.send({ t: 'fast', now: this.now, pid: bot.pid, msg }); };
    switch (v.type) {
      case 'quiz': if (v.phase === 'question' && v.chosen == null) return act({ t: 'answer', choice: Math.floor(this.rand() * v.options.length) }); break;
      case 'trivia':
        if (v.phase === 'vote' && !v.myVote) return act({ t: 'vote', cat: rnd<any>(v.choices).id });
        if (v.phase === 'confidence' && v.stake == null) return act({ t: 'confidence', n: Math.floor(this.rand() * v.max) });
        if (v.phase === 'question' && v.chosen == null && !v.sitOut && !v.waiting) {
          // Sometimes use a power-up first (same phase, so this bot acts again for the answer).
          if (!v.armed && v.powers.length && this.rand() < 0.3) {
            const k = rnd<string>(v.powers);
            if (!(k === 'swap' && !v.canSwap) && !(k === 'fifty' && v.options.length <= 2)) { this.send({ t: 'act', now: this.now, pid: bot.pid, msg: { t: 'power', kind: k } }); return true; }
          }
          const ok = v.options.map((_: unknown, i: number) => i).filter((i: number) => !v.hidden.includes(i));
          return act({ t: 'answer', choice: rnd<number>(ok) });
        }
        break;
      case 'decoy':
        if (v.phase === 'write' && !v.submitted && !v.sitOut) return act({ t: 'write', text: 'zzdecoy ' + bot.name + v.round });
        if (v.phase === 'vote' && !v.voted && v.options.length) return act({ t: 'vote', id: rnd<any>(v.options).id });
        break;
      case 'doodle':
        if (v.phase === 'write' && v.writer) { bot.acted = key; return act({ t: 'prompt', text: 'A happy tree' }); }
        if (v.phase === 'draw' && !v.submitted) return act({ t: 'submit', strokes: [{ id: bot.name, c: '#111', w: 4, p: [[0.1, 0.2], [0.6, 0.7]] }] });
        if (v.phase === 'vote' && v.left.length) { const c = v.choices.filter((x: any) => !x.mine); if (c.length) return act({ t: 'vote', cat: v.left[0], pid: rnd<any>(c).pid }); }
        break;
      case 'sketch':
        if (v.phase === 'pick' && v.offers) { bot.acted = key; return act({ t: 'pick', i: 1 }); }
        if (v.phase === 'draw' && v.role === 'drawer') { this.sketchWord = v.word; bot.acted = key; fast({ t: 'stroke', s: { id: 'a', c: '#000', w: 4, p: [[0.1, 0.1], [0.5, 0.5]] } }); return true; }
        if (v.phase === 'draw' && v.role === 'guesser' && !v.correct && this.sketchWord) {
          bot.acted = key;
          this.send({ t: 'act', now: this.now, pid: bot.pid, msg: { t: 'guess', text: 'wronggg' } });
          this.send({ t: 'act', now: this.now, pid: bot.pid, msg: { t: 'guess', text: this.sketchWord } });
          return true;
        }
        break;
      case 'timeline': if (v.phase === 'order' && !v.submitted) return act({ t: 'order', ids: [...v.items.map((x: any) => x.id)].sort(() => this.rand() - 0.5), lock: this.rand() < 0.3 }); break;
      case 'mostlikely':
        if ((v.phase === 'vote' || v.phase === 'runoff') && !v.voted) return act({ t: 'vote', pid: rnd<any>(v.choices).id, predict: v.phase === 'vote' ? Math.floor(this.rand() * (v.maxPredict + 1)) : undefined });
        if (v.phase === 'wrote' && !v.author && !v.voted && v.choices.length) return act({ t: 'wrote', pid: rnd<any>(v.choices).id });
        break;
      case 'verse':
        if (v.phase === 'stake' && v.stake == null) return act({ t: 'stake', n: Math.floor(this.rand() * (v.max + 1)) });
        if (v.phase === 'question' && !v.waiting) {
          if (v.books) return act({ t: 'book', choice: Math.floor(this.rand() * v.books.length) });
          if (!v.answered) return act(v.tiles ? { t: 'tiles', order: v.tiles.map((_: unknown, i: number) => i) } : { t: 'answer', choice: Math.floor(this.rand() * v.options.length) });
        }
        break;
      case 'whosaid':
        if (v.phase === 'stake' && v.stake == null) return act({ t: 'stake', n: Math.floor(this.rand() * (v.max + 1)) });
        if (v.phase === 'question' && !v.waiting) {
          if (v.whom) return act({ t: 'whom', choice: Math.floor(this.rand() * v.whom.length) });
          if (!v.answered) return act({ t: 'answer', choice: Math.floor(this.rand() * v.options.length) });
        }
        break;
      case 'guesstimate':
        if (v.phase === 'stake' && v.stake == null) return act({ t: 'stake', n: Math.floor(this.rand() * (v.max + 1)) });
        if (v.phase === 'guess' && v.guess == null) { const n = Math.floor(this.rand() * 3000); return act({ t: 'guess', n: String(n), hi: v.kind === 'range' ? String(n + Math.floor(this.rand() * 500)) : undefined }); }
        break;
      case 'kart':
        if (v.phase === 'garage') { if (!v.ready) return act({ t: 'body', body: 1 + Math.floor(this.rand() * 4), ready: true }); return false; }
        bot.acted = key; fast({ t: 'in', s: { steer: 1, gas: true, brake: false, use: 0 } }); return true;
    }
    return false;
  }

  /** Let bots act, then jump the clock to the next alarm. Repeat until the game ends. */
  playUntilFinal(maxSteps = 5000) {
    for (let i = 0; i < maxSteps; i++) {
      if (this.state.state === 'final') return true;
      let acted = false;
      for (const b of this.bots) acted = this.act(b) || acted;
      if (acted) continue;
      this.now = Math.max(this.now, nextAlarm(this.state));
      this.send({ t: 'tick', now: this.now });
    }
    return this.state.state === 'final';
  }

  start(game: string) {
    return this.send({ t: 'control', now: this.now, by: { role: 'host' }, msg: { t: 'start', game } });
  }
}
