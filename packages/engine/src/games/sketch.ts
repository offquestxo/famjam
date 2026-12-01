// Sketch & Guess and Bible Sketch: one player draws on their phone (streamed live to the TV and to
// the guessers' phones), everyone else types guesses.
//
// Owner rules (HANDOFF.md, Phase 6):
// - The drawer picks 1 of 3 words (easy/medium/hard, matched to their age); harder pays more:
//   easy ×1, medium ×1.5, hard ×2, for guesser and drawer. One free skip in the first 10 s.
// - Small typos count (none up to 3 letters, 1 for 4-7, 2 for 8+); one more is a private "So close!".
// - Speed points + a first-guess bonus (+100); the drawer earns per correct guesser.
// - A majority of guessers flagging the drawing, or the host hiding it, means no points for it.
// - Team mode: teams take turns drawing and only the drawer's team guesses.
// - Bible Sketch: parchment, Bible stickers, the book as the halfway hint, the verse on the reveal,
//   Kids pick from 4 options, an optional story-chain round and a story wall at the end.
//
// Strokes live in the 'strokes' room blob so a TV or phone that reconnects (or a room that wakes
// from hibernation) can redraw the picture so far.
import type { SketchWord, StoryChain, Served, Tier } from '@famjam/content';
import type { GameEngine, Player } from '../types.ts';
import { shuffle, norm, sub, editDistance, typoAllowance } from '../util.ts';
import type { GameMeta } from './meta.ts';
import { cleanStroke, type Stroke } from './draw.ts';
export type { Stroke } from './draw.ts';

export interface SketchCfg extends GameMeta {
  maxRounds?: number;
  content: Served<SketchWord>[];
  /** Bible Sketch: parchment, Bible stickers, book hint, verse, Kids options, story wall. */
  bible?: boolean;
  chains?: Served<StoryChain>[];
}

export const MULT: Record<Tier, number> = { easy: 1, medium: 1.5, hard: 2 };
export const FIRST_BONUS = 100;
const BASE = 300, SPEED = 700, DRAWER = 200;
const PICK_MS = 15000, DRAW_MS = 80000, SKIP_MS = 10000, REVEAL_MS = 7000, CHAIN_STEP_MS = 40000, WALL_MS = 15000;
const MAX_STROKES = 4000;
/** Total stored points per drawing, to keep the saved picture well under the storage value limit. */
const MAX_POINTS = 80000;

interface Word { w: string; alt?: string[]; c?: string; tier: Tier; book?: string; ref?: string; verse?: { KJV: string; WEB: string } }
interface Chain { title: string; alt?: string[]; scenes: string[]; book?: string; ref?: string; verse?: { KJV: string; WEB: string }; drawers: string[]; step: number }
interface S {
  phase: 'intro' | 'pick' | 'draw' | 'reveal' | 'wall';
  round: number; rounds: number; endsAt: number; duration: number;
  drawers: string[];
  /** Word drawn this round (null while the drawer is choosing). */
  word: Word | null;
  offers: Word[];
  skipped: boolean; drawStart: number;
  correct: Record<string, number>; first: boolean;
  feed: any[]; hintLevel: number; guessesBy: Record<string, string[]>;
  close: Record<string, string>;
  /** Bible Sketch Kids: 4 options; a wrong pick ends that player's guessing for the round. */
  options: string[] | null; missed: string[];
  flags: string[]; hidden: boolean; drawerGain: number; guessedCount: number;
  points: number;
  /** Story chain (Bible Sketch, last round): the chain and which scene is being drawn. */
  chain: Chain | null; chainRound: number;
  /** Story wall: each round's word, artist and whether a drawing was kept. */
  wall: { word: string; by: string | null; key: string | null }[];
}

export function makeSketch(cfg: SketchCfg): GameEngine<S> {
  return {
    init(api) {
      const conn = api.connectedPlayers();
      // Team mode: teams take turns drawing.
      const teamsOn = api.settings.teams !== 'off' && conn.some(p => p.team != null);
      let order = shuffle(conn.map(p => p.id), api.rng);
      if (teamsOn) {
        const a = order.filter(id => api.player(id)!.team === 0), b = order.filter(id => api.player(id)!.team !== 0);
        order = [];
        for (let i = 0; i < Math.max(a.length, b.length); i++) { if (a[i]) order.push(a[i]); if (b[i]) order.push(b[i]); }
      }
      const drawers = order.slice(0, cfg.maxRounds || 8);
      // Bible Sketch story chain: needs three drawers and someone left to guess.
      let chain: Chain | null = null;
      if (cfg.bible && cfg.chains && cfg.chains.length && conn.length >= 4) {
        const [c] = api.draw(cfg.chains, 1);
        if (c) chain = { ...c, scenes: c.scenes.slice(0, 3), drawers: shuffle(conn.map(p => p.id), api.rng).slice(0, 3), step: 0 };
      }
      const rounds = drawers.length + (chain ? 1 : 0);
      return {
        phase: 'intro', round: 0, rounds, endsAt: 0, duration: 0, drawers, word: null, offers: [], skipped: false, drawStart: 0,
        correct: {}, first: false, feed: [], hintLevel: 0, guessesBy: {}, close: {}, options: null, missed: [],
        flags: [], hidden: false, drawerGain: 0, guessedCount: 0, points: 0, chain, chainRound: chain ? rounds : 0, wall: [],
      };
    },
    bind(s, api) {
      function setPhase(p: S['phase'], ms: number) { s.phase = p; s.duration = ms; s.endsAt = api.now + ms; }
      const isChain = () => !!s.chain && s.round === s.chainRound;
      const drawer = () => (isChain() ? s.chain!.drawers[s.chain!.step] : s.drawers[s.round - 1]);
      const chainDrawer = (pid: string) => isChain() && s.chain!.drawers.includes(pid);
      const strokes = () => api.blob<Stroke[]>('strokes') || [];
      const teamsOn = () => api.settings.teams !== 'off' && api.players().some(p => p.team != null);
      /** Who guesses this round: everyone but the drawer(s); in Team mode only the drawer's team. */
      const guessers = (): Player[] => {
        const others = api.connectedPlayers().filter(p => p.id !== drawer() && !chainDrawer(p.id));
        if (isChain() || !teamsOn()) return others;
        const team = api.player(drawer())?.team;
        const mates = others.filter(p => p.team === team);
        return mates.length ? mates : others;
      };
      const isGuesser = (pid: string) => guessers().some(p => p.id === pid);
      const answerText = () => (isChain() ? s.chain!.title : s.word ? s.word.w : '');
      const answers = () => (isChain() ? [s.chain!.title, ...(s.chain!.alt || [])] : s.word ? [s.word.w, ...(s.word.alt || [])] : []).map(norm).filter(Boolean);
      const tier = (): Tier => (isChain() ? 'medium' : s.word ? s.word.tier : 'medium');
      const book = () => (isChain() ? s.chain!.book : s.word?.book);
      const asWord = (x: SketchWord): Word => ({ ...x, tier: x.tier || 'medium' });

      /** Send the drawing (or a change to it) to the TV and to every phone except the drawer's. */
      function relay(evt: string, data: unknown) {
        api.toHost(evt, data);
        for (const p of api.connectedPlayers()) if (p.id !== drawer()) api.toPlayer(p.id, evt, data);
      }
      function resetDrawing() { api.setBlob('strokes', []); s.points = 0; relay('sketchSync', { round: s.round, step: s.chain?.step ?? 0, strokes: [] }); }

      function hint() {
        const w = answerText();
        const letters = w.split('').map((ch, i) => (ch === ' ' ? ' ' : (s.hintLevel > 1 && (i === 0 || i === w.length - 1)) || (!cfg.bible && s.hintLevel > 0 && i === 0) ? ch.toUpperCase() : '_')).join('');
        return letters;
      }
      /** Bible Sketch: the book is the halfway hint (falls back to letters when a word has no book tag). */
      const bookHint = () => (cfg.bible && s.hintLevel > 0 ? book() || null : null);

      function offersFor(pid: string): Word[] {
        const age = api.player(pid)?.age || 'adult';
        const want: Tier[] = age === 'kid' ? ['easy', 'easy', 'medium'] : ['easy', 'medium', 'hard'];
        const custom = cfg.bible ? [] : api.custom('word').map(c => ({ id: 'custom/' + c.id, pack: 'custom', ageTier: 'all' as const, payload: { w: c.text } as SketchWord }));
        const pool = [...cfg.content, ...custom];
        const out: Word[] = [];
        for (const t of want) {
          const tiered = pool.filter(x => (x.payload.tier || 'medium') === t && !out.some(o => o.w === x.payload.w));
          const [w] = api.draw(tiered.length ? tiered : pool.filter(x => !out.some(o => o.w === x.payload.w)), 1);
          if (w) out.push(asWord(w));
        }
        return out;
      }

      function nextRound() {
        api.clearTimers();
        s.round++;
        // Skip drawers who have left.
        while (s.round <= s.rounds && s.round !== s.chainRound && !api.player(s.drawers[s.round - 1])?.connected) s.round++;
        if (s.round > s.rounds) return finish();
        s.word = null; s.offers = []; s.skipped = false;
        s.correct = {}; s.first = false; s.feed = []; s.hintLevel = 0; s.guessesBy = {}; s.close = {};
        s.options = null; s.missed = []; s.flags = []; s.hidden = false; s.drawerGain = 0; s.guessedCount = 0;
        resetDrawing();
        if (isChain()) { s.chain!.step = 0; return startDraw(); }
        s.offers = offersFor(drawer());
        setPhase('pick', api.T(PICK_MS));
        api.timer(s.duration, 'autopick');
      }
      function pick(i: number) {
        const w = s.offers[i] || s.offers[Math.min(1, s.offers.length - 1)];
        if (!w) return nextRound();
        s.word = w; s.offers = [];
        startDraw();
      }
      function kidsOptions(): string[] | null {
        if (!cfg.bible) return null;
        const truth = answerText();
        const others = shuffle(cfg.content.map(x => x.payload.w).filter(w => norm(w) !== norm(truth)), api.rng).slice(0, 3);
        return others.length === 3 ? shuffle([truth, ...others], api.rng) : null;
      }
      function startDraw() {
        api.clearTimers();
        const ms = api.T(isChain() ? CHAIN_STEP_MS : DRAW_MS);
        setPhase('draw', ms);
        s.drawStart = api.now;
        if (!s.options) s.options = kidsOptions();
        if (isChain()) {
          // Hints come with the scenes: the book with scene 2, letters with scene 3.
          s.hintLevel = s.chain!.step;
          api.timer(ms, 'scene');
        } else {
          api.timer(ms * 0.5, 'hint1');
          api.timer(ms * 0.75, 'hint2');
          api.timer(ms, 'reveal');
        }
      }
      function nextScene() {
        const c = s.chain!;
        if (c.step >= c.scenes.length - 1 || !guessers().some(p => !(p.id in s.correct))) return reveal();
        api.setBlob('chain:' + c.step, s.hidden ? [] : strokes());
        c.step++; s.hidden = false; s.flags = [];
        resetDrawing();
        startDraw();
      }
      function reveal() {
        api.clearTimers();
        if (isChain()) api.setBlob('chain:' + s.chain!.step, s.hidden ? [] : strokes());
        const kept = !s.hidden && strokes().length > 0;
        if (cfg.bible) {
          if (isChain()) s.chain!.drawers.forEach((d, i) => { const has = !!(api.blob<Stroke[]>('chain:' + i) || []).length; s.wall.push({ word: `${s.chain!.title} (${i + 1}/${s.chain!.scenes.length})`, by: d, key: has ? 'chain:' + i : null }); });
          else { s.wall.push({ word: answerText(), by: drawer(), key: kept ? 'wall:' + s.round : null }); if (kept) api.setBlob('wall:' + s.round, strokes()); }
        }
        setPhase('reveal', api.T(REVEAL_MS));
        api.timer(s.duration, 'next');
      }
      function finish() {
        if (cfg.bible && s.wall.some(w => w.key)) {
          setPhase('wall', api.T(WALL_MS));
          sendWall();
          api.timer(s.duration, 'end');
        } else api.end();
      }
      function sendWall() {
        api.toHost('sketchWall', { reset: true });
        s.wall.forEach((w, i) => { if (w.key) api.toHost('sketchWall', { i, strokes: api.blob<Stroke[]>(w.key) || [] }); });
      }
      /** Majority flag or host hide: the drawing is hidden and earns its artist nothing. */
      function hide() {
        if (s.hidden || s.phase !== 'draw') return false;
        s.hidden = true;
        const d = api.player(drawer());
        if (isChain()) {
          // The chain's team score comes off every chain drawer.
          for (const id of s.chain!.drawers) { const p = api.player(id); if (p) p.score -= s.drawerGain; api.stat(id, 'storyteller', -s.guessedCount); }
        } else if (d) { d.score -= s.drawerGain; api.stat(d.id, 'drawnGuessed', -s.guessedCount); }
        s.drawerGain = 0; s.guessedCount = 0;
        api.setBlob('strokes', []); s.points = 0;
        relay('sketch', { t: 'hidden' });
        if (isChain()) nextScene(); else reveal();
        return true;
      }
      function scoreCorrect(p: Player) {
        const m = MULT[tier()];
        const total = isChain() ? s.chain!.scenes.length * api.T(CHAIN_STEP_MS) : s.duration;
        const spent = isChain() ? s.chain!.step * api.T(CHAIN_STEP_MS) + (api.now - s.drawStart) : api.now - s.drawStart;
        const left = Math.max(0, 1 - spent / Math.max(1, total));
        const pts = Math.round((BASE + SPEED * left) * m) + (s.first ? 0 : FIRST_BONUS);
        s.first = true;
        s.correct[p.id] = pts;
        p.score += pts;
        api.stat(p.id, 'guessed', 1);
        api.stat(p.id, 'guessMs', spent, 'min');
        const dpts = Math.round(DRAWER * m);
        if (!s.hidden) {
          s.drawerGain += dpts; s.guessedCount++;
          if (isChain()) for (const id of s.chain!.drawers) { const d = api.player(id); if (d) d.score += dpts; api.stat(id, 'storyteller', 1); }
          else { const d = api.player(drawer()); if (d) { d.score += dpts; api.stat(d.id, 'drawnGuessed', 1); } }
        }
        s.feed.push({ ...sub(p), correct: true });
        const left2 = guessers().filter(g => !(g.id in s.correct) && !s.missed.includes(g.id));
        if (!left2.length) reveal();
      }

      return {
        start() { setPhase('intro', api.T(4000)); api.timer(s.duration, 'next'); },
        onTimer(key) {
          if (key === 'autopick') pick(-1);
          else if (key === 'hint1') s.hintLevel = 1;
          else if (key === 'hint2') s.hintLevel = 2;
          else if (key === 'reveal') reveal();
          else if (key === 'scene') nextScene();
          else if (key === 'end') api.end();
          else nextRound();
        },
        skip() { if (s.phase === 'pick') pick(-1); else if (s.phase === 'draw') reveal(); else if (s.phase === 'wall') api.end(); else nextRound(); },
        onHostReconnect() {
          api.toHost('sketchSync', { round: s.round, step: s.chain?.step ?? 0, strokes: strokes() });
          if (s.phase === 'wall') sendWall();
        },
        onPlayerJoin(pid) { if (s.phase === 'draw' && pid !== drawer()) api.toPlayer(pid, 'sketchSync', { round: s.round, step: s.chain?.step ?? 0, strokes: s.hidden ? [] : strokes() }); },
        onPlayerLeave(pid) {
          if (s.phase === 'pick' && pid === drawer()) nextRound();
          else if (s.phase === 'draw' && pid === drawer()) { if (isChain()) nextScene(); else reveal(); }
          else if (s.phase === 'draw' && guessers().length && guessers().every(p => p.id in s.correct || s.missed.includes(p.id))) reveal();
        },
        onFast(pid, msg) {
          if (s.phase !== 'draw' || pid !== drawer() || s.hidden) return false;
          if (msg.t === 'stroke') {
            const st = cleanStroke(msg.s);
            if (!st) return false;
            relay('sketch', { t: 'stroke', s: st });
            const cur = strokes();
            if (cur.length < MAX_STROKES && s.points + st.p.length <= MAX_POINTS) {
              api.setBlob('strokes', [...cur, st]);
              s.points += st.p.length;
              return true;
            }
          } else if (msg.t === 'undo') {
            // Undo removes every live segment of that stroke.
            const id = String(msg.id || '').slice(0, 20), cur = strokes(), keep = cur.filter(x => x.id !== id);
            if (keep.length === cur.length) return false;
            api.setBlob('strokes', keep); s.points = keep.reduce((n, x) => n + x.p.length, 0);
            relay('sketch', { t: 'undo', id });
            return true;
          } else if (msg.t === 'clear') {
            api.setBlob('strokes', []); s.points = 0;
            relay('sketch', { t: 'clear' });
            return true;
          }
          return false;
        },
        onHostAction(msg) { if (msg && msg.t === 'hide') return hide(); return false; },
        onAction(pid, msg) {
          const p = api.player(pid);
          if (!p) return false;
          if (msg.t === 'pick' && s.phase === 'pick' && pid === drawer()) { pick(Number(msg.i)); return; }
          if (msg.t === 'skipWord' && s.phase === 'draw' && pid === drawer() && !isChain() && !s.skipped && api.now - s.drawStart <= api.T(SKIP_MS)) {
            // One free skip in the first 10 s: a new word of the same difficulty, a clean page, the same clock.
            const same = cfg.content.filter(x => (x.payload.tier || 'medium') === tier() && norm(x.payload.w) !== norm(answerText()));
            const [w] = api.draw(same.length ? same : cfg.content, 1);
            if (!w) return false;
            s.word = asWord(w); s.skipped = true; s.options = kidsOptions();
            resetDrawing();
            return;
          }
          if (msg.t === 'flag' && s.phase === 'draw' && pid !== drawer() && !chainDrawer(pid) && !s.flags.includes(pid)) {
            s.flags.push(pid);
            const voters = api.connectedPlayers().filter(x => x.id !== drawer() && !chainDrawer(x.id)).length;
            if (s.flags.length * 2 > voters) hide();
            return;
          }
          if (msg.t !== 'guess' || s.phase !== 'draw' || !isGuesser(pid) || pid in s.correct || s.missed.includes(pid)) return false;
          // Bible Sketch Kids pick one of four options (one try).
          if (msg.choice != null) {
            if (!s.options || p.age !== 'kid') return false;
            const c = s.options[Number(msg.choice)];
            if (c == null) return false;
            if (norm(c) === norm(answerText())) scoreCorrect(p);
            else { s.missed.push(pid); s.feed.push({ ...sub(p), text: c }); }
            s.feed = s.feed.slice(-14);
            return;
          }
          const text = String(msg.text || '').replace(/\s+/g, ' ').trim().slice(0, 40);
          if (!text) return false;
          s.guessesBy[pid] = [...(s.guessesBy[pid] || []), text].slice(-5);
          const g = norm(text);
          let best = Infinity, allowed = 0;
          for (const a of answers()) { const d = editDistance(g, a); if (d - typoAllowance(a.length) < best - allowed) { best = d; allowed = typoAllowance(a.length); } }
          if (best <= allowed) scoreCorrect(p);
          else {
            if (best === allowed + 1) s.close[pid] = text; else delete s.close[pid];
            s.feed.push({ ...sub(p), text });
          }
          s.feed = s.feed.slice(-14);
        },
        hostView() {
          const v: any = { type: 'sketch', title: cfg.name, emoji: cfg.emoji, phase: s.phase, round: s.round, rounds: s.rounds, endsAt: s.endsAt, duration: s.duration, blurb: cfg.blurb, bible: !!cfg.bible };
          if (s.phase === 'intro') return v;
          if (s.phase === 'wall') return { ...v, wall: s.wall.map(w => { const d = w.by ? api.player(w.by) : null; return { word: w.word, by: d ? sub(d) : null, kept: !!w.key }; }) };
          const d = api.player(drawer());
          v.drawer = d ? sub(d) : null;
          v.chain = isChain() ? { step: s.chain!.step + 1, of: s.chain!.scenes.length, drawers: s.chain!.drawers.map(id => { const x = api.player(id); return x ? sub(x) : null; }) } : null;
          if (teamsOn() && !isChain() && d) v.team = d.team;
          if (s.phase === 'pick') return v;
          Object.assign(v, {
            hint: hint(), book: bookHint(), letters: answerText().length, category: s.word?.c || null, tier: tier(), mult: MULT[tier()],
            feed: s.feed, correctCount: Object.keys(s.correct).length, guessers: guessers().length, hidden: s.hidden, flags: s.flags.length,
          });
          if (s.phase === 'reveal') {
            const src = isChain() ? s.chain! : s.word;
            Object.assign(v, { word: answerText(), ref: src?.ref || null, verse: src?.verse ? src.verse[api.settings.translation] : null, board: api.leaderboard().slice(0, 8) });
          }
          return v;
        },
        playerView(pid) {
          const v: any = { type: 'sketch', phase: s.phase, round: s.round, rounds: s.rounds, endsAt: s.endsAt, duration: s.duration, bible: !!cfg.bible };
          if (s.phase === 'intro' || s.phase === 'wall') return v;
          const d = api.player(drawer());
          v.drawerName = d ? d.name : '';
          if (cfg.bible) Object.assign(v, { stickers: 'bible', paper: 'parchment' });
          if (s.phase === 'pick') {
            if (pid === drawer()) v.offers = s.offers.map(o => ({ w: o.w, tier: o.tier, mult: MULT[o.tier] }));
            v.role = pid === drawer() ? 'drawer' : 'guesser';
            return v;
          }
          if (pid === drawer()) {
            Object.assign(v, { role: 'drawer', word: isChain() ? s.chain!.scenes[s.chain!.step] : answerText(), category: s.word?.c || null, tier: tier(), correctCount: Object.keys(s.correct).length, hidden: s.hidden,
              canSkip: !isChain() && !s.skipped && api.now - s.drawStart <= api.T(SKIP_MS), chain: isChain() ? { step: s.chain!.step + 1, of: s.chain!.scenes.length, story: s.chain!.title } : null });
          } else if (chainDrawer(pid)) {
            Object.assign(v, { role: 'waiting', chain: { step: s.chain!.step + 1, of: s.chain!.scenes.length, mine: s.chain!.drawers.indexOf(pid) + 1 } });
          } else if (!isGuesser(pid)) {
            Object.assign(v, { role: 'watching', team: d?.team ?? null });
          } else {
            const p = api.player(pid);
            Object.assign(v, { role: 'guesser', hint: hint(), book: bookHint(), correct: pid in s.correct, missed: s.missed.includes(pid), gained: s.correct[pid] || 0, mine: s.guessesBy[pid] || [],
              close: s.close[pid] || null, flagged: s.flags.includes(pid), hidden: s.hidden, chain: isChain() ? { step: s.chain!.step + 1, of: s.chain!.scenes.length } : null });
            if (s.options && p?.age === 'kid') v.options = s.options;
          }
          if (s.phase === 'reveal') v.word = answerText();
          return v;
        },
      };
    },
  };
}
