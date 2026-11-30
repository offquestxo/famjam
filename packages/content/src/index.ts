// Content schemas and loader.
//
// Rule from HANDOFF.md section 8: only `approved` items are ever served.
// The prototype's sample content has not been reviewed, so it is wrapped as
// `draft` and is only served when a server explicitly opts in to drafts
// (local dev and tests: CONTENT_DRAFTS=1). Production serves approved only.
import * as famSample from './sample/family.ts';
import * as bibleSample from './sample/bible.ts';

export type Status = 'draft' | 'approved' | 'fix' | 'cut';
export type AgeTier = 'easy' | 'medium' | 'hard' | 'all';

export interface ContentItem<P> {
  id: string;
  game: string;
  pack: string;
  ageTier: AgeTier;
  payload: P;
  refs: string[];
  notes: string;
  status: Status;
  reviewedBy: string | null;
  reviewedAt: string | null;
}

// Payload shapes (unchanged from the prototype).
export interface QuizItem { q: string; a: string; w: string[]; ref?: string }
export interface BluffItem { q: string; a: string; alt?: string[] }
export interface SketchWord { w: string; alt?: string[]; c?: string }
export interface GuessItem { q: string; a: number; u?: string; note?: string }
export interface TimelineSet { title: string; items: string[] }
export type Prompt = string;

export interface Tiered<T> { easy: T[]; medium: T[]; hard: T[] }

function wrap<P>(game: string, pack: string, ageTier: AgeTier, list: readonly P[]): ContentItem<P>[] {
  return list.map((payload, i) => ({
    id: `${game}/${pack}/${ageTier}/${i}`,
    game, pack, ageTier, payload,
    refs: (payload as { ref?: string }).ref ? [(payload as { ref?: string }).ref as string] : [],
    notes: 'prototype sample',
    status: 'draft',
    reviewedBy: null,
    reviewedAt: null,
  }));
}

const tiered = <P>(game: string, pack: string, t: Tiered<P>) =>
  [...wrap(game, pack, 'easy', t.easy), ...wrap(game, pack, 'medium', t.medium), ...wrap(game, pack, 'hard', t.hard)];

/** Every item in the library, any status. */
export const LIBRARY = {
  familyTrivia: tiered<QuizItem>('family-trivia', 'sample', famSample.trivia),
  mysteryBox: wrap<BluffItem>('mystery-box', 'sample', 'all', famSample.bluff),
  doodle: wrap<Prompt>('doodle-duel', 'sample', 'all', famSample.doodle),
  sketch: wrap<SketchWord>('sketch-guess', 'sample', 'all', famSample.sketch),
  mostLikely: wrap<Prompt>('most-likely', 'sample', 'all', famSample.mostLikely),
  guesstimate: wrap<GuessItem>('guesstimate', 'sample', 'all', famSample.guesstimate),
  bibleTrivia: tiered<QuizItem>('bible-trivia', 'sample', bibleSample.trivia),
  verses: wrap<QuizItem>('finish-verse', 'sample', 'all', bibleSample.verses),
  whoSaid: wrap<QuizItem>('who-said-it', 'sample', 'all', bibleSample.whoSaid),
  bibleBluff: wrap<BluffItem>('bible-bluff', 'sample', 'all', bibleSample.bluff),
  bibleSketch: wrap<SketchWord>('bible-sketch', 'sample', 'all', bibleSample.sketch),
  bibleTimeline: wrap<TimelineSet>('bible-timeline', 'sample', 'all', bibleSample.timeline),
};

export interface LoadOptions { includeDrafts: boolean }

const servable = (s: Status, o: LoadOptions) => s === 'approved' || (o.includeDrafts && s === 'draft');

function pick<P>(items: ContentItem<P>[], o: LoadOptions): P[] {
  return items.filter(x => servable(x.status, o)).map(x => x.payload);
}
function pickTiered<P>(items: ContentItem<P>[], o: LoadOptions): Tiered<P> {
  const ok = items.filter(x => servable(x.status, o));
  return {
    easy: ok.filter(x => x.ageTier === 'easy').map(x => x.payload),
    medium: ok.filter(x => x.ageTier === 'medium').map(x => x.payload),
    hard: ok.filter(x => x.ageTier === 'hard').map(x => x.payload),
  };
}

/** The payloads a server is allowed to use. `fix` and `cut` are never served. */
export function loadContent(o: LoadOptions) {
  const L = LIBRARY;
  return {
    family: {
      trivia: pickTiered(L.familyTrivia, o),
      bluff: pick(L.mysteryBox, o),
      doodle: pick(L.doodle, o),
      sketch: pick(L.sketch, o),
      mostLikely: pick(L.mostLikely, o),
      guesstimate: pick(L.guesstimate, o),
    },
    bible: {
      trivia: pickTiered(L.bibleTrivia, o),
      verses: pick(L.verses, o),
      whoSaid: pick(L.whoSaid, o),
      bluff: pick(L.bibleBluff, o),
      sketch: pick(L.bibleSketch, o),
      timeline: pick(L.bibleTimeline, o),
    },
  };
}
export type Content = ReturnType<typeof loadContent>;
