// Hoot's lines: every line the owl says is a named slot. A real actor take drops in by file name,
// with no code change: save it as art/voice/<id>.wav (or .mp3), e.g. art/voice/owl_lobby_001.wav.
// Until a file exists, a stand-in text-to-speech voice reads the text (see hoot.ts).
// npm run art:manifest writes the whole script to art/VOICE_LINES.csv for the actor.

export interface HootLine { id: string; text: string; when: string }

const GAME_NAMES: Record<string, string> = {
  'party-kart': 'PartyKart', 'family-trivia': 'Family Trivia', 'mystery-box': 'Mystery Box', 'doodle-duel': 'Doodle Duel',
  'sketch-guess': 'Sketch and Guess', guesstimate: 'Guesstimate', 'bible-trivia': 'Bible Trivia',
  'finish-verse': 'Finish the Verse', 'who-said-it': 'Who Said It', 'spot-the-real-one': 'Spot the Real One', 'bible-sketch': 'Bible Sketch',
  'bible-timeline': 'Bible Timeline',
  // Most Likely To has no host voice (HANDOFF.md).
};

export const HOOT_LINES: HootLine[] = [
  { id: 'owl_lobby_001', text: 'Welcome to FamJam! Grab your phone and scan the code to join.', when: 'TV lobby, nobody has joined yet' },
  { id: 'owl_lobby_002', text: "We've got players! Pick a game when you're ready.", when: 'TV lobby, first player joins' },
  ...Object.entries(GAME_NAMES).map(([key, name]) => ({ id: `owl_intro_${key}_001`, text: `Let's play ${name}!`, when: `${name} intro` })),
  { id: 'owl_trivia_001', text: 'Pick a category on your phone!', when: 'Trivia: category vote' },
  { id: 'owl_trivia_002', text: 'Everyone has their own question. Check the screen!', when: 'Trivia: Kids, Teens and Adults get different questions' },
  { id: 'owl_trivia_003', text: 'Confidence Round! How sure are you about the final question?', when: 'Trivia: Confidence Round' },
  { id: 'owl_trivia_004', text: 'Who wrote this one? Know Your Family!', when: 'Trivia: Know Your Family question' },
  { id: 'owl_decoy_001', text: 'The answers are in. Which one is real?', when: 'Mystery Box / Spot the Real One: vote' },
  { id: 'owl_decoy_002', text: 'And the real answer is…', when: 'Mystery Box / Spot the Real One: the real answer is revealed' },
  { id: 'owl_decoy_003', text: 'Final round! Everything counts triple.', when: 'Mystery Box / Spot the Real One: final round starts' },
  { id: 'owl_final_001', text: 'We have a winner! Well played, everyone.', when: 'Final results' },
  { id: 'owl_final_002', text: 'What a team effort! Well played, everyone.', when: 'Final results with teams' },
];

/**
 * The announcer (same actor as Hoot, separate files): announcer_kart_001.wav etc., never owl_*.
 * Lines never name a player, so every one can be recorded.
 */
export const ANNOUNCER_LINES: HootLine[] = [
  { id: 'announcer_kart_001', text: 'Three, two, one, go!', when: 'PartyKart: the countdown starts' },
  { id: 'announcer_kart_002', text: 'Final lap!', when: 'PartyKart: the leader starts the final lap' },
  { id: 'announcer_kart_003', text: 'And we have a winner!', when: 'PartyKart: first kart crosses the line' },
  { id: 'announcer_kart_004', text: 'Race over! Great driving, everyone.', when: 'PartyKart: results' },
];

export const isAnnouncer = (id: string) => id.startsWith('announcer_');
export const lineText = (id: string) => [...HOOT_LINES, ...ANNOUNCER_LINES].find(l => l.id === id)?.text ?? null;

/**
 * Slot for Hoot reading a question or prompt aloud: owl_q_<content id with / as _>. Trivia reads
 * only the Kids question, and only when a Kids player is in the room; Teens/Adults questions stay
 * on screen with no voice (owner decision).
 */
export const questionLine = (contentId: string) => `owl_q_${contentId.replace(/\//g, '_')}`;

/** The actor's script: fixed lines, then one row per question or prompt Hoot reads. */
export function voiceScriptCsv(questions: { id: string; text: string; game: string }[]): string {
  const q = (v: string) => (/[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
  const rows = [
    ...HOOT_LINES.map(l => [l.id + '.wav', l.text, l.when]),
    ...ANNOUNCER_LINES.map(l => [l.id + '.wav', l.text, `Announcer. ${l.when}`]),
    ...questions.map(x => [questionLine(x.id) + '.wav', x.text, `${x.game}: read the question`]),
  ];
  return ['file,text,when', ...rows.map(r => r.map(q).join(','))].join('\n') + '\n';
}
