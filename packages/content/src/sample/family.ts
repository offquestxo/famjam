// SAMPLE content carried over unchanged from the prototype (server/content/family.js).
// Not owner-reviewed: every item is wrapped as status 'draft' in ../index.ts.
// Family (non-religious) content. a = correct answer, w = wrong answers.
// Trivia `cat` (Phase 4): nature (Animals/Nature/Science), screen (Movies/TV/Music),
// world (Geography/History), fun (Food/Sports/Holidays).
import type { QuizItem } from '../index.ts';

export const trivia: { easy: QuizItem[]; medium: QuizItem[]; hard: QuizItem[] } = {
  easy: [
    { q: 'How many legs does a spider have?', a: '8', w: ['6', '10', '4'], cat: 'nature' },
    { q: 'What color do you get when you mix blue and yellow?', a: 'Green', w: ['Purple', 'Orange', 'Brown'], cat: 'fun' },
    { q: 'What is the biggest planet in our solar system?', a: 'Jupiter', w: ['Earth', 'Mars', 'Saturn'], cat: 'nature' },
    { q: 'Which animal is called the "King of the Jungle"?', a: 'Lion', w: ['Tiger', 'Elephant', 'Gorilla'], cat: 'nature' },
    { q: 'How many days are in a week?', a: '7', w: ['5', '6', '10'], cat: 'fun' },
    { q: 'What do bees make?', a: 'Honey', w: ['Milk', 'Butter', 'Jam'], cat: 'nature' },
    { q: 'What is frozen water called?', a: 'Ice', w: ['Steam', 'Snowman', 'Glass'], cat: 'nature' },
    { q: 'Which is the biggest ocean?', a: 'Pacific', w: ['Atlantic', 'Indian', 'Arctic'], cat: 'world' },
    { q: 'How many sides does a triangle have?', a: '3', w: ['4', '5', '6'], cat: 'fun' },
    { q: 'Which animal says "moo"?', a: 'Cow', w: ['Sheep', 'Pig', 'Duck'], cat: 'nature' },
    { q: 'What planet do we live on?', a: 'Earth', w: ['Mars', 'Venus', 'The Moon'], cat: 'nature' },
    { q: 'What is a baby dog called?', a: 'Puppy', w: ['Kitten', 'Calf', 'Cub'], cat: 'nature' },
    { q: 'How many wheels does a tricycle have?', a: '3', w: ['2', '4', '1'], cat: 'fun' },
    { q: 'Which fruit is yellow and curved?', a: 'Banana', w: ['Apple', 'Grape', 'Cherry'], cat: 'nature' },
    { q: 'What do caterpillars turn into?', a: 'Butterflies', w: ['Bees', 'Birds', 'Frogs'], cat: 'nature' },
    // Phase 4 format samples (drafts): true/false, picture, sound.
    { q: 'True or false: fish can breathe under water.', a: 'True', w: ['False'], kind: 'tf', cat: 'nature' },
    { q: 'Which animal is this?', a: 'Elephant', w: ['Hippo', 'Rhino', 'Mouse'], kind: 'pic', cat: 'nature' },
    { q: 'Which animal makes this sound?', a: 'Dog', w: ['Cat', 'Cow', 'Duck'], kind: 'snd', cat: 'nature' },
  ],
  medium: [
    { q: 'What is the capital of France?', a: 'Paris', w: ['London', 'Rome', 'Madrid'], cat: 'world' },
    { q: 'What gas do plants take in from the air?', a: 'Carbon dioxide', w: ['Oxygen', 'Helium', 'Nitrogen'], cat: 'nature' },
    { q: 'How many continents are there?', a: '7', w: ['5', '6', '8'], cat: 'world' },
    { q: 'What is the chemical formula for water?', a: 'H2O', w: ['CO2', 'O2', 'NaCl'], cat: 'nature' },
    { q: 'Who painted the Mona Lisa?', a: 'Leonardo da Vinci', w: ['Pablo Picasso', 'Vincent van Gogh', 'Michelangelo'], cat: 'fun' },
    { q: 'What is the fastest land animal?', a: 'Cheetah', w: ['Lion', 'Horse', 'Greyhound'], cat: 'nature' },
    { q: 'How many players does a soccer team have on the field?', a: '11', w: ['9', '10', '12'], cat: 'fun' },
    { q: 'What is the largest mammal?', a: 'Blue whale', w: ['Elephant', 'Giraffe', 'Great white shark'], cat: 'nature' },
    { q: 'What is 12 × 12?', a: '144', w: ['124', '132', '154'], cat: 'fun' },
    { q: 'What is the hardest natural substance?', a: 'Diamond', w: ['Gold', 'Iron', 'Quartz'], cat: 'nature' },
    { q: 'Which planet is known as the Red Planet?', a: 'Mars', w: ['Venus', 'Jupiter', 'Mercury'], cat: 'nature' },
    { q: 'How many minutes are in an hour?', a: '60', w: ['100', '30', '90'], cat: 'fun' },
    { q: 'Which organ pumps blood around your body?', a: 'Heart', w: ['Lungs', 'Liver', 'Brain'], cat: 'nature' },
    { q: 'What is the tallest animal in the world?', a: 'Giraffe', w: ['Elephant', 'Ostrich', 'Moose'], cat: 'nature' },
    { q: 'Which country is home to the kangaroo?', a: 'Australia', w: ['Brazil', 'South Africa', 'India'], cat: 'world' },
    // Phase 4 format samples (drafts): true/false, picture, sound.
    { q: 'True or false: the Great Wall of China is in Japan.', a: 'False', w: ['True'], kind: 'tf', cat: 'world' },
    { q: 'Which famous building is this?', a: 'Eiffel Tower', w: ['Big Ben', 'Leaning Tower of Pisa', 'Statue of Liberty'], kind: 'pic', cat: 'world' },
    { q: 'Which instrument is playing?', a: 'Trumpet', w: ['Violin', 'Drums', 'Flute'], kind: 'snd', cat: 'screen' },
  ],
  hard: [
    { q: 'In what year did the Titanic sink?', a: '1912', w: ['1905', '1918', '1923'], cat: 'world' },
    { q: 'What is the smallest country in the world?', a: 'Vatican City', w: ['Monaco', 'San Marino', 'Liechtenstein'], cat: 'world' },
    { q: 'Which element has the chemical symbol Au?', a: 'Gold', w: ['Silver', 'Aluminum', 'Argon'], cat: 'nature' },
    { q: 'Who wrote "Pride and Prejudice"?', a: 'Jane Austen', w: ['Charlotte Brontë', 'Charles Dickens', 'Emily Dickinson'], cat: 'fun' },
    { q: 'What is the capital of Australia?', a: 'Canberra', w: ['Sydney', 'Melbourne', 'Perth'], cat: 'world' },
    { q: 'How many bones are in the adult human body?', a: '206', w: ['186', '226', '256'], cat: 'nature' },
    { q: 'Which country gave the Statue of Liberty to the United States?', a: 'France', w: ['England', 'Spain', 'Italy'], cat: 'world' },
    { q: 'In what year did humans first land on the Moon?', a: '1969', w: ['1965', '1972', '1959'], cat: 'world' },
    { q: 'Who was the 16th president of the United States?', a: 'Abraham Lincoln', w: ['George Washington', 'Thomas Jefferson', 'Ulysses S. Grant'], cat: 'world' },
    { q: 'Which blood type is known as the universal donor?', a: 'O negative', w: ['AB positive', 'A positive', 'B negative'], cat: 'nature' },
    { q: 'What is the currency of Japan?', a: 'Yen', w: ['Won', 'Yuan', 'Ringgit'], cat: 'world' },
    { q: 'What is the largest desert in the world?', a: 'Antarctica', w: ['Sahara', 'Gobi', 'Arabian'], cat: 'world' },
    { q: 'How many keys does a standard piano have?', a: '88', w: ['76', '92', '100'], cat: 'fun' },
    { q: 'Which planet has the shortest year?', a: 'Mercury', w: ['Venus', 'Mars', 'Earth'], cat: 'nature' },
    { q: 'What is the longest bone in the human body?', a: 'Femur', w: ['Tibia', 'Humerus', 'Spine'], cat: 'nature' },
    // Phase 4 format samples (drafts): true/false, picture, sound.
    { q: 'True or false: a tomato is a fruit.', a: 'True', w: ['False'], kind: 'tf', cat: 'fun' },
    { q: 'Which country\'s flag is this?', a: 'Canada', w: ['Peru', 'Austria', 'Denmark'], kind: 'pic', cat: 'world' },
    { q: 'Which song is this tune from?', a: 'Happy Birthday', w: ['Jingle Bells', 'Twinkle Twinkle', 'Row Your Boat'], kind: 'snd', cat: 'screen' },
  ],
};

// Mystery Box prompts: weird-but-true facts. alt = other accepted spellings of the real answer.
// decoys (Decoy for me) and why (reveal line) are Phase 5 drafts for the owner's spot check.
export const decoy = [
  { q: 'A group of flamingos is called a ____.', a: 'flamboyance', decoys: ["parade", "fiesta", "sunset"], why: "Flamingos are so bright and showy that a group got a showy name too." },
  { q: 'An octopus has ____ hearts.', a: 'three', alt: ['3'], decoys: ["two", "five", "six"], why: "Two hearts pump blood to the gills and one pumps it to the rest of the body." },
  { q: 'The national animal of Scotland is the ____.', a: 'unicorn', decoys: ["red deer", "golden eagle", "loch ness monster"], why: "The unicorn has stood for Scotland in its royal coat of arms for hundreds of years." },
  { q: 'The dot over a lowercase "i" is called a ____.', a: 'tittle', decoys: ["speck", "jot", "pip"], why: "The little dot over i and j is called a tittle." },
  { q: 'A baby kangaroo is called a ____.', a: 'joey', decoys: ["kit", "pup", "roo-let"], why: "Joeys live in their mother's pouch for months after they're born." },
  { q: 'Wombat poop is shaped like ____.', a: 'cubes', alt: ['cube', 'a cube', 'squares'], decoys: ["stars", "triangles", "hearts"], why: "Wombats leave cube-shaped droppings, and scientists still study how their guts shape them." },
  { q: 'The plastic tip on the end of a shoelace is called an ____.', a: 'aglet', decoys: ["eyelet", "endcap", "lacelet"], why: "The aglet keeps the lace from fraying and makes it easy to thread." },
  { q: 'The inventor of the Pringles can had some of his ashes buried in a ____.', a: 'Pringles can', alt: ['pringles can', 'pringles'], decoys: ["chip bag", "soup can", "cookie jar"], why: "Fredric Baur was so proud of his can design that his family honored his wish." },
  { q: 'Before alarm clocks, people paid "knocker-uppers" to wake them by tapping on their ____.', a: 'windows', alt: ['window'], decoys: ["doors", "chimneys", "roofs"], why: "Knocker-uppers used long sticks or pea shooters to tap on upstairs windows." },
  { q: 'Sea otters hold ____ while they sleep so they don\'t drift apart.', a: 'hands', alt: ['hand', 'paws'], decoys: ["tails", "seaweed", "their breath"], why: "Floating otters link paws so the current doesn't carry them away from each other." },
  { q: 'Bananas are technically a type of ____.', a: 'berry', alt: ['berries'], decoys: ["herb", "grass", "nut"], why: "To a botanist, a banana is a berry, but a strawberry is not." },
  { q: 'In Switzerland, it is illegal to own just one ____.', a: 'guinea pig', alt: ['guinea pigs'], decoys: ["goldfish", "parrot", "hamster"], why: "Guinea pigs are social animals, so Swiss law says they need a buddy." },
  { q: 'Peanuts aren\'t actually nuts. They are ____.', a: 'legumes', alt: ['legume', 'beans'], decoys: ["seeds", "roots", "fruits"], why: "Peanuts grow in pods underground, like peas and beans." },
  { q: 'A "jiffy" is a real unit of ____.', a: 'time', decoys: ["distance", "weight", "speed"], why: "Scientists have used jiffy as a name for tiny slices of time." },
  { q: 'Honey found in ancient Egyptian tombs was still ____.', a: 'edible', alt: ['good to eat', 'eatable'], decoys: ["sticky", "golden", "sweet-smelling"], why: "Honey has so little water that germs can't grow in it, so it keeps for thousands of years." },
  { q: 'Cows have best ____ and get stressed when separated.', a: 'friends', alt: ['friend'], decoys: ["colors", "songs", "toys"], why: "Studies found cows are calmer when they stay with a favorite herd mate." },
  { q: 'A shrimp\'s heart is located in its ____.', a: 'head', decoys: ["tail", "legs", "back"], why: "A shrimp's vital organs sit up front, in its head." },
  { q: 'The first oranges weren\'t orange. They were ____.', a: 'green', decoys: ["yellow", "red", "purple"], why: "Oranges from warm places stay green; the orange color comes with cooler weather." },
  { q: 'Butterflies taste with their ____.', a: 'feet', alt: ['foot'], decoys: ["wings", "antennae", "eyes"], why: "Taste sensors on their feet tell a butterfly if a leaf is good for its eggs." },
  { q: 'Scotland has over 400 words for ____.', a: 'snow', decoys: ["rain", "sheep", "fog"], why: "Researchers collected hundreds of Scots words for snow, like 'flindrikin' for a light snow shower." },
];

export const doodle = [
  'A cat that just won the lottery', 'Grandma as a superhero', 'The world\'s worst haircut', 'A dinosaur at a birthday party',
  'Your dream treehouse', 'A pizza with a secret ingredient', 'A robot doing chores', 'The family pet running for president',
  'A snowman on summer vacation', 'An alien trying pancakes for the first time', 'The scariest vegetable', 'A dog driving a car',
  'Dad\'s dance moves', 'A castle made of candy', 'The ugliest sweater ever', 'A fish who wants to fly',
  'Monday morning as a monster', 'A penguin at the beach', 'The best invention nobody has made yet', 'A giraffe in a tiny car',
];

export const sketch = [
  { w: 'pizza' }, { w: 'rainbow' }, { w: 'snowman' }, { w: 'rocket' }, { w: 'giraffe' }, { w: 'umbrella' },
  { w: 'castle' }, { w: 'volcano' }, { w: 'guitar' }, { w: 'spider' }, { w: 'birthday cake', alt: ['cake'] },
  { w: 'lighthouse' }, { w: 'octopus' }, { w: 'ice cream', alt: ['ice cream cone', 'icecream'] }, { w: 'robot' },
  { w: 'penguin' }, { w: 'treehouse', alt: ['tree house'] }, { w: 'dragon' }, { w: 'bicycle', alt: ['bike'] },
  { w: 'sunflower' }, { w: 'pirate' }, { w: 'tornado' }, { w: 'hamburger', alt: ['burger'] }, { w: 'campfire' },
  { w: 'airplane', alt: ['plane', 'aeroplane'] }, { w: 'mermaid' }, { w: 'snail' }, { w: 'cactus' }, { w: 'popcorn' }, { w: 'skateboard' },
];

export const mostLikely = [
  'Most likely to fall asleep during a movie', 'Most likely to eat the last cookie', 'Most likely to become famous',
  'Most likely to get lost even with GPS', 'Most likely to laugh at their own joke', 'Most likely to survive a zombie apocalypse',
  'Most likely to forget someone\'s birthday', 'Most likely to talk their way out of trouble', 'Most likely to cry at a commercial',
  'Most likely to win a cooking show', 'Most likely to be late to their own party', 'Most likely to adopt ten pets',
  'Most likely to start dancing in a grocery store', 'Most likely to burn toast', 'Most likely to give the best advice',
  'Most likely to stay in pajamas all day', 'Most likely to lose their phone while holding it', 'Most likely to try the weirdest food',
  'Most likely to sing loudest in the car', 'Most likely to become a millionaire', 'Most likely to win at board games',
  'Most likely to know all the gossip', 'Most likely to fix anything with tape', 'Most likely to say "I told you so"',
];

// Guesstimate: a = answer, u = unit shown after the answer.
export const guesstimate = [
  { q: 'How many keys are on a standard piano?', a: 88 },
  { q: 'How tall is the Eiffel Tower, in feet?', a: 1083, u: 'feet' },
  { q: 'In what year was the first iPhone released?', a: 2007, year: true },
  { q: 'How many countries are in Africa?', a: 54 },
  { q: 'How many minutes are in one week?', a: 10080, u: 'minutes' },
  { q: 'How many teeth does an adult human have (full set)?', a: 32 },
  { q: 'In what year did Columbus first reach the Americas?', a: 1492, year: true },
  { q: 'How tall is Mount Everest, in feet?', a: 29032, u: 'feet' },
  { q: 'How many squares are on a chessboard?', a: 64 },
  { q: 'At what temperature (°F) does water boil at sea level?', a: 212, u: '°F' },
  { q: 'How many bones are in the adult human body?', a: 206 },
  { q: 'How many stripes are on the U.S. flag?', a: 13 },
  { q: 'How many hours are in a year (not a leap year)?', a: 8760, u: 'hours' },
  { q: 'In what year did the Titanic sink?', a: 1912, year: true },
  { q: 'How many feet are in one mile?', a: 5280, u: 'feet' },
  { q: 'How many legs does a lobster have (walking legs + claws)?', a: 10 },
];
