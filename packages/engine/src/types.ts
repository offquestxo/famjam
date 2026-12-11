import type { Translation } from '@famjam/content';
import type { Served } from '@famjam/content';

// Room + game state types. Everything here is plain JSON: no Maps, Sets,
// functions or class instances, so it can be saved to Durable Object storage
// and restored after the room hibernates.

export type Age = 'kid' | 'teen' | 'adult';

export interface Player {
  id: string;
  name: string;
  /** Avatar slot 0–15 (owner's illustrated characters; also the PartyKart driver). */
  avatar: number;
  /** Fallback glyph for the avatar slot, used until its art exists. */
  emoji: string;
  color: string;
  age: Age;
  score: number;
  connected: boolean;
  /** Id of the connection currently speaking for this player (null when away). */
  conn: string | null;
  /** Team index (0 or 1) when teams are on. */
  team: number | null;
  /** Lobby question this player is being asked (content id), or null. */
  lobbyQ: string | null;
  /** Secret lobby answers. Kept in the room only; later games use them for family rounds. */
  answers: LobbyAnswer[];
}
export interface LobbyAnswer { id: string; q: string; a: string; /** Number questions: the answer as a number. */ n?: number }
export interface PlayerSub { id: string; name: string; avatar: number; emoji: string; color: string }
export interface PlayerPub extends PlayerSub { age: Age; score: number; connected: boolean; team: number | null }

export type KartMode = 'race' | 'balloon' | 'coins';
export type KartTrack = 'meadow' | 'beach' | 'snow' | 'candy' | 'desert' | 'space';
export type TeamMode = 'off' | 'age' | 'random' | 'choose';
export interface Settings {
  /** Off, Kids vs Adults (teens join the kids), random, or players choose. */
  teams: TeamMode;
  units: 'imperial' | 'metric';
  /** Bible version (owner, Phase 7c): Family Edition (default), ASV, WEB or KJV. */
  translation: Translation;
  divineName: 'Jehovah' | 'Yahweh';
  /** Doodle Duel draw time in seconds; 0 = until everyone submits. */
  doodleTime: 0 | 60 | 80;
  /** PartyKart (owner, Phase 8b): Race, Balloon Pop or Coin rush, and the track (Random by default). */
  kartMode: KartMode;
  kartTrack: 'random' | KartTrack;
  /** Packs turned off, per game key. New packs are on by default. */
  packsOff: Record<string, string[]>;
}

export type CustomKind = 'fact' | 'joke' | 'word' | 'prompt';
/** Family custom content (facts, inside jokes, words, prompts). Saved on the TV device between rooms. */
export interface CustomItem {
  id: string; kind: CustomKind; text: string; by: 'host' | 'player';
  /** The player who added it, for Most Likely To's Who wrote this? round. Room only: never saved on the TV. */
  pid?: string;
}

export interface TeamScore { id: number; name: string; color: string; score: number; members: string[] }
export interface AwardWon { title: string; desc: string; player: PlayerSub }

export interface Timer { at: number; key: string }

export interface FinalInfo {
  game: string; key: string; emoji: string; category: 'Family' | 'Bible'; board: PlayerPub[];
  awards: AwardWon[]; teams: TeamScore[] | null;
  /** Most Likely To: every title each player earned. */
  yearbook?: { player: PlayerSub; titles: string[] }[];
}

export interface RoomState {
  v: 2;
  code: string;
  hostToken: string;
  /** mulberry32 state; advanced on every random draw. */
  seed: number;
  /** Timer multiplier (<1 in tests). */
  speed: number;
  /** Serve draft (unreviewed) content. Local dev/tests only. */
  drafts: boolean;
  /** Insertion order matters (colours, leader, tie order), so an array. */
  players: Player[];
  state: 'lobby' | 'game' | 'final';
  gameKey: string | null;
  game: any;
  final: FinalInfo | null;
  /** Pending deadlines. The Durable Object sets one alarm for the earliest. */
  timers: Timer[];
  leaderId: string | null;
  lastActive: number;
  hostConnected: boolean;
  totals: Record<string, number>;
  settings: Settings;
  custom: CustomItem[];
  /** No-repeat memory: content ids already played, per game key. Mirrored to the TV device. */
  seen: Record<string, string[]>;
  /** The TV has sent its saved memory (settings, custom content, seen lists) for this room. */
  restored: boolean;
  /** Per-player stats for this game's awards. */
  stats: Record<string, Record<string, number>>;
  /** Last reaction time per player (rate limit). */
  reactAt: Record<string, number>;
  /**
   * Large, immutable values (drawings, sketch strokes). Stored under their own
   * storage keys, and replaced (never mutated) so a changed value is a new reference.
   */
  blobs: Record<string, unknown>;
}

export type Effect =
  | { t: 'toHost'; evt: string; data: unknown }
  | { t: 'toPlayer'; pid: string; evt: string; data: unknown }
  | { t: 'kick'; pid: string; conn: string | null }
  | { t: 'destroy' };

export type By = { role: 'host' } | { role: 'player'; pid: string };

export interface JoinData { name?: unknown; avatar?: unknown; emoji?: unknown; age?: unknown; pid?: unknown }

export type RoomEvent =
  | { t: 'hostConnect'; now: number }
  | { t: 'hostDisconnect'; now: number }
  | { t: 'join'; now: number; conn: string; data: JoinData }
  | { t: 'leave'; now: number; conn: string; pid: string }
  | { t: 'control'; now: number; by: By; msg: any }
  | { t: 'act'; now: number; pid: string; msg: any }
  /** Player actions outside games: lobby answers, team pick, custom content. */
  | { t: 'lobby'; now: number; pid: string; msg: any }
  /** Floating emoji reaction. */
  | { t: 'react'; now: number; pid: string; msg: any }
  | { t: 'fast'; now: number; pid: string; msg: any }
  | { t: 'hostact'; now: number; msg: any }
  /** High-frequency TV → phones relay (PartyKart state ~10 Hz). Never saved, never a view broadcast. */
  | { t: 'hostfast'; now: number; msg: any }
  | { t: 'tick'; now: number };

export interface Result {
  state: RoomState;
  effects: Effect[];
  /** Views changed: send fresh views to everyone. */
  broadcast: boolean;
  /** Save now ('now'), soon ('lazy', high-frequency input) or not at all. */
  persist: 'now' | 'lazy' | 'none';
  /** Answer to a request (join, control): delivered to the sender only. */
  reply?: unknown;
}

/** What a game sees of the room. Built fresh for every event. */
export interface Api {
  readonly now: number;
  readonly speed: number;
  T(ms: number): number;
  rng(): number;
  players(): Player[];
  connectedPlayers(): Player[];
  player(id: string): Player | undefined;
  leaderboard(): PlayerPub[];
  timer(ms: number, key: string): void;
  clearTimers(): void;
  toHost(evt: string, data: unknown): void;
  toPlayer(pid: string, evt: string, data: unknown): void;
  /** End the game; `extra` adds game-specific parts to the final screen (e.g. Most Likely To's yearbook). */
  end(extra?: Pick<FinalInfo, 'yearbook'>): void;
  blob<T>(key: string): T | undefined;
  setBlob(key: string, value: unknown): void;
  readonly settings: Settings;
  /**
   * n content payloads for this game: only from packs the host has on, unseen items first.
   * When a pack runs out, its seen list starts over.
   */
  draw<P>(items: readonly Served<P>[], n: number): P[];
  /** The family's own content of one kind (host/player added), e.g. custom drawing words. */
  custom(kind: CustomKind): CustomItem[];
  /** Record an award stat: add (default), or keep the min/max value seen. */
  stat(pid: string, key: string, n: number, mode?: 'add' | 'min' | 'max'): void;
}

export interface GameHandlers {
  start(): void;
  onTimer(key: string): void;
  skip?(): void;
  /** Return false when nothing changed (no broadcast). */
  onAction(pid: string, msg: any): boolean | void;
  /** High-frequency input. Return true when state changed and should be saved (lazily). */
  onFast?(pid: string, msg: any): boolean | void;
  onHostAction?(msg: any): boolean | void;
  /** High-frequency message from the TV, relayed to phones with toPlayer. */
  onHostFast?(msg: any): void;
  onPlayerJoin?(pid: string): void;
  onPlayerLeave?(pid: string): void;
  onHostReconnect?(): void;
  hostView(): any;
  playerView(pid: string): any;
}

/** A game mechanic: `init` makes the starting state, `bind` gives handlers over that state. */
export interface GameEngine<S = any> {
  init(api: Api): S;
  bind(s: S, api: Api): GameHandlers;
}
