// The game list: each game = an engine + content. Rounds/timers are the prototype's
// values for now; HANDOFF.md's per-game numbers arrive with each game's own phase.
import { loadContent, type Content } from '@famjam/content';
import type { GameEngine } from './types.ts';
import { makeQuiz } from './games/quiz.ts';
import { makeBluff } from './games/bluff.ts';
import { makeDoodle } from './games/doodle.ts';
import { makeSketch } from './games/sketch.ts';
import { makeTimeline } from './games/timeline.ts';
import { makeMostLikely } from './games/mostlikely.ts';
import { makeGuesstimate } from './games/guesstimate.ts';
import { makeKart } from './games/kart.ts';

export interface GameInfo { key: string; name: string; emoji: string; category: 'Family' | 'Bible'; minPlayers: number; blurb: string }
interface Entry extends GameInfo {
  /** Builds the engine from the content this server may serve, or returns null when there is none. */
  make(c: Content, meta: { name: string; emoji: string; blurb: string }): GameEngine | null;
}

const has = (a: unknown[]) => a.length > 0;

const ENTRIES: Entry[] = [
  { key: 'party-kart', name: 'PartyKart', emoji: '🏎️', category: 'Family', minPlayers: 1, blurb: 'Your phone is the controller. 3 laps, boost pads, banana peels. First to the flag wins!',
    make: (_c, m) => makeKart({ ...m, laps: 3 }) },
  { key: 'family-trivia', name: 'Family Trivia', emoji: '🧠', category: 'Family', minPlayers: 1, blurb: 'Everyone gets questions for their age: Kids, Teens, and Adults compete fairly.',
    make: (c, m) => has(c.family.trivia.easy) && has(c.family.trivia.medium) && has(c.family.trivia.hard) ? makeQuiz({ ...m, tiered: true, rounds: 8, content: c.family.trivia }) : null },
  { key: 'mystery-box', name: 'Mystery Box', emoji: '📦', category: 'Family', minPlayers: 2, blurb: 'Write a fake answer to a weird-but-true fact. Fool your family, find the truth.',
    make: (c, m) => has(c.family.bluff) ? makeBluff({ ...m, rounds: 5, content: c.family.bluff }) : null },
  { key: 'doodle-duel', name: 'Doodle Duel', emoji: '🎨', category: 'Family', minPlayers: 2, blurb: 'Everyone draws the same silly prompt on their phone. Vote for the best one.',
    make: (c, m) => has(c.family.doodle) ? makeDoodle({ ...m, rounds: 3, content: c.family.doodle }) : null },
  { key: 'sketch-guess', name: 'Sketch & Guess', emoji: '✏️', category: 'Family', minPlayers: 2, blurb: 'One player draws live on the TV. Everyone else races to guess the word.',
    make: (c, m) => has(c.family.sketch) ? makeSketch({ ...m, content: c.family.sketch }) : null },
  { key: 'most-likely', name: 'Most Likely To', emoji: '👉', category: 'Family', minPlayers: 2, blurb: 'Who\'s most likely to… ? Vote with the majority to score.',
    make: (c, m) => has(c.family.mostLikely) ? makeMostLikely({ ...m, rounds: 8, content: c.family.mostLikely }) : null },
  { key: 'guesstimate', name: 'Guesstimate', emoji: '🔢', category: 'Family', minPlayers: 1, blurb: 'Nobody knows the exact number. Closest guess wins!',
    make: (c, m) => has(c.family.guesstimate) ? makeGuesstimate({ ...m, rounds: 7, content: c.family.guesstimate }) : null },
  { key: 'bible-trivia', name: 'Bible Trivia', emoji: '📖', category: 'Bible', minPlayers: 1, blurb: 'Bible questions matched to each player\'s age, from Sunday school to scholar.',
    make: (c, m) => has(c.bible.trivia.easy) && has(c.bible.trivia.medium) && has(c.bible.trivia.hard) ? makeQuiz({ ...m, tiered: true, rounds: 8, content: c.bible.trivia }) : null },
  { key: 'finish-verse', name: 'Finish the Verse', emoji: '📜', category: 'Bible', minPlayers: 1, blurb: 'We start the verse, you finish it. How well do you know your KJV?',
    make: (c, m) => has(c.bible.verses) ? makeQuiz({ ...m, rounds: 8, time: 20000, content: c.bible.verses }) : null },
  { key: 'who-said-it', name: 'Who Said It?', emoji: '🗣️', category: 'Bible', minPlayers: 1, blurb: 'Famous Bible quotes. Pick who said them.',
    make: (c, m) => has(c.bible.whoSaid) ? makeQuiz({ ...m, rounds: 8, time: 20000, content: c.bible.whoSaid }) : null },
  { key: 'bible-bluff', name: 'Bible Bluff', emoji: '🐑', category: 'Bible', minPlayers: 2, blurb: 'Real (and weird) Bible details with a blank. Write a fake, then find the truth.',
    make: (c, m) => has(c.bible.bluff) ? makeBluff({ ...m, rounds: 5, content: c.bible.bluff }) : null },
  { key: 'bible-sketch', name: 'Bible Sketch', emoji: '🕊️', category: 'Bible', minPlayers: 2, blurb: 'Draw Bible stories and objects. Your family guesses on their phones.',
    make: (c, m) => has(c.bible.sketch) ? makeSketch({ ...m, content: c.bible.sketch }) : null },
  { key: 'bible-timeline', name: 'Bible Timeline', emoji: '⏳', category: 'Bible', minPlayers: 1, blurb: 'Put four Bible events in the order they happened.',
    make: (c, m) => has(c.bible.timeline) ? makeTimeline({ ...m, rounds: 5, content: c.bible.timeline }) : null },
];

export const GAMES: GameInfo[] = ENTRIES.map(({ make: _m, ...info }) => info);

const contentCache = new Map<boolean, Content>();
const engineCache = new Map<string, GameEngine | null>();

/** The engine for a game, built from the content this room may serve (null: no servable content). */
export function engineFor(key: string, drafts: boolean): GameEngine | null {
  const ck = `${drafts}:${key}`;
  if (engineCache.has(ck)) return engineCache.get(ck)!;
  const e = ENTRIES.find(x => x.key === key);
  if (!e) return null;
  if (!contentCache.has(drafts)) contentCache.set(drafts, loadContent({ includeDrafts: drafts }));
  const engine = e.make(contentCache.get(drafts)!, { name: e.name, emoji: e.emoji, blurb: e.blurb });
  engineCache.set(ck, engine);
  return engine;
}
