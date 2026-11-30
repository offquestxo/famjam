// Room + game state types. Everything here is plain JSON: no Maps, Sets,
// functions or class instances, so it can be saved to Durable Object storage
// and restored after the room hibernates.

export type Age = 'kid' | 'teen' | 'adult';

export interface Player {
  id: string;
  name: string;
  emoji: string;
  color: string;
  age: Age;
  score: number;
  connected: boolean;
  /** Id of the connection currently speaking for this player (null when away). */
  conn: string | null;
}
export interface PlayerSub { id: string; name: string; emoji: string; color: string }
export interface PlayerPub extends PlayerSub { age: Age; score: number; connected: boolean }

export interface Timer { at: number; key: string }

export interface FinalInfo { game: string; emoji: string; board: PlayerPub[] }

export interface RoomState {
  v: 1;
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

export interface JoinData { name?: unknown; emoji?: unknown; age?: unknown; pid?: unknown }

export type RoomEvent =
  | { t: 'hostConnect'; now: number }
  | { t: 'hostDisconnect'; now: number }
  | { t: 'join'; now: number; conn: string; data: JoinData }
  | { t: 'leave'; now: number; conn: string; pid: string }
  | { t: 'control'; now: number; by: By; msg: any }
  | { t: 'act'; now: number; pid: string; msg: any }
  | { t: 'fast'; now: number; pid: string; msg: any }
  | { t: 'hostact'; now: number; msg: any }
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
  end(): void;
  blob<T>(key: string): T | undefined;
  setBlob(key: string, value: unknown): void;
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
