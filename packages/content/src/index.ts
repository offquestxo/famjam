// Content schemas and loader.
//
// Rule from HANDOFF.md section 8: only `approved` items are ever served.
// The prototype's sample content has not been reviewed, so it is wrapped as
// `draft` and is only served when a server explicitly opts in to drafts
// (local dev and tests: CONTENT_DRAFTS=1). Production serves approved only.
import * as famSample from './sample/family.ts';
import * as bibleSample from './sample/bible.ts';
import * as verseSample from './sample/verses.ts';
import * as quoteSample from './sample/quotes.ts';
import * as timelineSample from './sample/timeline.ts';
import { lobby as lobbySample, lobbyNumbers as lobbyNumberSample } from './sample/lobby.ts';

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
export interface QuizItem {
  q: string; a: string; w: string[]; ref?: string;
  /** Trivia category id (Phase 4). Untagged items only show up in mixed rounds. */
  cat?: string;
  /**
   * mc (default): 4 options. tf: true/false (a is 'True' or 'False', w the other).
   * pic: picture question, art slot pic.question.{content-id}. snd: sound question, sound slot snd.question.{content-id}.
   */
  kind?: 'mc' | 'tf' | 'pic' | 'snd';
  /** Kids picture answers: options shown as art slots pic.answer.{content-id}.{1-4} (1 = a, 2-4 = w in order). */
  picAnswers?: boolean;
  /** Bible Trivia reveal: a short verse quote in each translation. */
  quote?: VerseText;
}
/** Bible Trivia memory verse: shown at the start; its question is the bonus at the end. */
/**
 * Bible versions (owner, Phase 7c). FE is the owner's Family Edition: edited text based on WEB with God's
 * name restored; it may hold {DIVINE_NAME}, which the divine-name setting fills. ASV, WEB and KJV are
 * exactly as published and never hold a placeholder. Players never see "WEB" as the Family Edition's label.
 */
export const TRANSLATIONS = ['FE', 'ASV', 'WEB', 'KJV'] as const;
export type Translation = typeof TRANSLATIONS[number];
export const TRANSLATION_LABEL: Record<Translation, string> = { FE: 'Family Edition', ASV: 'ASV', WEB: 'WEB', KJV: 'KJV' };
/** A verse in whichever versions it has. A version an item lacks is not shown (owner, Phase 7c). */
export type VerseText = Partial<Record<Translation, string>>;
/**
 * Finish the Verse. `text`: each version with " | " where the start ends and the ending begins.
 * `blank` (Kids): a word in every version, and its stand-in emoji (picture slot pic.word.<word>).
 */
export interface VerseItem { ref: string; book: string; text: VerseText; blank?: [string, string] }
/**
 * Who Said It? (Phase 7d). `speaker` and `wrong` are speaker ids (SPEAKERS: names players see; portrait slot
 * bible.portrait.<id>). `to`/`toWrong`: who it was said to (the "to whom" bonus), when there is one listener.
 * `quote`: the spoken words in each version. `context`: our own one-line setting for the reveal.
 */
export interface QuoteItem { ref: string; speaker: string; wrong: string[]; to?: string; toWrong?: string[]; context: string; quote: VerseText }
export const SPEAKERS = quoteSample.SPEAKERS;
export interface MemoryVerse { ref: string; text: VerseText; bonus: QuizItem }
export interface DecoyItem {
  q: string; a: string; alt?: string[];
  /** Owner-written believable decoys for the Decoy for me button (Phase 5). */
  decoys?: string[];
  /** One-line explanation shown after the truth (Mystery Box). */
  why?: string;
  /** Spot the Real One reveal: reference, the verse in each translation, and a 2-line story recap. */
  ref?: string; verse?: VerseText; recap?: string;
}
export type Tier = 'easy' | 'medium' | 'hard';
/**
 * A drawing word. tier: difficulty (harder pays more; untagged words count as medium).
 * Bible Sketch: book (the halfway hint), ref and verse (shown on the reveal).
 */
export interface SketchWord { w: string; alt?: string[]; c?: string; tier?: Tier; book?: string; ref?: string; verse?: VerseText }
/** Bible Sketch story chain: three drawers each draw one scene, in order; guessers name the story. */
export interface StoryChain { title: string; alt?: string[]; scenes: [string, string, string]; book?: string; ref?: string; verse?: VerseText }
/** A Guesstimate question. `year`: the answer is a year (the hint is a 100-year window, not half to double). */
export interface GuessItem { q: string; a: number; u?: string; note?: string; year?: boolean }
/**
 * A number question players answer in the lobby (Phase 7b, DRAFT for owner review). Guesstimate turns
 * the room's answers into one question about the room: `room` is asked on the TV, the answer is the
 * answers combined by `agg`. Only the combined number is ever shown, never one player's answer.
 */
export interface LobbyNumber { ask: string; room: string; agg: 'sum' | 'max'; u?: string; max: number }
/**
 * Bible Timeline (Phase 7e). `events` in the order they happened. `era`: where the event sits on the
 * big-picture timeline (none for the order of books). `e`: emoji stand-in for the card art.
 */
export type { Era, TimelineKind } from './sample/timeline.ts';
export const ERAS = timelineSample.ERAS;
export interface TimelineEvent { text: string; ref: string; era: timelineSample.Era | null; e: string }
export interface TimelineSet { title: string; kind: timelineSample.TimelineKind; events: TimelineEvent[] }
/** What Ette says on the reveal: the events in order. */
export function timelineNarration(texts: string[]): string {
  if (texts.length < 2) return texts.join('');
  return `First: ${texts[0]}. ` + texts.slice(1, -1).map(t => `Then: ${t}. `).join('') + `And last: ${texts[texts.length - 1]}.`;
}
const toSet = (t: timelineSample.TimelineSample): TimelineSet => ({ title: t.title, kind: t.kind, events: t.events.map(([text, ref, era, e]) => ({ text, ref, era, e })) });
export type Prompt = string;

/** What a server is given: the payload plus the id and pack (for no-repeat memory and pack choice). */
export interface Served<P> { id: string; pack: string; ageTier: AgeTier; payload: P }
export interface Tiered<T> { easy: T[]; medium: T[]; hard: T[] }

// TONIGHT-ONLY (Dec 13 house test, owner): hide content-filter flags (birthdays, gambling, monsters,
// zombies, unicorn) by marking them cut. No text changed. Delete this regex and its use below to undo.
const TONIGHT_HIDE = /birthday|lottery|as a monster|zombie|millionaire|million dollars|unicorn/i;

function wrap<P>(game: string, pack: string, ageTier: AgeTier, list: readonly P[], notes = 'prototype sample'): ContentItem<P>[] {
  return list.map((payload, i) => ({
    id: `${game}/${pack}/${ageTier}/${i}`,
    game, pack, ageTier, payload,
    refs: (payload as { ref?: string }).ref ? [(payload as { ref?: string }).ref as string] : [],
    notes,
    status: (TONIGHT_HIDE.test(JSON.stringify(payload)) ? 'cut' : 'draft') as Status,
    reviewedBy: null,
    reviewedAt: null,
  }));
}

const tiered = <P>(game: string, pack: string, t: Tiered<P>) =>
  [...wrap(game, pack, 'easy', t.easy), ...wrap(game, pack, 'medium', t.medium), ...wrap(game, pack, 'hard', t.hard)];

const toQuote = (q: quoteSample.QuoteSample): QuoteItem => ({
  ref: q.ref, speaker: q.speaker, wrong: [...q.wrong], ...(q.to ? { to: q.to, toWrong: [...q.toWrong!] } : {}), context: q.context,
  quote: { FE: quoteSample.fe(q.WEB), ASV: q.ASV, WEB: q.WEB, KJV: q.KJV },
});

const toVerse = (v: verseSample.VerseSample): VerseItem => ({
  ref: v.ref, book: v.book, text: { FE: verseSample.fe(v.WEB), ASV: v.ASV, WEB: v.WEB, KJV: v.KJV }, ...(v.blank ? { blank: v.blank } : {}),
});

/** Every item in the library, any status. */
export const LIBRARY = {
  familyTrivia: tiered<QuizItem>('family-trivia', 'sample', famSample.trivia),
  mysteryBox: wrap<DecoyItem>('mystery-box', 'sample', 'all', famSample.decoy),
  doodle: wrap<Prompt>('doodle-duel', 'sample', 'all', famSample.doodle),
  sketch: wrap<SketchWord>('sketch-guess', 'sample', 'all', famSample.sketch),
  // Most Likely To packs: Classic (these samples) and Friends (owner writes it). The Spicy pack is gone.
  mostLikely: wrap<Prompt>('most-likely', 'classic', 'all', famSample.mostLikely),
  guesstimate: wrap<GuessItem>('guesstimate', 'sample', 'all', famSample.guesstimate),
  bibleTrivia: tiered<QuizItem>('bible-trivia', 'sample', bibleSample.trivia),
  /** Finish the Verse (Phase 7c DRAFT): Kids, Teens and Adults verses in Family Edition, ASV, WEB and KJV. */
  verses: tiered<VerseItem>('finish-verse', 'sample', {
    easy: verseSample.easy.map(toVerse), medium: verseSample.medium.map(toVerse), hard: verseSample.hard.map(toVerse),
  }),
  /** Who Said It? (Phase 7d DRAFT): Kids, Teens and Adults quotes in Family Edition, ASV, WEB and KJV. */
  whoSaid: tiered<QuoteItem>('who-said-it', 'sample', { easy: quoteSample.easy.map(toQuote), medium: quoteSample.medium.map(toQuote), hard: quoteSample.hard.map(toQuote) }),
  spotReal: wrap<DecoyItem>('spot-the-real-one', 'sample', 'all', bibleSample.spotReal),
  bibleSketch: wrap<SketchWord>('bible-sketch', 'sample', 'all', bibleSample.sketch),
  /** Story chains for Bible Sketch: none yet (the owner writes and approves them). */
  bibleChains: [] as ContentItem<StoryChain>[],
  /** Bible Timeline (Phase 7e DRAFT): book packs Old Testament, New Testament and Whole Bible. */
  bibleTimeline: [
    ...wrap<TimelineSet>('bible-timeline', 'old-testament', 'all', timelineSample.oldTestament.map(toSet)),
    ...wrap<TimelineSet>('bible-timeline', 'new-testament', 'all', timelineSample.newTestament.map(toSet)),
    ...wrap<TimelineSet>('bible-timeline', 'whole-bible', 'all', timelineSample.wholeBible.map(toSet)),
  ],
  /** Memory verses for Bible Trivia: none yet (the owner writes and approves them). */
  memoryVerses: [] as ContentItem<MemoryVerse>[],
  /** Secret questions players answer in the lobby (family side; faith-life questions are the owner's to write). */
  lobby: wrap<Prompt>('lobby', 'family', 'all', lobbySample, 'Phase 2 draft for owner review'),
  /** Number questions in the lobby, for Guesstimate's room question. */
  lobbyNumbers: wrap<LobbyNumber>('lobby', 'numbers', 'all', lobbyNumberSample, 'Phase 7b draft for owner review'),
};

export interface LoadOptions { includeDrafts: boolean }

const servable = (s: Status, o: LoadOptions) => s === 'approved' || (o.includeDrafts && s === 'draft');

const serve = <P>(x: ContentItem<P>): Served<P> => ({ id: x.id, pack: x.pack, ageTier: x.ageTier, payload: x.payload });

function pick<P>(items: ContentItem<P>[], o: LoadOptions): Served<P>[] {
  return items.filter(x => servable(x.status, o)).map(serve);
}
function pickTiered<P>(items: ContentItem<P>[], o: LoadOptions): Tiered<Served<P>> {
  const ok = pick(items, o);
  return {
    easy: ok.filter(x => x.ageTier === 'easy'),
    medium: ok.filter(x => x.ageTier === 'medium'),
    hard: ok.filter(x => x.ageTier === 'hard'),
  };
}

/** What a server is allowed to use. `fix` and `cut` are never served. */
export function loadContent(o: LoadOptions) {
  const L = LIBRARY;
  return {
    family: {
      trivia: pickTiered(L.familyTrivia, o),
      decoy: pick(L.mysteryBox, o),
      doodle: pick(L.doodle, o),
      sketch: pick(L.sketch, o),
      mostLikely: pick(L.mostLikely, o),
      guesstimate: pick(L.guesstimate, o),
    },
    bible: {
      trivia: pickTiered(L.bibleTrivia, o),
      verses: pickTiered(L.verses, o),
      whoSaid: pickTiered(L.whoSaid, o),
      decoy: pick(L.spotReal, o),
      sketch: pick(L.bibleSketch, o),
      chains: pick(L.bibleChains, o),
      timeline: pick(L.bibleTimeline, o),
      memory: pick(L.memoryVerses, o),
    },
    lobby: pick(L.lobby, o),
    lobbyNumbers: pick(L.lobbyNumbers, o),
  };
}

/** The packs a game can serve, in library order (for the host's pack picker). */
export function packsOf(game: string, o: LoadOptions): string[] {
  const out: string[] = [];
  for (const list of Object.values(LIBRARY) as ContentItem<unknown>[][]) {
    for (const x of list) if (x.game === game && servable(x.status, o) && !out.includes(x.pack)) out.push(x.pack);
  }
  return out;
}
export type Content = ReturnType<typeof loadContent>;
