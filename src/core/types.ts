import type { GameConfig } from './config';

export interface Card {
  id: number;
  /** 0..4 = 10, J, Q, K, A */
  rank: number;
  /** 0..3 */
  suit: number;
  /** Level twist covering, removed by a hand clearing orthogonally beside it. */
  coat: Coat | null;
}

/** 'kelp' cannot be moved; 'ice' takes no part in hands. */
export type Coat = 'kelp' | 'ice';

export type Mode = 'endless' | 'sprint' | 'puzzle';
export type Twist = 'none' | 'kelp' | 'surge' | 'ice';
/** Why a game is over. 'tide' is the loss reported by the gameOver event. */
export type FinishReason = 'time' | 'solved' | 'stuck' | 'tide';
export type SwellAction = 'break' | 'slow' | 'crash';

/** One cell of a given starting board. Ids are assigned by createGame. */
export interface LayoutCell {
  rank: number;
  suit: number;
  coat?: Coat | null;
}

/** Rows from top to bottom, each exactly `columns` wide. They rest on the floor. */
export type Layout = readonly (readonly (LayoutCell | null)[])[];

export type Phase = 'settled' | 'move' | 'hang' | 'fall' | 'lock';

export interface Tile extends Card {
  phase: Phase;
  /** Ticks left in the current move, hang, fall step or lock. 0 when settled. */
  timer: number;
  /** Chain mark: set when a clear removed a tile below this one. */
  chain: boolean;
}

export interface Position {
  col: number;
  /** 0 is the bottom row. */
  row: number;
}

export interface GameState {
  config: GameConfig;
  tick: number;
  rng: number;
  nextId: number;
  /** Length columns * rows, indexed row * columns + col. */
  board: (Tile | null)[];
  /** Preview of the row that will enter at the bottom. */
  nextRow: Card[];
  /** With sharedRows, the last rows dealt (oldest first, uncoated); else empty. */
  dealt: Card[][];
  /** Tide progress toward the next row, 0..ROW_UNITS. */
  rise: number;
  raising: boolean;
  level: number;
  /** Tiles removed by hands; the only removals that count toward levels. */
  cleared: number;
  /** Tiles removed by the break command. */
  broken: number;
  /** Tiles washed away by the crash command. */
  washed: number;
  score: number;
  /** Swell meter, 0..config.swellMax. */
  swell: number;
  /** Ticks of the slow command left, 0 when off. */
  slow: number;
  /** Accepted move commands. */
  moves: number;
  /** Surge twist: ticks until the next surge, and surge rows still to rise. */
  surge: { timer: number; rows: number };
  chain: number;
  /** Danger countdown, or null when the top row is safe. */
  danger: number | null;
  over: boolean;
  /** Null while playing; set together with `over`. */
  finished: FinishReason | null;
  /** Versus only: attacks waiting to drop, oldest first, and their own random stream. */
  incoming?: { waiting: { count: number; timer: number }[]; rng: number };
}

export type Command =
  | { type: 'move'; col: number; row: number; dir: -1 | 1 }
  | { type: 'raise'; held: boolean }
  | { type: 'break'; col: number; row: number }
  | { type: 'slow' }
  | { type: 'crash' }
  /** Versus: an attack of `count` frozen tiles from the other board. */
  | { type: 'receive'; count: number };

export type HandType = 'kind' | 'flush' | 'fullHouse' | 'straight' | 'royalFlush';

export interface MatchedHand {
  type: HandType;
  cells: Position[];
  ids: number[];
  /** Points awarded, multiplier included. */
  points: number;
  multiplier: number;
}

export type GameEvent =
  | { type: 'moved'; id: number; from: Position; to: Position }
  | { type: 'landed'; id: number; col: number; row: number }
  | { type: 'matched'; hands: MatchedHand[]; chain: number }
  | { type: 'cleared'; ids: number[]; cells: Position[] }
  | { type: 'chainAdvanced'; chain: number }
  | { type: 'chainEnded'; chain: number }
  | { type: 'rowAdded'; ids: number[] }
  | { type: 'levelUp'; level: number }
  /** Versus: tiles to send, after any that were used up cancelling what was waiting. */
  | { type: 'attack'; count: number }
  /** Versus: frozen tiles have appeared at the top. */
  | { type: 'dropped'; ids: number[] }
  | { type: 'dangerStarted' }
  | { type: 'dangerEnded' }
  | { type: 'gameOver'; score: number }
  | { type: 'broken'; id: number; col: number; row: number }
  | { type: 'slowStarted'; ticks: number }
  | { type: 'slowEnded' }
  /** Positions are those before the shift; every other tile moved down `rows`. */
  | { type: 'crashed'; ids: number[]; rows: number }
  | { type: 'swellReady'; action: SwellAction; swell: number }
  | { type: 'surgeWarning'; ticks: number; rows: number }
  | { type: 'thawed'; ids: number[]; cells: Position[] }
  | { type: 'untangled'; ids: number[]; cells: Position[] }
  | { type: 'finished'; reason: Exclude<FinishReason, 'tide'>; score: number };
