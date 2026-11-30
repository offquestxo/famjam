const makeQuiz = require('./quiz');
const makeBluff = require('./bluff');
const makeDoodle = require('./doodle');
const makeSketch = require('./sketch');
const makeTimeline = require('./timeline');
const makeMostLikely = require('./mostlikely');
const makeGuesstimate = require('./guesstimate');
const makeKart = require('./kart');
const fam = require('../content/family');
const bible = require('../content/bible');

// To add a game: add an entry here, reusing an engine with new content.
const GAMES = [
  { key: 'party-kart', name: 'PartyKart', emoji: '🏎️', category: 'Family', minPlayers: 1, blurb: 'Your phone is the controller. 3 laps, boost pads, banana peels. First to the flag wins!', make: makeKart, cfg: { laps: 3 } },
  { key: 'family-trivia', name: 'Family Trivia', emoji: '🧠', category: 'Family', minPlayers: 1, blurb: 'Everyone gets questions for their age: Kids, Teens, and Adults compete fairly.', make: makeQuiz, cfg: { tiered: true, rounds: 8, content: fam.trivia } },
  { key: 'mystery-box', name: 'Mystery Box', emoji: '📦', category: 'Family', minPlayers: 2, blurb: 'Write a fake answer to a weird-but-true fact. Fool your family, find the truth.', make: makeBluff, cfg: { rounds: 5, content: fam.bluff } },
  { key: 'doodle-duel', name: 'Doodle Duel', emoji: '🎨', category: 'Family', minPlayers: 2, blurb: 'Everyone draws the same silly prompt on their phone. Vote for the best one.', make: makeDoodle, cfg: { rounds: 3, content: fam.doodle } },
  { key: 'sketch-guess', name: 'Sketch & Guess', emoji: '✏️', category: 'Family', minPlayers: 2, blurb: 'One player draws live on the TV. Everyone else races to guess the word.', make: makeSketch, cfg: { content: fam.sketch } },
  { key: 'most-likely', name: 'Most Likely To', emoji: '👉', category: 'Family', minPlayers: 2, blurb: 'Who\'s most likely to… ? Vote with the majority to score.', make: makeMostLikely, cfg: { rounds: 8, content: fam.mostLikely } },
  { key: 'guesstimate', name: 'Guesstimate', emoji: '🔢', category: 'Family', minPlayers: 1, blurb: 'Nobody knows the exact number. Closest guess wins!', make: makeGuesstimate, cfg: { rounds: 7, content: fam.guesstimate } },
  { key: 'bible-trivia', name: 'Bible Trivia', emoji: '📖', category: 'Bible', minPlayers: 1, blurb: 'Bible questions matched to each player\'s age, from Sunday school to scholar.', make: makeQuiz, cfg: { tiered: true, rounds: 8, content: bible.trivia } },
  { key: 'finish-verse', name: 'Finish the Verse', emoji: '📜', category: 'Bible', minPlayers: 1, blurb: 'We start the verse, you finish it. How well do you know your KJV?', make: makeQuiz, cfg: { rounds: 8, time: 20000, content: bible.verses } },
  { key: 'who-said-it', name: 'Who Said It?', emoji: '🗣️', category: 'Bible', minPlayers: 1, blurb: 'Famous Bible quotes. Pick who said them.', make: makeQuiz, cfg: { rounds: 8, time: 20000, content: bible.whoSaid } },
  { key: 'bible-bluff', name: 'Bible Bluff', emoji: '🐑', category: 'Bible', minPlayers: 2, blurb: 'Real (and weird) Bible details with a blank. Write a fake, then find the truth.', make: makeBluff, cfg: { rounds: 5, content: bible.bluff } },
  { key: 'bible-sketch', name: 'Bible Sketch', emoji: '🕊️', category: 'Bible', minPlayers: 2, blurb: 'Draw Bible stories and objects. Your family guesses on their phones.', make: makeSketch, cfg: { content: bible.sketch } },
  { key: 'bible-timeline', name: 'Bible Timeline', emoji: '⏳', category: 'Bible', minPlayers: 1, blurb: 'Put four Bible events in the order they happened.', make: makeTimeline, cfg: { rounds: 5, content: bible.timeline } },
];

function createGame(key, api) {
  const g = GAMES.find(x => x.key === key);
  return g.make({ ...g.cfg, name: g.name, emoji: g.emoji, blurb: g.blurb })(api);
}

module.exports = { GAMES, createGame };
