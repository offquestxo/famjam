// Ette's lines: every line the host says is a numbered slot (owner, Phase 6b).
//   ETTE-###   family games and the lobby          → art/voice/ette_###.wav
//   ETTEB-###  Bible games (Ette in his Bible outfit) → art/voice/ette_b###.wav
// A real actor take drops in by file name, with no code change. Until a file exists, a stand-in
// text-to-speech voice reads the text (see ette.ts). Code asks for a line by its key
// (`lineId('trivia.vote', gameKey)`), so a Bible game gets the ETTEB take of the same moment.
// npm run art:manifest writes the whole script to art/VOICE_LINES.csv for the actor, with the
// pre-Phase 6b file each line replaces.

export interface HostLine {
  /** Line ID in the actor's script, e.g. ETTE-001. */
  id: string;
  /** The moment in the game, shared by the family and Bible takes (e.g. 'trivia.vote'). */
  key: string;
  text: string;
  when: string;
  /** The stand-in file this line replaces (before Phase 6b), for the old-to-new table. */
  was?: string;
}

/**
 * The host and their voice pack. Today only Ette. A second host (Etty) gets her own entry here:
 * her own line IDs, file prefix and art slots. Nothing is built for her yet (owner, Phase 6b).
 */
export interface VoiceHost {
  id: string;
  name: string;
  /** Line ID prefixes: family games and lobby, Bible games. */
  family: string; bible: string;
  /** Audio file prefix: ette → ette_001.wav, ette_b001.wav, ette_q_<content>.wav. */
  file: string;
  /** Art slot prefix: ette.wave, ette.bible.wave. */
  art: string;
  lines: HostLine[];
}

/** Bible games: their lines come from the ETTEB set (Bible outfit). */
export const BIBLE_GAMES = new Set(['bible-trivia', 'finish-verse', 'who-said-it', 'spot-the-real-one', 'bible-sketch', 'bible-timeline']);

// Line IDs are fixed once given: a recorded take is named by its ID. New lines get the next free
// number at the end of their list; never renumber or reuse one. Most Likely To has no host voice.
const ETTE_FAMILY: HostLine[] = [
  { id: 'ETTE-001', key: 'lobby.empty', text: 'Welcome to Good Company & Ette! Grab your phone and scan the code to join.', when: 'TV lobby, nobody has joined yet', was: 'owl_lobby_001' },
  { id: 'ETTE-002', key: 'lobby.joined', text: 'We\'ve got players! Pick a game when you\'re ready.', when: 'TV lobby, first player joins', was: 'owl_lobby_002' },
  { id: 'ETTE-003', key: 'intro.party-kart', text: 'Let\'s play PartyKart!', when: 'PartyKart intro', was: 'owl_intro_party-kart_001' },
  { id: 'ETTE-004', key: 'intro.family-trivia', text: 'Let\'s play Family Trivia!', when: 'Family Trivia intro', was: 'owl_intro_family-trivia_001' },
  { id: 'ETTE-005', key: 'intro.mystery-box', text: 'Let\'s play Mystery Box!', when: 'Mystery Box intro', was: 'owl_intro_mystery-box_001' },
  { id: 'ETTE-006', key: 'intro.doodle-duel', text: 'Let\'s play Doodle Duel!', when: 'Doodle Duel intro', was: 'owl_intro_doodle-duel_001' },
  { id: 'ETTE-007', key: 'intro.sketch-guess', text: 'Let\'s play Sketch and Guess!', when: 'Sketch and Guess intro', was: 'owl_intro_sketch-guess_001' },
  { id: 'ETTE-008', key: 'intro.guesstimate', text: 'Let\'s play Guesstimate!', when: 'Guesstimate intro', was: 'owl_intro_guesstimate_001' },
  { id: 'ETTE-009', key: 'trivia.vote', text: 'Pick a category on your phone!', when: 'Trivia: category vote', was: 'owl_trivia_001' },
  { id: 'ETTE-010', key: 'trivia.tiered', text: 'Everyone has their own question. Check the screen!', when: 'Trivia: Kids, Teens and Adults get different questions', was: 'owl_trivia_002' },
  { id: 'ETTE-011', key: 'trivia.confidence', text: 'Confidence Round! How sure are you about the final question?', when: 'Trivia: Confidence Round', was: 'owl_trivia_003' },
  { id: 'ETTE-012', key: 'trivia.kyf', text: 'Who wrote this one? Know Your Family!', when: 'Trivia: Know Your Family question', was: 'owl_trivia_004' },
  { id: 'ETTE-013', key: 'decoy.vote', text: 'The answers are in. Which one is real?', when: 'Mystery Box / Spot the Real One: vote', was: 'owl_decoy_001' },
  { id: 'ETTE-014', key: 'decoy.real', text: 'And the real answer is…', when: 'Mystery Box / Spot the Real One: the real answer is revealed', was: 'owl_decoy_002' },
  { id: 'ETTE-015', key: 'decoy.final', text: 'Final round! Everything counts triple.', when: 'Mystery Box / Spot the Real One: final round starts', was: 'owl_decoy_003' },
  { id: 'ETTE-016', key: 'final.winner', text: 'We have a winner! Well played, everyone.', when: 'Final results', was: 'owl_final_001' },
  { id: 'ETTE-017', key: 'final.teams', text: 'What a team effort! Well played, everyone.', when: 'Final results with teams', was: 'owl_final_002' },
  // Phase 7b: Guesstimate (DRAFT wording for the owner).
  { id: 'ETTE-018', key: 'guess.range', text: 'Range round! Give a low and a high number. The tighter your range, the more points.', when: 'Guesstimate: range round starts' },
  { id: 'ETTE-019', key: 'guess.over', text: 'Careful now: don\'t go over! Get as close as you can without going above.', when: 'Guesstimate: don\'t go over round starts' },
  { id: 'ETTE-020', key: 'guess.room', text: 'This one is all about the people in this room!', when: 'Guesstimate: the question about the room (from lobby answers)' },
  { id: 'ETTE-021', key: 'guess.exact', text: 'Spot on! That is exactly right!', when: 'Guesstimate: someone guessed the exact answer' },
  { id: 'ETTE-022', key: 'guess.wild', text: 'Whoa! Somebody\'s guess was out of this world!', when: 'Guesstimate: a wild guess (over 5 times or under a fifth of the answer)' },
  { id: 'ETTE-023', key: 'guess.confidence', text: 'Confidence Round! How many points will you put on your final guess?', when: 'Guesstimate: Confidence Round' },
];
const ETTE_BIBLE: HostLine[] = [
  { id: 'ETTEB-001', key: 'intro.bible-trivia', text: 'Let\'s play Bible Trivia!', when: 'Bible Trivia intro', was: 'owl_intro_bible-trivia_001' },
  { id: 'ETTEB-002', key: 'intro.finish-verse', text: 'Let\'s play Finish the Verse!', when: 'Finish the Verse intro', was: 'owl_intro_finish-verse_001' },
  { id: 'ETTEB-003', key: 'intro.who-said-it', text: 'Let\'s play Who Said It!', when: 'Who Said It intro', was: 'owl_intro_who-said-it_001' },
  { id: 'ETTEB-004', key: 'intro.spot-the-real-one', text: 'Let\'s play Spot the Real One!', when: 'Spot the Real One intro', was: 'owl_intro_spot-the-real-one_001' },
  { id: 'ETTEB-005', key: 'intro.bible-sketch', text: 'Let\'s play Bible Sketch!', when: 'Bible Sketch intro', was: 'owl_intro_bible-sketch_001' },
  { id: 'ETTEB-006', key: 'intro.bible-timeline', text: 'Let\'s play Bible Timeline!', when: 'Bible Timeline intro', was: 'owl_intro_bible-timeline_001' },
  { id: 'ETTEB-007', key: 'trivia.vote', text: 'Pick a category on your phone!', when: 'Trivia: category vote (Bible games)', was: 'owl_trivia_001' },
  { id: 'ETTEB-008', key: 'trivia.tiered', text: 'Everyone has their own question. Check the screen!', when: 'Trivia: Kids, Teens and Adults get different questions (Bible games)', was: 'owl_trivia_002' },
  { id: 'ETTEB-009', key: 'trivia.confidence', text: 'Confidence Round! How sure are you about the final question?', when: 'Trivia: Confidence Round (Bible games)', was: 'owl_trivia_003' },
  { id: 'ETTEB-010', key: 'decoy.vote', text: 'The answers are in. Which one is real?', when: 'Mystery Box / Spot the Real One: vote (Bible games)', was: 'owl_decoy_001' },
  { id: 'ETTEB-011', key: 'decoy.real', text: 'And the real answer is…', when: 'Mystery Box / Spot the Real One: the real answer is revealed (Bible games)', was: 'owl_decoy_002' },
  { id: 'ETTEB-012', key: 'decoy.final', text: 'Final round! Everything counts triple.', when: 'Mystery Box / Spot the Real One: final round starts (Bible games)', was: 'owl_decoy_003' },
  { id: 'ETTEB-013', key: 'final.winner', text: 'We have a winner! Well played, everyone.', when: 'Final results (Bible games)', was: 'owl_final_001' },
  { id: 'ETTEB-014', key: 'final.teams', text: 'What a team effort! Well played, everyone.', when: 'Final results with teams (Bible games)', was: 'owl_final_002' },
  // Who Said It? (Phase 7d, DRAFT wording for the owner).
  { id: 'ETTEB-015', key: 'ws.quote', text: 'Here\'s a name. Which of these did they say?', when: 'Who Said It: speaker to quote round' },
  { id: 'ETTEB-016', key: 'ws.tf', text: 'True or false: did they really say that?', when: 'Who Said It: true or false round' },
  { id: 'ETTEB-017', key: 'ws.odd', text: 'Three of these have the same speaker. Find the one that doesn\'t belong!', when: 'Who Said It: odd one out round' },
  { id: 'ETTEB-018', key: 'ws.whom', text: 'This time, tell me who it was said to!', when: 'Who Said It: said to whom round' },
  { id: 'ETTEB-019', key: 'ws.clue', text: 'Clue round! The sooner you know who is talking, the more points you get.', when: 'Who Said It: clue round' },
  { id: 'ETTEB-020', key: 'ws.whomBonus', text: 'Got it right? Pick who it was said to for a bonus!', when: 'Who Said It: first round, the to-whom bonus' },
  // Bible Timeline (Phase 7e, DRAFT wording for the owner).
  { id: 'ETTEB-021', key: 'tl.story', text: 'One story, start to finish. What happened first?', when: 'Bible Timeline: within one story' },
  { id: 'ETTEB-022', key: 'tl.life', text: 'Follow one life from beginning to end. Put it in order!', when: 'Bible Timeline: one person\'s life' },
  { id: 'ETTEB-023', key: 'tl.bible', text: 'Now across the whole Bible! Which came first?', when: 'Bible Timeline: across the whole Bible' },
  { id: 'ETTEB-024', key: 'tl.books', text: 'Books of the Bible! Put them in the order they appear.', when: 'Bible Timeline: order of books' },
  { id: 'ETTEB-025', key: 'tl.grand', text: 'The Grand Timeline! More cards, and every point counts double.', when: 'Bible Timeline: Grand Timeline finale' },
];

export const HOSTS: Record<string, VoiceHost> = {
  ette: { id: 'ette', name: 'Ette', family: 'ETTE', bible: 'ETTEB', file: 'ette', art: 'ette', lines: [...ETTE_FAMILY, ...ETTE_BIBLE] },
};

/** The host on the TV. A host setting can switch it once a second host exists. */
let current: VoiceHost = HOSTS.ette;
export const activeHost = () => current;
export function setHost(id: string) { current = HOSTS[id] ?? HOSTS.ette; }

/** Ette's fixed lines (family then Bible). */
export const ETTE_LINES: HostLine[] = HOSTS.ette.lines;

/**
 * The announcer (same actor as Ette, separate files): announcer_kart_001.wav etc.
 * Lines never name a player, so every one can be recorded.
 */
export const ANNOUNCER_LINES: HostLine[] = [
  { id: 'announcer_kart_001', key: 'kart.go', text: 'Three, two, one, go!', when: 'PartyKart: the countdown starts' },
  { id: 'announcer_kart_002', key: 'kart.lap', text: 'Final lap!', when: 'PartyKart: the leader starts the final lap' },
  { id: 'announcer_kart_003', key: 'kart.win', text: 'And we have a winner!', when: 'PartyKart: first kart crosses the line' },
  { id: 'announcer_kart_004', key: 'kart.over', text: 'Race over! Great driving, everyone.', when: 'PartyKart: results' },
  // Phase 8b (owner approved, stand-in voice until recorded).
  { id: 'announcer_kart_005', key: 'kart.balloons', text: 'Two balloons left!', when: 'PartyKart Balloon Pop: the first balloon pops' },
  { id: 'announcer_kart_006', key: 'kart.lastStanding', text: 'Last kart standing!', when: 'PartyKart Balloon Pop: one kart left' },
  { id: 'announcer_kart_007', key: 'kart.coins30', text: 'Thirty seconds of coins left!', when: 'PartyKart Coin rush: 30 seconds to go' },
];

export const isAnnouncer = (id: string) => id.startsWith('announcer_');

/** The line ID for a moment: the Bible take in Bible games when there is one, else the family take. */
export function lineId(key: string, gameKey?: string | null, h: VoiceHost = current): string {
  const bible = !!gameKey && BIBLE_GAMES.has(gameKey);
  const pick = (p: string) => h.lines.find(l => l.key === key && l.id.startsWith(p + '-'));
  const l = (bible && pick(h.bible)) || pick(h.family);
  if (!l) throw new Error(`No ${h.name} line for ${key}`);
  return l.id;
}

/** The audio slot (file name without extension) for a line ID: ETTE-001 → ette_001, ETTEB-001 → ette_b001. */
export function lineFile(id: string, h: VoiceHost = current): string {
  if (id.startsWith(h.bible + '-')) return `${h.file}_b${id.slice(h.bible.length + 1)}`;
  if (id.startsWith(h.family + '-')) return `${h.file}_${id.slice(h.family.length + 1)}`;
  return id; // announcer, question and live slots are already file names
}

export const lineText = (id: string) => [...current.lines, ...ANNOUNCER_LINES].find(l => l.id === id)?.text ?? null;

/**
 * Slot for Ette reading a question or prompt aloud: ette_q_<content id with / as _>. Trivia reads
 * only the Kids question, and only when a Kids player is in the room; Teens/Adults questions stay
 * on screen with no voice (owner decision). Bible content ids start with the Bible game's key.
 */
export const questionLine = (contentId: string, h: VoiceHost = current) => `${h.file}_q_${contentId.replace(/\//g, '_')}`;

/** Players' own words (Doodle captions, decoys at the reveal): never recorded, always the stand-in voice. */
export const liveLine = (h: VoiceHost = current) => `${h.file}_live`;

/** The actor's script: fixed lines, then one row per question or prompt Ette reads. */
export function voiceScriptCsv(questions: { id: string; text: string; game: string; note?: string }[], h: VoiceHost = current): string {
  const q = (v: string) => (/[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
  const rows = [
    ...h.lines.map(l => [lineFile(l.id, h) + '.wav', l.id, l.text, l.when, l.was ? l.was + '.wav' : '']),
    ...ANNOUNCER_LINES.map(l => [l.id + '.wav', l.id, l.text, `Announcer. ${l.when}`, '']),
    ...questions.map(x => {
      const f = questionLine(x.id, h);
      return [f + '.wav', f, x.text, `${x.game}: read the question${BIBLE_GAMES.has(x.game) ? ' (Bible outfit)' : ''}${x.note ? '. ' + x.note : ''}`, `owl_q_${x.id.replace(/\//g, '_')}.wav`];
    }),
  ];
  return ['file,line id,text,when,replaces (before Phase 6b)', ...rows.map(r => r.map(q).join(','))].join('\n') + '\n';
}
