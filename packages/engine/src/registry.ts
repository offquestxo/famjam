// The game list: each game = an engine + content. Rounds/timers are the prototype's
// values for now; HANDOFF.md's per-game numbers arrive with each game's own phase.
import { loadContent, packsOf, type Content } from '@famjam/content';
import type { GameEngine } from './types.ts';
import { makeTrivia, type TriviaCat } from './games/trivia.ts';
import { makeDecoy } from './games/decoy.ts';
import { makeDoodle } from './games/doodle.ts';
import { makeSketch } from './games/sketch.ts';
import { makeTimeline } from './games/timeline.ts';
import { makeMostLikely } from './games/mostlikely.ts';
import { makeWhoSaid } from './games/whosaid.ts';
import { makeVerse } from './games/verse.ts';
import { makeGuesstimate } from './games/guesstimate.ts';
import { makeKart } from './games/kart.ts';

export interface GameInfo { key: string; name: string; emoji: string; category: 'Family' | 'Bible'; minPlayers: number; blurb: string }

/**
 * An end-of-game title (HANDOFF.md, per game), won by the player with the best value of
 * one tracked stat. Only titles the current game rules can measure are listed; the rest
 * (Crowd Favorite, Picasso…) arrive with the features they need.
 */
export interface AwardDef { title: string; desc: string; stat: string; best: 'max' | 'min'; atLeast?: number }

const A = {
  correct: (title: string): AwardDef => ({ title, desc: 'Most correct answers', stat: 'correct', best: 'max' }),
  fast: (title: string): AwardDef => ({ title, desc: 'Fastest correct answer', stat: 'fastMs', best: 'min' }),
};
export const AWARDS: Record<string, AwardDef[]> = {
  'party-kart': [
    { title: 'Precision Expert', desc: 'Hit the most karts with items', stat: 'hits', best: 'max', atLeast: 1 },
    // Phase 8b (owner): awards go to top performers only (Comeback Kart removed).
    { title: 'Balloon Buster', desc: 'Popped the most balloons in Balloon Pop', stat: 'pops', best: 'max', atLeast: 1 },
    { title: 'Coin Collector', desc: 'Grabbed the most coins in Coin rush', stat: 'coins', best: 'max', atLeast: 1 },
  ],
  'family-trivia': [
    { title: 'Fastest Fingers', desc: 'Fastest correct answer', stat: 'fastMs', best: 'min' },
    { title: 'Streak Master', desc: 'Most correct answers in a row', stat: 'bestStreak', best: 'max', atLeast: 2 },
    { title: 'Comeback Kid', desc: 'Climbed the most places from their lowest point', stat: 'comeback', best: 'max', atLeast: 1 },
    { title: 'Category Champ', desc: 'Most right answers in one category', stat: 'catBest', best: 'max', atLeast: 2 },
  ],
  'mystery-box': [
    { title: 'Best Decoy', desc: 'Most players picked their decoy', stat: 'picked', best: 'max' },
    { title: 'Truth Detector', desc: 'Found the truth most often', stat: 'found', best: 'max' },
    { title: 'Crowd Favorite', desc: 'Most likes on their answers', stat: 'liked', best: 'max' },
  ],
  'doodle-duel': [
    { title: 'Picasso', desc: 'Most Best Art votes', stat: 'bestArt', best: 'max', atLeast: 1 },
    { title: 'Mad Genius', desc: 'Most Most Creative votes', stat: 'creative', best: 'max', atLeast: 1 },
    { title: 'Speed Sketcher', desc: 'First to finish a drawing most often', stat: 'firstDone', best: 'max' },
  ],
  'sketch-guess': [
    { title: 'Mind Reader', desc: 'Most words guessed', stat: 'guessed', best: 'max' },
    { title: 'Master Artist', desc: 'Most players guessed their drawing', stat: 'drawnGuessed', best: 'max' },
    { title: 'Lightning', desc: 'Fastest correct guess', stat: 'guessMs', best: 'min' },
  ],
  'guesstimate': [
    { title: 'Human Calculator', desc: 'Closest guess most often', stat: 'closest', best: 'max' },
    { title: 'Bullseye', desc: 'Most exact answers', stat: 'exact', best: 'max' },
    { title: 'Moonshot', desc: 'The wildest guess of the game', stat: 'wildPct', best: 'max', atLeast: 1 },
  ],
  'bible-trivia': [
    A.correct("Solomon's Wisdom"),
    A.fast('Swift as an Eagle'),
    { title: 'Faithful Servant', desc: 'Answered the most questions', stat: 'answered', best: 'max' },
  ],
  'finish-verse': [A.correct('Hidden in My Heart'), { title: 'Chapter & Verse', desc: 'Named the most books', stat: 'books', best: 'max' }, A.fast('Quick Draw Scribe')],
  'who-said-it': [
    A.correct('Voice Recognizer'),
    { title: 'Eyewitness', desc: 'Knew who it was said to most often', stat: 'whom', best: 'max' },
    { title: 'Detective', desc: 'Best clue round', stat: 'clue', best: 'max' },
    A.fast('Swift Witness'),
  ],
  'spot-the-real-one': [
    { title: 'Discerning Spirit', desc: 'Found the truth most often', stat: 'found', best: 'max' },
    { title: 'Scholar', desc: 'Knew the real answer most often', stat: 'typedTruth', best: 'max' },
    { title: 'Crowd Favorite', desc: 'Most likes on their answers', stat: 'liked', best: 'max' },
  ],
  'bible-sketch': [
    { title: 'Bezalel', desc: 'Most players guessed their drawing', stat: 'drawnGuessed', best: 'max' },
    { title: 'Prophet', desc: 'Most words guessed', stat: 'guessed', best: 'max' },
    { title: 'Storyteller', desc: 'Their story-chain scenes were guessed the most', stat: 'storyteller', best: 'max', atLeast: 1 },
    { title: 'Quick Witness', desc: 'Fastest correct guess', stat: 'guessMs', best: 'min' },
  ],
  'bible-timeline': [
    { title: 'Chronicler', desc: 'Most perfect timelines', stat: 'perfect', best: 'max' },
    { title: 'Bold Believer', desc: 'Most points won with Lock it in', stat: 'lockWon', best: 'max' },
    { title: 'Swift Scribe', desc: 'Fastest perfect timeline', stat: 'perfectMs', best: 'min' },
  ],
};
interface Entry extends GameInfo {
  /** Builds the engine from the content this server may serve, or returns null when there is none. */
  make(c: Content, meta: { name: string; emoji: string; blurb: string }): GameEngine | null;
}

const has = (a: unknown[]) => a.length > 0;

/** Trivia categories (HANDOFF.md). Content tags its items with these ids (QuizItem.cat). */
export const FAMILY_CATS: TriviaCat[] = [
  { id: 'nature', label: 'Animals, Nature & Science', emoji: '🦁' },
  { id: 'screen', label: 'Movies, TV & Music', emoji: '🎬' },
  { id: 'world', label: 'Geography & History', emoji: '🌍' },
  { id: 'fun', label: 'Food, Sports & Holidays', emoji: '🍕' },
];
export const BIBLE_CATS: TriviaCat[] = [
  { id: 'people', label: 'People & Places', emoji: '🧔' },
  { id: 'miracles', label: 'Miracles & Parables', emoji: '✨' },
  { id: 'books', label: 'Books of the Bible', emoji: '📚' },
  { id: 'numbers', label: 'Numbers & Details', emoji: '🔢' },
];

const ENTRIES: Entry[] = [
  { key: 'party-kart', name: 'PartyKart', emoji: '🏎️', category: 'Family', minPlayers: 1, blurb: 'Your phone is the controller. Race, Balloon Pop or Coin rush on six tracks: pick the mode and track in Settings.',
    make: (_c, m) => makeKart({ ...m, laps: 3 }) },
  { key: 'family-trivia', name: 'Family Trivia', emoji: '🧠', category: 'Family', minPlayers: 1, blurb: 'Everyone gets questions for their age: Kids, Teens, and Adults compete fairly.',
    make: (c, m) => has(c.family.trivia.easy) && has(c.family.trivia.medium) && has(c.family.trivia.hard) ? makeTrivia({ ...m, cats: FAMILY_CATS, family: true, content: c.family.trivia }) : null },
  { key: 'mystery-box', name: 'Mystery Box', emoji: '📦', category: 'Family', minPlayers: 2, blurb: 'Write a decoy answer to a weird-but-true fact. Spot the real answer, and see who picks your decoy.',
    make: (c, m) => has(c.family.decoy) ? makeDecoy({ ...m, rounds: 6, content: c.family.decoy, lobbyPrefix: 'lobby/family/' }) : null },
  { key: 'doodle-duel', name: 'Doodle Duel', emoji: '🎨', category: 'Family', minPlayers: 2, blurb: 'Everyone draws the same silly prompt on their phone. Vote for the best one.',
    make: (c, m) => has(c.family.doodle) ? makeDoodle({ ...m, rounds: 3, content: c.family.doodle }) : null },
  { key: 'sketch-guess', name: 'Sketch & Guess', emoji: '✏️', category: 'Family', minPlayers: 2, blurb: 'One player draws live on the TV. Everyone else races to guess the word.',
    make: (c, m) => has(c.family.sketch) ? makeSketch({ ...m, content: c.family.sketch }) : null },
  { key: 'most-likely', name: 'Most Likely To', emoji: '👉', category: 'Family', minPlayers: 2, blurb: 'Who\'s most likely to… ? Vote with the majority to score.',
    make: (c, m) => has(c.family.mostLikely) ? makeMostLikely({ ...m, rounds: 10, content: c.family.mostLikely }) : null },
  { key: 'guesstimate', name: 'Guesstimate', emoji: '🔢', category: 'Family', minPlayers: 1, blurb: 'Nobody knows the exact number. Closest guess wins!',
    make: (c, m) => has(c.family.guesstimate) ? makeGuesstimate({ ...m, content: c.family.guesstimate, roomQs: c.lobbyNumbers }) : null },
  { key: 'bible-trivia', name: 'Bible Trivia', emoji: '📖', category: 'Bible', minPlayers: 1, blurb: 'Bible questions matched to each player\'s age. From first-time readers to lifelong students of the Bible.', // DRAFT intro (owner, Phase 9): awaiting owner approval
    make: (c, m) => has(c.bible.trivia.easy) && has(c.bible.trivia.medium) && has(c.bible.trivia.hard) ? makeTrivia({ ...m, cats: BIBLE_CATS, content: c.bible.trivia, memory: c.bible.memory }) : null },
  { key: 'finish-verse', name: 'Finish the Verse', emoji: '📜', category: 'Bible', minPlayers: 1, blurb: 'We start the verse, you finish it. Pick the ending, put the words in order, or name the book.',
    make: (c, m) => has(c.bible.verses.easy) || has(c.bible.verses.medium) || has(c.bible.verses.hard) ? makeVerse({ ...m, content: c.bible.verses }) : null },
  { key: 'who-said-it', name: 'Who Said It?', emoji: '🗣️', category: 'Bible', minPlayers: 1, blurb: 'Famous Bible quotes. Who said it, to whom, and which one doesn\'t belong?',
    make: (c, m) => has(c.bible.whoSaid.easy) || has(c.bible.whoSaid.medium) || has(c.bible.whoSaid.hard) ? makeWhoSaid({ ...m, content: c.bible.whoSaid }) : null },
  { key: 'spot-the-real-one', name: 'Spot the Real One', emoji: '🔍', category: 'Bible', minPlayers: 2, blurb: 'Real (and surprising) Bible details with a blank. Write a decoy, then spot the real one.',
    make: (c, m) => has(c.bible.decoy) ? makeDecoy({ ...m, rounds: 6, content: c.bible.decoy, lobbyPrefix: 'lobby/faith/' }) : null },
  { key: 'bible-sketch', name: 'Bible Sketch', emoji: '🕊️', category: 'Bible', minPlayers: 2, blurb: 'Draw Bible stories and objects. Your family guesses on their phones.',
    make: (c, m) => has(c.bible.sketch) ? makeSketch({ ...m, content: c.bible.sketch, bible: true, chains: c.bible.chains }) : null },
  { key: 'bible-timeline', name: 'Bible Timeline', emoji: '⏳', category: 'Bible', minPlayers: 1, blurb: 'Put Bible events in the order they happened. Sure of it? Lock it in!',
    make: (c, m) => has(c.bible.timeline) ? makeTimeline({ ...m, content: c.bible.timeline }) : null },
];

export const GAMES: GameInfo[] = ENTRIES.map(({ make: _m, ...info }) => info);

/** The game list for clients, with the packs each game can serve here. */
export function gameList(drafts: boolean): (GameInfo & { packs: string[] })[] {
  return GAMES.map(g => ({ ...g, packs: packsOf(g.key, { includeDrafts: drafts }) }));
}

/** A lobby question: free text, or a number (`num` is the largest answer the phone accepts). */
export interface LobbyQ { id: string; payload: string; num?: number }
const lobbyCache = new Map<boolean, LobbyQ[]>();
/** Lobby questions this room may ask: the free-text ones and the number ones (Guesstimate's room question). */
export function lobbyQuestions(drafts: boolean): LobbyQ[] {
  if (!lobbyCache.has(drafts)) {
    const c = loadContent({ includeDrafts: drafts });
    lobbyCache.set(drafts, [...c.lobby, ...c.lobbyNumbers.map(x => ({ id: x.id, payload: x.payload.ask, num: x.payload.max }))]);
  }
  return lobbyCache.get(drafts)!;
}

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
