// Decoy game (Mystery Box, Spot the Real One): everyone writes a made-up answer (a decoy), then
// votes for the real one. Owner's Phase 5 rules (HANDOFF.md): 6 rounds, final round ×3, Decoy for me,
// likes, family rounds 3 and 6 from lobby answers, typed truth = +500 then write a decoy, host hides decoys,
// one-by-one reveal with the truth last.
import type { DecoyItem, Served } from '@famjam/content';
import type { GameEngine } from '../types.ts';
import { shuffle, norm, sub } from '../util.ts';
import type { GameMeta } from './meta.ts';

export interface DecoyCfg extends GameMeta {
  rounds?: number; writeTime?: number; content: Served<DecoyItem>[];
  /** Lobby answers whose content id starts with this feed the family rounds (3 and 6). */
  lobbyPrefix?: string;
}

export const FIND = 1000, PICKED = 500, TRUTH = 500, LIKE = 100, FINAL_X = 3;
export const FAMILY_ROUNDS = [3, 6];
const VOTE_TIME = 30000, STEP_TIME = 3000, TRUTH_TIME = 6000, BOARD_TIME = 6000;

type Prompt = DecoyItem & { id: string | null };
interface Option { id: string; text: string; authors: string[]; truth: boolean; hidden: boolean }
interface Fam { pid: string; key: string; q: string; a: string }
interface S {
  phase: 'intro' | 'write' | 'vote' | 'reveal'; round: number; endsAt: number; duration: number;
  prompts: Prompt[];
  fam: Fam | null; used: string[];
  writes: Record<string, string>; truthers: string[]; votes: Record<string, string>; likes: Record<string, string>;
  /** Decoy for me: the current round's suggestion list and how far each player has got through it. */
  ideas: string[]; ideaAt: Record<string, number>; suggest: Record<string, string>;
  options: Option[]; results: Record<string, number> | null; step: number;
}

export function makeDecoy(cfg: DecoyCfg): GameEngine<S> {
  const rounds = cfg.rounds || 6;
  return {
    init(api) {
      const withIds = cfg.content.map(x => ({ ...x, payload: { ...x.payload, id: x.id } as Prompt }));
      return {
        phase: 'intro', round: 0, endsAt: 0, duration: 0, prompts: api.draw(withIds, rounds), fam: null, used: [],
        writes: {}, truthers: [], votes: {}, likes: {}, ideas: [], ideaAt: {}, suggest: {}, options: [], results: null, step: 0,
      };
    },
    bind(s, api) {
      const cur = (): Prompt => s.fam
        ? { q: `${api.player(s.fam.pid)?.name || 'Someone'}'s answer to “${s.fam.q}” is ____.`, a: s.fam.a, id: null }
        : s.prompts[s.round - 1];
      function setPhase(p: S['phase'], ms: number) { s.phase = p; s.duration = ms; s.endsAt = api.now + ms; }
      const isTruth = (text: string) => [cur().a, ...(cur().alt || [])].some(t => norm(t) === norm(text));
      const mult = () => (s.round === rounds ? FINAL_X : 1);
      const author = () => s.fam?.pid || null;
      const players = () => api.connectedPlayers().filter(p => p.id !== author());

      // Every option is shown the same way, so the real answer doesn't stand out: content
      // answers are stored lowercase, while phones capitalise what players type.
      const tidy = (t: string) => { const x = t.trim().replace(/\s+/g, ' ').replace(/[.!]+$/, ''); return x.charAt(0).toUpperCase() + x.slice(1); };

      /** A lobby answer for a family round: needs 3+ players so 2+ can write and vote. */
      function pickFamily(): Fam | null {
        if (!cfg.lobbyPrefix || api.connectedPlayers().length < 3) return null;
        const pool: Fam[] = [];
        for (const p of api.connectedPlayers()) for (const a of p.answers) {
          const key = `${p.id}:${a.id}`;
          if (a.id.startsWith(cfg.lobbyPrefix) && a.a.trim() && !s.used.includes(key)) pool.push({ pid: p.id, key, q: a.q, a: a.a.trim().slice(0, 40) });
        }
        if (!pool.length) return null;
        const f = pool[Math.floor(api.rng() * pool.length)];
        s.used.push(f.key);
        return f;
      }

      /** Decoy for me list: the prompt's own decoys first, then real answers borrowed from other prompts. */
      function decoyIdeas(): string[] {
        const own = shuffle([...(cur().decoys || [])], api.rng);
        let borrowed: string[];
        if (s.fam) {
          // Family round: other players' answers to the same lobby question, then other prompts' answers.
          const same = api.players().flatMap(p => p.answers.filter(a => a.q === s.fam!.q && p.id !== s.fam!.pid).map(a => a.a.trim()));
          borrowed = [...shuffle(same, api.rng), ...shuffle(cfg.content.map(x => x.payload.a), api.rng)];
        } else borrowed = shuffle(cfg.content.filter(x => x.id !== cur().id).map(x => x.payload.a), api.rng);
        const out: string[] = [];
        for (const t of [...own, ...borrowed]) if (t && !isTruth(t) && !out.some(o => norm(o) === norm(t))) out.push(t);
        return out.slice(0, 12);
      }

      function nextRound() {
        api.clearTimers();
        s.round++;
        if (s.round > rounds) return api.end();
        s.fam = FAMILY_ROUNDS.includes(s.round) ? pickFamily() : null;
        s.writes = {}; s.truthers = []; s.votes = {}; s.likes = {}; s.ideaAt = {}; s.suggest = {}; s.options = []; s.results = null; s.step = 0;
        s.ideas = decoyIdeas();
        setPhase('write', api.T(cfg.writeTime || 60000));
        api.timer(s.duration, 'vote');
      }

      function startVote() {
        api.clearTimers();
        const groups = new Map<string, Option>();
        for (const [pid, text] of Object.entries(s.writes)) {
          const k = norm(text);
          if (!groups.has(k)) groups.set(k, { id: 'o' + groups.size, text: tidy(text), authors: [], truth: false, hidden: false });
          groups.get(k)!.authors.push(pid);
        }
        s.options = shuffle([...groups.values(), { id: 'truth', text: tidy(cur().a), authors: [], truth: true, hidden: false }], api.rng);
        setPhase('vote', api.T(VOTE_TIME));
        api.timer(s.duration, 'reveal');
        if (allVoted()) reveal();
      }

      const add = (gained: Record<string, number>, pid: string, n: number) => { gained[pid] = (gained[pid] || 0) + n; const p = api.player(pid); if (p) p.score += n; };

      function reveal() {
        api.clearTimers();
        const gained: Record<string, number> = {};
        const m = mult();
        for (const pid of s.truthers) { add(gained, pid, TRUTH * m); }
        for (const [pid, oid] of Object.entries(s.votes)) {
          const o = s.options.find(x => x.id === oid);
          if (!o || o.hidden) continue;
          if (o.truth) { add(gained, pid, FIND * m); api.stat(pid, 'found', 1); }
          else o.authors.forEach(a => { add(gained, a, PICKED * m); api.stat(a, 'picked', 1); });
        }
        for (const [pid, oid] of Object.entries(s.likes)) likePoints(gained, pid, oid);
        s.results = gained;
        // Decoys nobody picked go first, the most popular decoy last before the real answer.
        const votesFor = (o: Option) => Object.values(s.votes).filter(v => v === o.id).length;
        const decoys = s.options.filter(o => !o.truth && !o.hidden).sort((a, b) => votesFor(a) - votesFor(b));
        s.options = [...decoys, ...s.options.filter(o => o.truth), ...s.options.filter(o => o.hidden)];
        s.step = 0;
        setPhase('reveal', api.T(decoys.length ? STEP_TIME : TRUTH_TIME));
        api.timer(s.duration, 'step');
      }

      const shown = () => s.options.filter(o => !o.hidden);
      const truthStep = () => shown().findIndex(o => o.truth);
      function step() {
        api.clearTimers();
        s.step++;
        const n = shown().length;
        if (s.step > n) return nextRound();
        const ms = s.step === n ? BOARD_TIME : s.step === truthStep() ? TRUTH_TIME : STEP_TIME;
        s.endsAt = api.now + api.T(ms);
        api.timer(api.T(ms), 'step');
      }

      function likePoints(gained: Record<string, number> | null, pid: string, oid: string) {
        const o = s.options.find(x => x.id === oid);
        if (!o || o.truth || o.hidden) return;
        for (const a of o.authors) { if (gained) add(gained, a, LIKE); else { const p = api.player(a); if (p) p.score += LIKE; if (s.results) s.results[a] = (s.results[a] || 0) + LIKE; } api.stat(a, 'liked', 1); }
      }

      const writers = () => players();
      const everyoneWrote = () => { const c = writers(); return c.length > 0 && c.every(p => p.id in s.writes); };
      const canVote = (pid: string) => pid !== author() && !s.truthers.includes(pid) && s.options.some(o => !o.hidden && !o.authors.includes(pid));
      const allVoted = () => { const c = api.connectedPlayers().filter(p => canVote(p.id)); return c.every(p => p.id in s.votes); };
      const optionsFor = (pid: string) => shown().filter(o => !o.authors.includes(pid)).map(o => ({ id: o.id, text: o.text }));

      return {
        start() { setPhase('intro', api.T(4000)); api.timer(s.duration, 'next'); },
        onTimer(key) {
          if (key === 'vote') startVote(); else if (key === 'reveal') reveal(); else if (key === 'step') step(); else nextRound();
        },
        skip() { if (s.phase === 'write') startVote(); else if (s.phase === 'vote') reveal(); else nextRound(); },
        onPlayerLeave() { if (s.phase === 'write' && everyoneWrote()) startVote(); else if (s.phase === 'vote' && allVoted()) reveal(); },
        onAction(pid, msg) {
          if (pid === author() && s.phase !== 'intro') return false;
          if (s.phase === 'write' && msg.t === 'suggest') {
            if (!s.ideas.length) return false;
            const i = s.ideaAt[pid] || 0;
            s.suggest[pid] = s.ideas[i % s.ideas.length];
            s.ideaAt[pid] = i + 1;
          } else if (s.phase === 'write' && msg.t === 'write') {
            const text = String(msg.text || '').replace(/\s+/g, ' ').trim().slice(0, 40);
            if (!text) return false;
            if (isTruth(text)) {
              // Knowing the answer: +500 at the reveal, then write a decoy and skip the vote.
              if (s.truthers.includes(pid)) return false;
              s.truthers.push(pid); api.stat(pid, 'typedTruth', 1);
              delete s.writes[pid];
              return;
            }
            s.writes[pid] = text;
            if (everyoneWrote()) startVote();
          } else if (s.phase === 'vote' && msg.t === 'vote') {
            const o = s.options.find(x => x.id === msg.id);
            if (!o || o.hidden || o.authors.includes(pid) || !canVote(pid) || pid in s.votes) return false;
            s.votes[pid] = o.id;
            if (allVoted()) reveal();
          } else if ((s.phase === 'vote' || s.phase === 'reveal') && msg.t === 'like') {
            const o = s.options.find(x => x.id === msg.id);
            if (!o || o.hidden || o.authors.includes(pid) || pid in s.likes) return false;
            s.likes[pid] = o.id;
            if (s.phase === 'reveal') likePoints(null, pid, o.id);
          } else return false;
        },
        onHostAction(msg) {
          // Kid-safety guard: the TV can hide a decoy before (or during) the vote.
          if (s.phase !== 'vote' || msg.t !== 'hide') return false;
          const o = s.options.find(x => x.id === msg.id);
          if (!o || o.truth || o.hidden) return false;
          o.hidden = true;
          for (const [pid, oid] of Object.entries(s.votes)) if (oid === o.id) delete s.votes[pid];
          for (const [pid, oid] of Object.entries(s.likes)) if (oid === o.id) delete s.likes[pid];
          if (allVoted()) reveal();
        },
        hostView() {
          const v: any = { type: 'decoy', title: cfg.name, emoji: cfg.emoji, phase: s.phase, round: s.round, rounds, final: s.round === rounds, mult: mult(), endsAt: s.endsAt, duration: s.duration, blurb: cfg.blurb };
          if (s.phase === 'intro') return v;
          const c = cur();
          v.prompt = c.q;
          v.voice = c.id || null; // Ette reads it: slot ette_q_<id> (packages/ui/src/voice)
          const fp = s.fam && api.player(s.fam.pid);
          v.family = fp ? sub(fp) : null;
          const who = s.phase === 'write' ? [...Object.keys(s.writes)] : Object.keys(s.votes);
          v.done = who;
          v.truthers = s.truthers.map(pid => api.player(pid)).filter(p => !!p).map(sub);
          v.total = s.phase === 'vote' ? api.connectedPlayers().filter(p => canVote(p.id)).length : writers().length;
          if (s.phase === 'vote') v.options = s.options.map(o => ({ id: o.id, text: o.text, hidden: o.hidden, truth: false }));
          if (s.phase === 'reveal') {
            v.step = s.step;
            v.options = shown().map(o => ({
              id: o.id, text: o.text, truth: o.truth,
              authors: o.authors.map(a => api.player(a)).filter(p => !!p).map(sub),
              voters: Object.entries(s.votes).filter(([, oid]) => oid === o.id).map(([pid]) => api.player(pid)).filter(p => !!p).map(sub),
              likes: Object.values(s.likes).filter(x => x === o.id).length,
            }));
            v.hiddenCount = s.options.filter(o => o.hidden).length;
            v.why = c.why || null; v.ref = c.ref || null; v.recap = c.recap || null;
            v.verse = c.verse?.[api.settings.translation] ?? null; // a version the item lacks is hidden
            v.gained = s.results;
            v.board = api.leaderboard().slice(0, 8);
          }
          return v;
        },
        playerView(pid) {
          const v: any = { type: 'decoy', phase: s.phase, round: s.round, rounds, final: s.round === rounds, mult: mult(), endsAt: s.endsAt, duration: s.duration };
          if (s.phase === 'intro') return v;
          v.prompt = cur().q;
          if (pid === author()) return { ...v, sitOut: true };
          const truther = s.truthers.includes(pid);
          if (s.phase === 'write') Object.assign(v, { submitted: s.writes[pid] || null, knew: truther, suggest: s.suggest[pid] || null, canSuggest: s.ideas.length > 0 });
          if (s.phase === 'vote') Object.assign(v, {
            options: truther ? [] : optionsFor(pid), voted: s.votes[pid] || null, knew: truther,
            likeable: shown().filter(o => !o.authors.includes(pid)).map(o => ({ id: o.id, text: o.text })), liked: s.likes[pid] || null,
          });
          if (s.phase === 'reveal') {
            const done = s.step >= truthStep();
            Object.assign(v, {
              done, voted: s.votes[pid] || null, liked: s.likes[pid] || null, knew: truther,
              likeable: shown().filter(o => !o.authors.includes(pid)).map(o => ({ id: o.id, text: o.text })),
            });
            if (done) Object.assign(v, { truth: tidy(cur().a), gained: (s.results && s.results[pid]) || 0, found: s.options.find(o => o.id === s.votes[pid])?.truth || false });
          }
          return v;
        },
      };
    },
  };
}
