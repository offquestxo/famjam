// Bible Timeline: DRAFT sample sets (Phase 7e), every one for the owner's approval.
//
// Events are listed in the order they happened (the answer). Only clear-cut orders: each set stays
// inside one book or a sequence nobody disputes. Order only: players never see dates. `era` places an
// event on the big-picture timeline that grows across rounds (ERAS below); the order of books has none.
// The emoji stands in for the card art (slot bible.timeline.<content-id>.<n>, n from 1).
//
// kind: story (within one story), life (one person's life), bible (across the whole Bible),
// books (order of books, the usual 66-book order as printed in ASV, WEB and KJV), grand (8 events, the finale).
// Packs: old-testament, new-testament, whole-bible.

export const ERAS = [
  ['creation', 'Beginnings'], ['patriarchs', 'Abraham’s family'], ['exodus', 'Out of Egypt'], ['judges', 'Judges'],
  ['kings', 'Kings'], ['exile', 'Exile & return'], ['jesus', 'Jesus'], ['church', 'First Christians'],
] as const;
export type Era = typeof ERAS[number][0];
export type TimelineKind = 'story' | 'life' | 'bible' | 'books' | 'grand';
/** [text, reference, era, emoji]. */
export type Ev = [string, string, Era | null, string];
export interface TimelineSample { title: string; kind: TimelineKind; events: Ev[] }

export const oldTestament: TimelineSample[] = [
  { title: 'Noah and the flood', kind: 'story', events: [
    ['God tells Noah to build an ark', 'Genesis 6:14', 'creation', '🛠️'],
    ['The animals go into the ark', 'Genesis 7:8-9', 'creation', '🦒'],
    ['Rain falls for forty days', 'Genesis 7:12', 'creation', '🌧️'],
    ['Noah sends out a dove', 'Genesis 8:8', 'creation', '🕊️'],
    ['A rainbow appears in the clouds', 'Genesis 9:13', 'creation', '🌈'],
  ] },
  { title: 'Out of Egypt', kind: 'story', events: [
    ['Baby Moses is hidden in a basket', 'Exodus 2:3', 'exodus', '🧺'],
    ['Moses sees a burning bush', 'Exodus 3:2', 'exodus', '🔥'],
    ['Ten plagues strike Egypt', 'Exodus 7–11', 'exodus', '🐸'],
    ['Israel crosses the Red Sea', 'Exodus 14:21-22', 'exodus', '🌊'],
    ['God gives the Ten Commandments', 'Exodus 20:1-17', 'exodus', '📜'],
  ] },
  { title: 'The walls of Jericho', kind: 'story', events: [
    ['Two spies hide at Rahab’s house', 'Joshua 2:1', 'exodus', '🏠'],
    ['The people cross the Jordan River', 'Joshua 3:17', 'exodus', '🏞️'],
    ['They march around the city for six days', 'Joshua 6:14', 'exodus', '🚶'],
    ['On the seventh day they march around seven times', 'Joshua 6:15', 'exodus', '7️⃣'],
    ['The walls fall down', 'Joshua 6:20', 'exodus', '🧱'],
  ] },
  { title: 'David and Goliath', kind: 'story', events: [
    ['Goliath challenges Israel’s army', '1 Samuel 17:10', 'kings', '🗡️'],
    ['David brings food to his brothers', '1 Samuel 17:17-18', 'kings', '🧺'],
    ['David tells Saul he will fight', '1 Samuel 17:32', 'kings', '🗣️'],
    ['David picks five smooth stones', '1 Samuel 17:40', 'kings', '🪨'],
    ['Goliath falls', '1 Samuel 17:49', 'kings', '💥'],
  ] },
  { title: 'Daniel and the lions', kind: 'story', events: [
    ['King Darius signs a new law', 'Daniel 6:9', 'exile', '📜'],
    ['Daniel prays at his open window', 'Daniel 6:10', 'exile', '🙏'],
    ['Daniel is put in the lions’ den', 'Daniel 6:16', 'exile', '🦁'],
    ['The lions’ mouths are shut', 'Daniel 6:22', 'exile', '🤐'],
    ['The king finds Daniel safe', 'Daniel 6:23', 'exile', '😀'],
  ] },
  { title: 'Abraham’s life', kind: 'life', events: [
    ['God tells Abram to leave his home', 'Genesis 12:1', 'patriarchs', '🧳'],
    ['God promises children like the stars', 'Genesis 15:5', 'patriarchs', '✨'],
    ['Three visitors come to Abraham’s tent', 'Genesis 18:2', 'patriarchs', '⛺'],
    ['Isaac is born', 'Genesis 21:2', 'patriarchs', '👶'],
    ['Abraham takes Isaac up the mountain', 'Genesis 22:2', 'patriarchs', '⛰️'],
  ] },
  { title: 'Joseph’s life', kind: 'life', events: [
    ['Joseph gets a special coat', 'Genesis 37:3', 'patriarchs', '🧥'],
    ['His brothers sell him to traders', 'Genesis 37:28', 'patriarchs', '💰'],
    ['Joseph is put in prison', 'Genesis 39:20', 'patriarchs', '⛓️'],
    ['Joseph explains Pharaoh’s dreams', 'Genesis 41:25', 'patriarchs', '💭'],
    ['Joseph forgives his brothers', 'Genesis 45:4-5', 'patriarchs', '🤗'],
  ] },
  { title: 'David’s life', kind: 'life', events: [
    ['David looks after his father’s sheep', '1 Samuel 16:11', 'kings', '🐑'],
    ['Samuel anoints David', '1 Samuel 16:13', 'kings', '🫗'],
    ['David defeats Goliath', '1 Samuel 17:50', 'kings', '🪨'],
    ['David becomes king', '2 Samuel 5:3', 'kings', '👑'],
    ['David brings the ark to Jerusalem', '2 Samuel 6:15', 'kings', '📦'],
  ] },
  { title: 'The first five books', kind: 'books', events: [
    ['Genesis', '', null, '📖'], ['Exodus', '', null, '📖'], ['Leviticus', '', null, '📖'], ['Numbers', '', null, '📖'], ['Deuteronomy', '', null, '📖'],
  ] },
  { title: 'History books', kind: 'books', events: [
    ['Joshua', '', null, '📖'], ['Judges', '', null, '📖'], ['Ruth', '', null, '📖'], ['1 Samuel', '', null, '📖'], ['1 Kings', '', null, '📖'],
  ] },
  { title: 'Poetry and prophets', kind: 'books', events: [
    ['Psalms', '', null, '📖'], ['Proverbs', '', null, '📖'], ['Ecclesiastes', '', null, '📖'], ['Isaiah', '', null, '📖'], ['Jeremiah', '', null, '📖'],
  ] },
];

export const newTestament: TimelineSample[] = [
  { title: 'Jesus is born', kind: 'story', events: [
    ['The angel Gabriel visits Mary', 'Luke 1:26-27', 'jesus', '✉️'],
    ['Mary and Joseph travel to Bethlehem', 'Luke 2:4-5', 'jesus', '🫏'],
    ['Jesus is laid in a manger', 'Luke 2:7', 'jesus', '👶'],
    ['Angels tell the shepherds', 'Luke 2:8-11', 'jesus', '🐑'],
    ['Simeon holds baby Jesus in the temple', 'Luke 2:27-28', 'jesus', '🕍'],
  ] },
  { title: 'Feeding five thousand', kind: 'story', events: [
    ['A boy has five loaves and two fish', 'John 6:9', 'jesus', '🐟'],
    ['Jesus tells the people to sit down', 'John 6:10', 'jesus', '🌿'],
    ['Jesus gives thanks', 'John 6:11', 'jesus', '🙏'],
    ['Everyone eats as much as they want', 'John 6:11-12', 'jesus', '😋'],
    ['Twelve baskets of leftovers', 'John 6:13', 'jesus', '🧺'],
  ] },
  { title: 'Shipwrecked', kind: 'story', events: [
    ['Paul sails for Rome as a prisoner', 'Acts 27:1', 'church', '⛵'],
    ['A great storm hits the ship', 'Acts 27:14', 'church', '🌪️'],
    ['An angel tells Paul everyone will live', 'Acts 27:23-24', 'church', '💬'],
    ['The ship runs aground', 'Acts 27:41', 'church', '💥'],
    ['A snake bites Paul’s hand on Malta', 'Acts 28:3', 'church', '🐍'],
  ] },
  { title: 'Jesus’ life', kind: 'life', events: [
    ['Jesus is born in Bethlehem', 'Luke 2:7', 'jesus', '👶'],
    ['Jesus, age twelve, stays at the temple', 'Luke 2:42-46', 'jesus', '🕍'],
    ['Jesus is baptized', 'Matthew 3:16', 'jesus', '💧'],
    ['Jesus rides into Jerusalem on a donkey', 'Matthew 21:7', 'jesus', '🌿'],
    ['Jesus rises from the dead', 'Matthew 28:6', 'jesus', '🌅'],
  ] },
  { title: 'Peter’s life', kind: 'life', events: [
    ['Jesus calls Peter to follow him', 'Matthew 4:18-19', 'jesus', '🎣'],
    ['Peter walks on the water', 'Matthew 14:29', 'jesus', '🌊'],
    ['Peter says Jesus is the Christ', 'Matthew 16:16', 'jesus', '💬'],
    ['Peter denies Jesus three times', 'Matthew 26:74-75', 'jesus', '🐓'],
    ['Peter preaches at Pentecost', 'Acts 2:14', 'church', '📣'],
  ] },
  { title: 'Paul’s life', kind: 'life', events: [
    ['Saul watches the coats at Stephen’s stoning', 'Acts 7:58', 'church', '🧥'],
    ['A light shines on the road to Damascus', 'Acts 9:3', 'church', '✨'],
    ['Saul escapes over a wall in a basket', 'Acts 9:25', 'church', '🧺'],
    ['Paul and Silas sing in prison', 'Acts 16:25', 'church', '🎶'],
    ['Paul is shipwrecked', 'Acts 27:41', 'church', '⛵'],
  ] },
  { title: 'Gospels and Acts', kind: 'books', events: [
    ['Matthew', '', null, '📖'], ['Mark', '', null, '📖'], ['Luke', '', null, '📖'], ['John', '', null, '📖'], ['Acts', '', null, '📖'],
  ] },
  { title: 'Paul’s letters', kind: 'books', events: [
    ['Romans', '', null, '📖'], ['Galatians', '', null, '📖'], ['Ephesians', '', null, '📖'], ['Philippians', '', null, '📖'], ['Colossians', '', null, '📖'],
  ] },
];

export const wholeBible: TimelineSample[] = [
  { title: 'The big picture', kind: 'bible', events: [
    ['God creates the world', 'Genesis 1:1', 'creation', '🌍'],
    ['The flood', 'Genesis 7:17', 'creation', '🌊'],
    ['Moses receives the Ten Commandments', 'Exodus 20:1-17', 'exodus', '📜'],
    ['David becomes king', '2 Samuel 5:3', 'kings', '👑'],
    ['Jesus is born', 'Luke 2:7', 'jesus', '👶'],
  ] },
  { title: 'Towers, walls and fire', kind: 'bible', events: [
    ['The tower of Babel', 'Genesis 11:4', 'creation', '🏗️'],
    ['Joseph rules in Egypt', 'Genesis 41:41', 'patriarchs', '👑'],
    ['The walls of Jericho fall', 'Joshua 6:20', 'exodus', '🧱'],
    ['Solomon builds the temple', '1 Kings 6:14', 'kings', '🏛️'],
    ['Tongues of fire at Pentecost', 'Acts 2:3', 'church', '🔥'],
  ] },
  { title: 'Journeys', kind: 'bible', events: [
    ['Abram leaves his home', 'Genesis 12:4', 'patriarchs', '🧳'],
    ['Israel crosses the Red Sea', 'Exodus 14:22', 'exodus', '🌊'],
    ['Gideon’s 300 blow their trumpets', 'Judges 7:20', 'judges', '🎺'],
    ['Daniel in the lions’ den', 'Daniel 6:16', 'exile', '🦁'],
    ['Paul sails for Rome', 'Acts 27:1', 'church', '⛵'],
  ] },
  { title: 'God speaks', kind: 'bible', events: [
    ['Adam and Eve in the garden', 'Genesis 2:15', 'creation', '🍎'],
    ['Jacob dreams of a stairway', 'Genesis 28:12', 'patriarchs', '🪜'],
    ['Samuel hears his name at night', '1 Samuel 3:10', 'judges', '🌙'],
    ['Jonah preaches in Nineveh', 'Jonah 3:4', 'kings', '🐋'],
    ['Nehemiah rebuilds the walls', 'Nehemiah 6:15', 'exile', '🧱'],
  ] },
  { title: 'Grand Timeline: the whole story', kind: 'grand', events: [
    ['God creates the world', 'Genesis 1:1', 'creation', '🌍'],
    ['Noah builds the ark', 'Genesis 6:14', 'creation', '🛠️'],
    ['Abram leaves his home', 'Genesis 12:4', 'patriarchs', '🧳'],
    ['Moses leads Israel out of Egypt', 'Exodus 12:51', 'exodus', '🚶'],
    ['David becomes king', '2 Samuel 5:3', 'kings', '👑'],
    ['Daniel in the lions’ den', 'Daniel 6:16', 'exile', '🦁'],
    ['Jesus is born', 'Luke 2:7', 'jesus', '👶'],
    ['Pentecost', 'Acts 2:1-4', 'church', '🔥'],
  ] },
  { title: 'Grand Timeline: from the garden to Rome', kind: 'grand', events: [
    ['Adam and Eve in the garden', 'Genesis 2:15', 'creation', '🍎'],
    ['The tower of Babel', 'Genesis 11:4', 'creation', '🏗️'],
    ['Joseph is sold by his brothers', 'Genesis 37:28', 'patriarchs', '💰'],
    ['God gives the Ten Commandments', 'Exodus 20:1-17', 'exodus', '📜'],
    ['The walls of Jericho fall', 'Joshua 6:20', 'exodus', '🧱'],
    ['Solomon builds the temple', '1 Kings 6:14', 'kings', '🏛️'],
    ['Jesus feeds five thousand', 'John 6:11', 'jesus', '🐟'],
    ['Paul is shipwrecked', 'Acts 27:41', 'church', '⛵'],
  ] },
  { title: 'Grand Timeline: kings and callings', kind: 'grand', events: [
    ['Jacob and Esau are born', 'Genesis 25:25-26', 'patriarchs', '👶'],
    ['Baby Moses is hidden in a basket', 'Exodus 2:3', 'exodus', '🧺'],
    ['Gideon’s 300 blow their trumpets', 'Judges 7:20', 'judges', '🎺'],
    ['Samuel anoints David', '1 Samuel 16:13', 'kings', '🫗'],
    ['Elijah on Mount Carmel', '1 Kings 18:38', 'kings', '🔥'],
    ['Jerusalem falls to Babylon', '2 Kings 25:10', 'exile', '🏚️'],
    ['Jesus is baptized', 'Matthew 3:16', 'jesus', '💧'],
    ['Saul meets Jesus on the road to Damascus', 'Acts 9:3-4', 'church', '✨'],
  ] },
];
