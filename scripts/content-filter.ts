// Content-filter pass (owner, Phase 5b): scans every sample item (word lists, prompts, facts,
// lobby questions) and every voice line, and writes content/FILTER_REPORT.md listing what it
// flags, why, and a suggested rewrite. FLAG ONLY: it never edits or deletes content; the owner
// approves each fix. Published Bible text (verse/quote fields, Finish the Verse and Who Said It
// quotations) is not scanned: it stays exactly as published.
//
// Drawing content (owner, Phase 6): word lists, Doodle prompts and twists, sticker names and frame
// briefs also get the drawing rules (scope 'drawing'); stickers and frames get the art rules (scope 'art').
//
// Run: npm run content:filter
import { writeFileSync, mkdirSync } from 'node:fs';
import { LIBRARY } from '../packages/content/src/index.ts';
import { HOOT_LINES, ANNOUNCER_LINES } from '../packages/ui/src/voice/lines.ts';
import { STICKERS, MANIFEST } from '../packages/ui/src/art/manifest.ts';
import { TWIST_TEXT } from '../packages/engine/src/games/doodle.ts';

type Scope = 'all' | 'family' | 'bible' | 'drawing' | 'art';
interface Rule { cat: string; re: RegExp; scope: Scope; sev: 'Review' | 'Check' }

// Categories for a family + faith audience. "Review" = likely needs a change; "Check" = the owner's call.
const RULES: Rule[] = [
  { cat: 'Lying language', re: /\b(lie|lies|liar|lying|bluff\w*|fool(ed|s)?)\b/i, scope: 'all', sev: 'Review' },
  { cat: 'Gambling or money focus', re: /\b(lottery|casino|bet|betting|wager|millionaire|million dollars)\b/i, scope: 'all', sev: 'Review' },
  { cat: 'Blood donation / transfusion', re: /\b(blood type|donor|transfusion)\b/i, scope: 'all', sev: 'Review' },
  { cat: 'Politics or national symbols', re: /\b(president|election|vote for|flag|anthem|pledge)\b/i, scope: 'family', sev: 'Check' },
  { cat: 'Holidays and birthdays', re: /\b(birthday|christmas|jingle bells|easter|halloween|valentine)\b/i, scope: 'all', sev: 'Check' },
  { cat: 'Magic, myth or spirits', re: /\b(unicorn|dragon|mermaid|monster|zombie|ghost|witch|wizard|magic|spell|alien|lucky?|fortune)\b/i, scope: 'all', sev: 'Check' },
  { cat: 'Scary for little kids', re: /\b(scar(y|iest|ed)|apocalypse|nightmare)\b/i, scope: 'all', sev: 'Check' },
  { cat: 'Death, burial or violence', re: /\b(ashes|buried|tombs?|kill(ed|s)?|stoned|pirate|shooters?|weapon)\b/i, scope: 'family', sev: 'Check' },
  { cat: 'Violence wording', re: /\b(kill(ed|s)?|stoned)\b/i, scope: 'bible', sev: 'Check' },
  { cat: 'Gossip or getting out of trouble', re: /\b(gossip|way out of trouble)\b/i, scope: 'all', sev: 'Check' },
  { cat: 'Crude or potty word', re: /\b(poop|butt|ass)\b/i, scope: 'all', sev: 'Check' },
  { cat: 'Brand name', re: /\b(pringles|iphone|lego|disney|coca-?cola)\b/i, scope: 'all', sev: 'Check' },
  // Drawing content (owner, Phase 6).
  { cat: 'Divine name as a drawing word', re: /\{DIVINE_NAME\}|\b(god|jehovah|yahweh|jah|lord|almighty|most high|elohim|adonai)\b/i, scope: 'drawing', sev: 'Review' },
  { cat: 'Drawing: spirits or magic', re: /\b(spirits?|demons?|devil|satan|fair(y|ies)|ogres?|trolls?|sorcer\w*|enchant\w*|potions?|curse[sd]?|genie)\b/i, scope: 'drawing', sev: 'Review' },
  { cat: 'Drawing: horror', re: /\b(horror|haunted|skeletons?|skulls?|vampires?|mumm(y|ies)|creepy|blood(y)?|graves?|coffins?|tombs?)\b/i, scope: 'drawing', sev: 'Check' },
  { cat: 'Drawing: violence', re: /\b(swords?|guns?|weapons?|fight\w*|battles?|war|bombs?|knife|knives|kill\w*|slings?|spears?|arrows?|cannons?|thorns)\b/i, scope: 'drawing', sev: 'Check' },
  { cat: 'Drawing: birthdays, holidays or celebrations', re: /\b(birthday|part(y|ies)|holidays?|christmas|easter|halloween|valentine|celebrat\w*|parade|fireworks|wedding|anniversary|candles?|confetti|presents?|gifts?)\b/i, scope: 'drawing', sev: 'Review' },
  { cat: 'Drawing: Christmas-linked scene', re: /\b(manger|wise men|magi|nativity|star of bethlehem)\b/i, scope: 'drawing', sev: 'Check' },
  { cat: 'Drawing: angel (no halos, harps or cherubs)', re: /\bangels?\b/i, scope: 'drawing', sev: 'Check' },
  { cat: 'Art: halos, crosses, stained glass, harp/cherub angels', re: /\b(halos?|cross(es)?|crucifix|stained[- ]glass|harps?|cherubs?|cherubim|angel wings)\b/i, scope: 'art', sev: 'Review' },
  { cat: 'Wording that differs by tradition', re: /\b(protestant|catholic|holy week|last supper|crucifixion|on the cross|saint)\b/i, scope: 'bible', sev: 'Check' },
];

// Suggested rewrites, keyed by the exact flagged text. Suggestions only: nothing here is applied.
const REWRITE: Record<string, string> = {
  // Family: Doodle Duel prompts
  'A cat that just won the lottery': 'A cat that just found buried treasure',
  'The family pet running for president': 'The family pet running a bakery',
  'A dinosaur at a birthday party': 'A dinosaur at a picnic',
  'The scariest vegetable': 'The grumpiest vegetable',
  'Monday morning as a monster': 'Monday morning as a grumpy storm cloud',
  'An alien trying pancakes for the first time': 'A koala trying pancakes for the first time',
  // Family: Sketch & Guess words
  'birthday cake': 'layer cake (alt: cake)',
  'dragon': 'dinosaur',
  'mermaid': 'seahorse',
  'pirate': 'sailor',
  // Most Likely To (Classic)
  'Most likely to survive a zombie apocalypse': 'Most likely to survive a week camping in the woods',
  "Most likely to forget someone's birthday": 'Most likely to forget where they parked',
  'Most likely to talk their way out of trouble': 'Most likely to talk to anyone, anywhere',
  'Most likely to know all the gossip': 'Most likely to know all the family news first',
  'Most likely to become a millionaire': 'Most likely to invent something everyone uses',
  // Lobby questions
  "What's the best birthday present you ever got?": "What's the best present you ever got?",
  'What would you buy with a million dollars?': 'What would you do with a free Saturday and no chores?',
  // Family Trivia
  'Which blood type is known as the universal donor?': 'Which part of your body has the smallest bone? a: The ear; w: The toe, The nose, The finger',
  'Happy Birthday': 'Same question, non-holiday tune: a: Row Your Boat; w: Old MacDonald, If You\'re Happy and You Know It, The Wheels on the Bus',
  "Which country's flag is this?": 'Which country has this shape? (map outline) a: Canada; w: Peru, Austria, Denmark',
  // Guesstimate
  'How many stripes are on the U.S. flag?': 'How many floors does the Empire State Building have? (102)',
  'In what year was the first iPhone released?': 'In what year did the Wright brothers first fly? (1903)',
  // Mystery Box
  'unicorn': 'Swap the prompt: A group of owls is called a ____. a: parliament; decoys: council, hoot, library; why: People thought owls looked wise, so a group got a wise-sounding name.',
  'The inventor of the Pringles can had some of his ashes buried in a ____.': 'The first item ever scanned with a barcode at a checkout was a pack of ____. a: chewing gum; decoys: batteries, cornflakes, pencils; why: In 1974 a pack of gum was the first thing scanned at a store checkout.',
  'Wombat poop is shaped like ____.': 'Wombat droppings are shaped like ____.',
  'Wombats leave cube-shaped droppings, and scientists still study how their guts shape them.': '(fine once the prompt says "droppings")',
  'Honey found in ancient Egyptian tombs was still ____.': 'Honey found by archaeologists in ancient Egypt was still ____.',
  'Knocker-uppers used long sticks or pea shooters to tap on upstairs windows.': 'Knocker-uppers used long poles to tap on upstairs windows.',
  // Bible
  'How many books are in the Protestant Bible?': 'How many books are in the Bible? (66)',
  'Samson killed a thousand Philistines using the jawbone of a ____.': 'Samson struck down a thousand Philistines using the jawbone of a ____.',
  'Stephen is stoned': 'Stephen is martyred',
  'Holy Week': "Jesus' last week",
  'The Last Supper': "The Lord's Evening Meal (or: Jesus' last meal with the apostles)",
  'The Crucifixion': 'Jesus is put to death',
  'The thief on the cross': 'The criminal hanging beside Jesus',
  'ass': 'Accepted answer only, never shown on screen (KJV word). Keep, or drop from the accepted answers',
  'Jingle Bells': '(goes with the Happy Birthday row: a non-holiday tune and options)',
  'The unicorn has stood for Scotland in its royal coat of arms for hundreds of years.': '(goes with the unicorn row: the swapped prompt has its own why)',
  'loch ness monster': '(goes away with the Scotland prompt rewrite)',
  'Who was the 16th president of the United States?': 'Keep (a history fact, not politics)',
  // Bible Sketch words (drawing rules, Phase 6)
  'manger': "Owner call: Luke 2, but a nativity picture. Swap idea: Joseph's coat",
  'crown of thorns': 'Owner call: part of the execution account. Swap idea: fishing net',
  'sling': "Keep (David's sling is the account), or swap idea: shepherd's staff",
  'angel': 'Keep as a word (no angel sticker exists), or swap idea: Jacob\'s well',
  'wise men': 'Owner call: tied to Christmas pictures. Swap idea: Daniel in the lions\' pit',
  'three wise men': '(goes with the wise men row)',
  'magi': '(goes with the wise men row)',
  'empty tomb': 'Keep (resurrection account), or swap idea: fishing net full of fish',
  'tomb': '(goes with the empty tomb row)',
  'What was the weirdest thing you were scared of as a kid?': 'Keep, or: What was the weirdest thing that confused you as a kid?',
};

interface Hit { game: string; id: string; field: string; text: string; cat: string; sev: string; match: string }
const hits: Hit[] = [];
let scanned = 0;

// Published text, never scanned or rewritten.
const SKIP_KEYS = new Set(['verse', 'quote', 'ref']);
const QUOTED_GAMES = new Set(['finish-verse', 'who-said-it']);

function strings(v: unknown, path: string, out: [string, string][]) {
  if (typeof v === 'string') out.push([path, v]);
  else if (Array.isArray(v)) v.forEach((x, i) => strings(x, `${path}[${i}]`, out));
  else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) if (!SKIP_KEYS.has(k)) strings(x, path ? `${path}.${k}` : k, out);
}

function check(scope: Scope | Scope[], game: string, id: string, field: string, text: string) {
  const scopes = ([] as Scope[]).concat(scope);
  for (const r of RULES) {
    if (r.scope !== 'all' && !scopes.includes(r.scope)) continue;
    const m = text.match(r.re);
    if (m) hits.push({ game, id, field, text, cat: r.cat, sev: r.sev, match: m[0] });
  }
}

const DRAWING = new Set(['doodle', 'sketch', 'bibleSketch', 'bibleChains']);
const BIBLE = new Set(['bibleTrivia', 'verses', 'whoSaid', 'spotReal', 'bibleSketch', 'bibleTimeline', 'memoryVerses']);
for (const [key, items] of Object.entries(LIBRARY)) {
  for (const it of items as { id: string; game: string; payload: unknown }[]) {
    scanned++;
    const out: [string, string][] = [];
    strings(it.payload, '', out);
    for (const [field, text] of out) {
      // The quotation (q) is published text; so is Finish the Verse's ending (a). Who Said It's answers are names we wrote.
      if (QUOTED_GAMES.has(it.game) && (field === 'q' || (field === 'a' && it.game === 'finish-verse'))) continue;
      const side: Scope = BIBLE.has(key) ? 'bible' : 'family';
      check(DRAWING.has(key) ? [side, 'drawing'] : side, it.game, it.id, field || 'text', text);
    }
  }
}
for (const l of [...HOOT_LINES, ...ANNOUNCER_LINES]) { scanned++; check('family', 'voice', l.id, 'line', l.text); }
// Drawing kit and frames. Sticker briefs say what to leave out, so only the names are scanned.
for (const [set, list] of Object.entries(STICKERS)) for (const st of list) { scanned++; check([set as Scope, 'drawing', 'art'], 'sticker', st.key, 'name', st.name); }
for (const sl of MANIFEST.filter(m => m.key.startsWith('frame.'))) { scanned++; check(['art', 'drawing'], 'frame', sl.key, 'brief', sl.brief); }
for (const [k, t] of Object.entries(TWIST_TEXT)) { scanned++; check(['family', 'drawing'], 'doodle-duel twist', k, 'text', t); }

const esc = (s: string) => s.replace(/\|/g, '\\|').replace(/\n/g, ' ');
const own = (h: Hit) => REWRITE[h.text] ?? REWRITE[h.match.toLowerCase()];
// A flagged answer or reveal line on an item whose question already has a rewrite goes with it.
const suggest = (h: Hit) => own(h)
  ?? (hits.some(o => o.id === h.id && o !== h && o.field === 'q' && REWRITE[o.text]) ? '(covered by the rewrite of this item\'s question)' : '(no suggestion: owner call)');
const review = hits.filter(h => h.sev === 'Review'), checks = hits.filter(h => h.sev === 'Check');
const table = (list: Hit[]) => list.length
  ? ['| Game | Item | Field | Text | Why | Suggested rewrite |', '|---|---|---|---|---|---|',
     ...list.map(h => `| ${h.game} | \`${h.id}\` | ${h.field} | ${esc(h.text)} | ${h.cat} ("${h.match}") | ${esc(suggest(h))} |`)].join('\n')
  : '_None._';

const SCOPE_TEXT: Record<Scope, string> = { all: 'all content', family: 'family content', bible: 'Bible content',
  drawing: 'drawing content: sketch words, Doodle prompts and twists, sticker names, frames', art: 'stickers and frames' };
const md = `# Content-filter report

Generated by \`npm run content:filter\`. **Flag only: nothing has been changed or deleted.** Each fix
waits for the owner's approval. Published Bible text (verse quotes, Finish the Verse and Who Said It
quotations) is not scanned and stays exactly as published.

Scanned ${scanned} items (sample content, ${HOOT_LINES.length + ANNOUNCER_LINES.length} voice lines, the drawing kit's stickers, frames and Doodle twists). Flagged ${hits.length}: ${review.length} to review, ${checks.length} to check.

- **Review**: likely needs a change for a family + faith audience.
- **Check**: the owner's call; many are fine to keep.

## Review (${review.length})

${table(review)}

## Check (${checks.length})

${table(checks)}

## Categories

${RULES.map(r => `- **${r.cat}** (${r.sev}, ${SCOPE_TEXT[r.scope]}): \`${r.re.source}\``).join('\n')}
`;

mkdirSync('content', { recursive: true });
writeFileSync('content/FILTER_REPORT.md', md);
console.log(`Wrote content/FILTER_REPORT.md: ${scanned} scanned, ${hits.length} flagged (${review.length} review, ${checks.length} check).`);
const missing = hits.filter(h => suggest(h).startsWith('(no suggestion'));
if (missing.length) console.log('No suggestion yet for:', missing.map(h => `${h.id} "${h.text}"`).join('; '));
