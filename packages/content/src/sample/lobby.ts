// DRAFT lobby questions (family side), written in Phase 2 for the owner to review.
// Players answer these secretly while waiting; answers feed family rounds in later games.
// Not served in production until approved. Faith-life lobby questions are left to the owner.
export const lobby: string[] = [
  'What food could you never, ever eat?',
  'What was the weirdest thing you were scared of as a kid?',
  'If you could have any animal as a pet, what would it be?',
  "What's your secret talent?",
  'What would you name a pet goldfish?',
  "What's the best birthday present you ever got?",
  'Which superpower would you pick?',
  "What's your favorite pizza topping?",
  "What's the silliest thing you've ever cried about?",
  'Where would you go if you could travel anywhere tomorrow?',
  'What job did you want when you were little?',
  "What's a song you secretly love?",
  "What's the strangest thing you've ever eaten?",
  'What would you buy with a million dollars?',
  "What's your favorite thing to do on a rainy day?",
  "What's one thing you can't sleep without?",
  "What's the funniest word you know?",
  'If you were a dessert, what would you be?',
  "What's your go-to dance move called?",
  'What chore would you happily never do again?',
  "What's your favorite family tradition?",
  "What's your favorite movie snack?",
];

// DRAFT number questions (Phase 7b), for the owner to review. Players answer one in the lobby;
// Guesstimate asks the room to guess the combined answer (only the total is ever shown).
// max: the largest answer the phone accepts.
export const lobbyNumbers: { ask: string; room: string; agg: 'sum' | 'max'; u?: string; max: number }[] = [
  { ask: 'How old are you?', room: 'Add up the ages of everyone playing. What\'s the total?', agg: 'sum', u: 'years', max: 120 },
  { ask: 'How many pets have you ever had?', room: 'How many pets has everyone here ever had, all added up?', agg: 'sum', u: 'pets', max: 200 },
  { ask: 'How many hours did you sleep last night?', room: 'How many hours did everyone here sleep last night, all added up?', agg: 'sum', u: 'hours', max: 24 },
  { ask: 'How many times have you moved house?', room: 'How many times has everyone here moved house, all added up?', agg: 'sum', u: 'moves', max: 100 },
  { ask: 'How many countries have you visited (counting your own)?', room: 'The most-traveled person here: how many countries have they visited?', agg: 'max', u: 'countries', max: 200 },
  { ask: 'How many books did you read this year?', room: 'How many books did everyone here read this year, all added up?', agg: 'sum', u: 'books', max: 1000 },
];
