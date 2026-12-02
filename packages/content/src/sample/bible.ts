// SAMPLE content carried over unchanged from the prototype (server/content/bible.js).
// Not owner-reviewed: every item is wrapped as status 'draft' in ../index.ts.
// Bible content. Scripture quotations are from the King James Version (public domain).
export const trivia = {
  easy: [
    { q: 'Who built the ark?', a: 'Noah', w: ['Moses', 'David', 'Abraham'] },
    { q: 'How many days did God take to create the world before resting?', a: '6', w: ['7', '3', '10'] },
    { q: 'Who was swallowed by a great fish?', a: 'Jonah', w: ['Peter', 'Noah', 'Daniel'] },
    { q: 'What did David use to defeat Goliath?', a: 'A sling and a stone', w: ['A sword', 'A bow and arrow', 'A spear'] },
    { q: 'In what town was Jesus born?', a: 'Bethlehem', w: ['Nazareth', 'Jerusalem', 'Rome'] },
    { q: 'Who was the first man God made?', a: 'Adam', w: ['Noah', 'Abraham', 'Moses'] },
    { q: 'How many disciples did Jesus choose?', a: '12', w: ['10', '7', '40'] },
    { q: 'Jesus fed 5,000 people with five loaves and two…', a: 'Fish', w: ['Apples', 'Lambs', 'Cakes'] },
    { q: 'Who was thrown into the lions\' den?', a: 'Daniel', w: ['David', 'Joseph', 'Elijah'] },
    { q: 'What did God put in the sky as a promise after the flood?', a: 'A rainbow', w: ['A star', 'A cloud', 'The moon'] },
    { q: 'Who led the Israelites out of Egypt?', a: 'Moses', w: ['Joshua', 'Noah', 'Jacob'] },
    { q: 'Whose great strength was connected to his long hair?', a: 'Samson', w: ['Goliath', 'David', 'Gideon'] },
    { q: 'What was baby Jesus laid in after he was born?', a: 'A manger', w: ['A crib', 'A basket', 'A boat'] },
    { q: 'Who was the first woman God made?', a: 'Eve', w: ['Sarah', 'Mary', 'Ruth'] },
  ],
  medium: [
    { q: 'Which disciple betrayed Jesus?', a: 'Judas Iscariot', w: ['Peter', 'Thomas', 'John'] },
    { q: 'How many books are in the Protestant Bible?', a: '66', w: ['72', '39', '27'] },
    { q: 'What was the apostle Paul\'s name before his conversion?', a: 'Saul', w: ['Simon', 'Silas', 'Stephen'] },
    { q: 'In which river was Jesus baptized?', a: 'Jordan', w: ['Nile', 'Euphrates', 'Tigris'] },
    { q: 'Who was the mother of the prophet Samuel?', a: 'Hannah', w: ['Rachel', 'Leah', 'Miriam'] },
    { q: 'Who denied knowing Jesus three times?', a: 'Peter', w: ['Judas', 'Thomas', 'Andrew'] },
    { q: 'Which king asked God for wisdom?', a: 'Solomon', w: ['David', 'Saul', 'Hezekiah'] },
    { q: 'Who was Abraham\'s wife?', a: 'Sarah', w: ['Rebekah', 'Rachel', 'Hagar'] },
    { q: 'Which sea did God part for Moses?', a: 'The Red Sea', w: ['The Dead Sea', 'The Sea of Galilee', 'The Mediterranean'] },
    { q: 'Which disciple was a tax collector?', a: 'Matthew', w: ['Luke', 'James', 'Philip'] },
    { q: 'Who was sold into slavery by his brothers?', a: 'Joseph', w: ['Benjamin', 'Isaac', 'Jacob'] },
    { q: 'The walls of which city fell after the Israelites marched around it?', a: 'Jericho', w: ['Babylon', 'Nineveh', 'Jerusalem'] },
    { q: 'What is the first book of the Bible?', a: 'Genesis', w: ['Exodus', 'Matthew', 'Psalms'] },
    { q: 'Who was the twin brother of Jacob?', a: 'Esau', w: ['Isaac', 'Laban', 'Reuben'] },
  ],
  hard: [
    { q: 'Who is the oldest person recorded in the Bible?', a: 'Methuselah', w: ['Noah', 'Adam', 'Enoch'] },
    { q: 'Which prophet was taken up to heaven in a whirlwind?', a: 'Elijah', w: ['Elisha', 'Isaiah', 'Jeremiah'] },
    { q: 'Who was the father of John the Baptist?', a: 'Zacharias', w: ['Joseph', 'Simeon', 'Joachim'] },
    { q: 'Which book comes right after Acts?', a: 'Romans', w: ['Galatians', 'John', '1 Corinthians'] },
    { q: 'Who was chosen to replace Judas as an apostle?', a: 'Matthias', w: ['Barnabas', 'Silas', 'Timothy'] },
    { q: 'Which judge defeated the Midianites with only 300 men?', a: 'Gideon', w: ['Samson', 'Deborah', 'Jephthah'] },
    { q: 'On what island was John when he received the Revelation?', a: 'Patmos', w: ['Crete', 'Cyprus', 'Malta'] },
    { q: 'Who is known as the first Christian martyr?', a: 'Stephen', w: ['James', 'Peter', 'Paul'] },
    { q: 'What was the name of Ruth\'s mother-in-law?', a: 'Naomi', w: ['Orpah', 'Leah', 'Deborah'] },
    { q: 'Which priest raised the young Samuel in the temple?', a: 'Eli', w: ['Aaron', 'Zadok', 'Ezra'] },
    { q: 'Which Babylonian king saw the handwriting on the wall?', a: 'Belshazzar', w: ['Nebuchadnezzar', 'Cyrus', 'Darius'] },
    { q: 'What was Abraham\'s name before God changed it?', a: 'Abram', w: ['Abel', 'Ahab', 'Abner'] },
    { q: 'Who was Moses\' older brother?', a: 'Aaron', w: ['Joshua', 'Caleb', 'Levi'] },
    { q: 'Which prophet confronted King David about Bathsheba?', a: 'Nathan', w: ['Samuel', 'Gad', 'Elijah'] },
  ],
};

// Finish the Verse samples live in verses.ts (Phase 7c: four versions per verse).

// Who Said It? (KJV quotations)
export const whoSaid = [
  { q: '"Am I my brother\'s keeper?"', a: 'Cain', w: ['Abel', 'Esau', 'Joseph'], ref: 'Genesis 4:9' },
  { q: '"Here am I; send me."', a: 'Isaiah', w: ['Jeremiah', 'Jonah', 'Moses'], ref: 'Isaiah 6:8' },
  { q: '"Whither thou goest, I will go."', a: 'Ruth', w: ['Naomi', 'Esther', 'Rebekah'], ref: 'Ruth 1:16' },
  { q: '"As for me and my house, we will serve the LORD."', a: 'Joshua', w: ['Moses', 'Caleb', 'David'], ref: 'Joshua 24:15' },
  { q: '"Speak; for thy servant heareth."', a: 'Samuel', w: ['Eli', 'Elijah', 'Saul'], ref: '1 Samuel 3:10' },
  { q: '"The LORD gave, and the LORD hath taken away; blessed be the name of the LORD."', a: 'Job', w: ['David', 'Solomon', 'Jeremiah'], ref: 'Job 1:21' },
  { q: '"Who knoweth whether thou art come to the kingdom for such a time as this?"', a: 'Mordecai', w: ['Esther', 'Haman', 'Nehemiah'], ref: 'Esther 4:14' },
  { q: '"If I perish, I perish."', a: 'Esther', w: ['Ruth', 'Deborah', 'Jonah'], ref: 'Esther 4:16' },
  { q: '"Thou art the Christ, the Son of the living God."', a: 'Peter', w: ['John', 'Andrew', 'Thomas'], ref: 'Matthew 16:16' },
  { q: '"Except I shall see in his hands the print of the nails… I will not believe."', a: 'Thomas', w: ['Peter', 'Philip', 'Judas'], ref: 'John 20:25' },
  { q: '"What is truth?"', a: 'Pontius Pilate', w: ['Herod', 'Caiaphas', 'Nicodemus'], ref: 'John 18:38' },
  { q: '"I have fought a good fight, I have finished my course, I have kept the faith."', a: 'Paul', w: ['Peter', 'Timothy', 'Stephen'], ref: '2 Timothy 4:7' },
  { q: '"Behold the Lamb of God, which taketh away the sin of the world."', a: 'John the Baptist', w: ['Peter', 'Simeon', 'Isaiah'], ref: 'John 1:29' },
  { q: '"Behold the handmaid of the Lord; be it unto me according to thy word."', a: 'Mary', w: ['Elisabeth', 'Hannah', 'Martha'], ref: 'Luke 1:38' },
  { q: '"The serpent beguiled me, and I did eat."', a: 'Eve', w: ['Adam', 'Sarah', 'Lot\'s wife'], ref: 'Genesis 3:13' },
  { q: '"Lord, I am not worthy that thou shouldest come under my roof."', a: 'A Roman centurion', w: ['Zacchaeus', 'Nicodemus', 'Jairus'], ref: 'Matthew 8:8' },
  { q: '"Lord, remember me when thou comest into thy kingdom."', a: 'The thief on the cross', w: ['Peter', 'Joseph of Arimathea', 'Mary Magdalene'], ref: 'Luke 23:42' },
  { q: '"Who is this uncircumcised Philistine, that he should defy the armies of the living God?"', a: 'David', w: ['Saul', 'Jonathan', 'Samuel'], ref: '1 Samuel 17:26' },
  { q: '"Almost thou persuadest me to be a Christian."', a: 'King Agrippa', w: ['Felix', 'Festus', 'Pilate'], ref: 'Acts 26:28' },
  { q: '"Lord, I believe; help thou mine unbelief."', a: 'A father whose son needed healing', w: ['Thomas', 'Peter', 'Nicodemus'], ref: 'Mark 9:24' },
];

// Spot the Real One prompts. alt = other accepted forms of the true answer.
export const spotReal = [
  { q: 'Samson killed a thousand Philistines using the jawbone of a ____.', a: 'donkey', alt: ['ass'] },
  { q: 'Methuselah lived to be ____ years old.', a: '969', alt: ['nine hundred sixty nine', 'nine hundred and sixty nine'] },
  { q: 'Zacchaeus climbed a ____ tree to see Jesus.', a: 'sycamore', alt: ['sycomore', 'sycamore fig'] },
  { q: 'God sent ____ to feed Elijah bread and meat by the brook.', a: 'ravens', alt: ['raven', 'birds', 'crows'] },
  { q: 'Balaam was scolded by his talking ____.', a: 'donkey', alt: ['ass'] },
  { q: 'John the Baptist ate locusts and wild ____.', a: 'honey' },
  { q: 'Eutychus fell asleep during Paul\'s long sermon and fell out of a ____.', a: 'window' },
  { q: 'When young men mocked Elisha for being bald, two ____ came out of the woods.', a: 'bears', alt: ['bear', 'she bears'] },
  { q: 'Esau sold his birthright for a bowl of ____.', a: 'stew', alt: ['lentil stew', 'pottage', 'red stew', 'soup', 'lentils'] },
  { q: 'Lot\'s wife looked back and became a pillar of ____.', a: 'salt' },
  { q: 'Paul was shipwrecked on the island of ____.', a: 'Malta', alt: ['melita'] },
  { q: 'Rahab hid the two spies under stalks of ____ on her roof.', a: 'flax' },
  { q: 'Noah first sent out a raven, and then a ____.', a: 'dove' },
  { q: 'Absalom\'s hair got caught in the branches of an ____ tree.', a: 'oak' },
  { q: 'Goliath came from the Philistine city of ____.', a: 'Gath' },
  { q: 'After a viper bit Paul\'s hand on Malta, he shook it off into a ____.', a: 'fire' },
  { q: 'Gideon tested God by laying out a ____ fleece overnight.', a: 'wool', alt: ['woolen', 'sheep', 'wool fleece'] },
  { q: 'Jonah sat under a plant God provided, then God sent a ____ to destroy it.', a: 'worm' },
  { q: 'Nebuchadnezzar lived like an animal and ate ____ like an ox.', a: 'grass' },
  { q: 'Joseph\'s silver cup was hidden in the sack of his brother ____.', a: 'Benjamin' },
];

// DRAFT tags (Phase 6): tier and book on each Bible Sketch word are suggestions for the owner to
// approve, listed in content/BIBLE_SKETCH_TAGS.md (npm run content:tags). Word text is unchanged.
export const sketch: import('../index.ts').SketchWord[] = [
  { w: 'Noah\'s ark', alt: ['ark', 'noahs ark'], c: 'Bible', tier: 'easy', book: 'Genesis' }, { w: 'burning bush', c: 'Bible', tier: 'medium', book: 'Exodus' }, { w: 'manger', c: 'Bible', tier: 'easy', book: 'Luke' },
  { w: 'Goliath', c: 'Bible', tier: 'medium', book: '1 Samuel' }, { w: 'rainbow', c: 'Bible', tier: 'easy', book: 'Genesis' }, { w: 'lion', c: 'Bible', tier: 'easy', book: 'Daniel' }, { w: 'whale', alt: ['big fish', 'fish', 'great fish'], c: 'Bible', tier: 'easy', book: 'Jonah' },
  { w: 'Ten Commandments', alt: ['commandments', 'tablets', 'stone tablets'], c: 'Bible', tier: 'medium', book: 'Exodus' }, { w: 'star', c: 'Bible', tier: 'easy', book: 'Matthew' },
  { w: 'crown of thorns', c: 'Bible', tier: 'hard', book: 'Matthew' }, { w: 'shepherd', c: 'Bible', tier: 'easy', book: 'Luke' }, { w: 'Tower of Babel', alt: ['babel', 'tower'], c: 'Bible', tier: 'hard', book: 'Genesis' },
  { w: 'sling', alt: ['slingshot'], c: 'Bible', tier: 'medium', book: '1 Samuel' }, { w: 'dove', c: 'Bible', tier: 'easy', book: 'Genesis' }, { w: 'Garden of Eden', alt: ['eden', 'garden'], c: 'Bible', tier: 'medium', book: 'Genesis' },
  { w: 'snake', alt: ['serpent'], c: 'Bible', tier: 'easy', book: 'Genesis' }, { w: 'angel', c: 'Bible', tier: 'medium', book: 'Luke' }, { w: 'loaves and fishes', alt: ['bread and fish', 'loaves and fish'], c: 'Bible', tier: 'hard', book: 'John' },
  { w: 'Red Sea', c: 'Bible', tier: 'medium', book: 'Exodus' }, { w: 'camel', c: 'Bible', tier: 'easy', book: 'Genesis' }, { w: 'wise men', alt: ['three wise men', 'magi'], c: 'Bible', tier: 'medium', book: 'Matthew' },
  { w: 'Jericho walls', alt: ['walls of jericho', 'jericho'], c: 'Bible', tier: 'hard', book: 'Joshua' }, { w: 'empty tomb', alt: ['tomb'], c: 'Bible', tier: 'medium', book: 'Matthew' },
  { w: 'Jonah', c: 'Bible', tier: 'medium', book: 'Jonah' }, { w: 'Samson', c: 'Bible', tier: 'hard', book: 'Judges' }, { w: 'lamb', c: 'Bible', tier: 'easy', book: 'Exodus' },
];

export const timeline = [
  { title: 'In the beginning', items: ['Creation', 'The Flood', 'Tower of Babel', 'God calls Abraham'] },
  { title: 'Out of Egypt', items: ['Joseph sold into slavery', 'Moses and the burning bush', 'Parting of the Red Sea', 'The Ten Commandments given'] },
  { title: 'The Promised Land', items: ['Walls of Jericho fall', 'Gideon\'s 300', 'Samuel anoints Saul', 'David defeats Goliath'] },
  { title: 'Kings of Israel', items: ['David becomes king', 'Solomon builds the Temple', 'The kingdom splits in two', 'Elijah on Mount Carmel'] },
  { title: 'Prophets & exile', items: ['Jonah goes to Nineveh', 'Jerusalem falls to Babylon', 'Daniel in the lions\' den', 'Nehemiah rebuilds the walls'] },
  { title: 'Life of Jesus', items: ['Jesus is born', 'Jesus is baptized', 'Feeding of the 5,000', 'Triumphal entry into Jerusalem'] },
  { title: 'Holy Week', items: ['The Last Supper', 'The Crucifixion', 'The Resurrection', 'The Ascension'] },
  { title: 'The early church', items: ['Pentecost', 'Stephen is stoned', 'Saul on the road to Damascus', 'Paul shipwrecked on Malta'] },
  { title: 'The patriarchs', items: ['Isaac is born', 'Jacob and Esau are born', 'Jacob\'s ladder dream', 'Joseph\'s coat of many colors'] },
  { title: 'The big picture', items: ['Noah builds the ark', 'Moses parts the Red Sea', 'David defeats Goliath', 'Jesus is born'] },
];
