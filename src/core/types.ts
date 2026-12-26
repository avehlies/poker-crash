import type { GameConfig } from './config';

export interface Card {
  id: number;
  /** 0..4 = 10, J, Q, K, A */
  rank: number;
  /** 0..3 */
  suit: number;
}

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
  /** Tide progress toward the next row, 0..ROW_UNITS. */
  rise: number;
  raising: boolean;
  level: number;
  cleared: number;
  score: number;
  chain: number;
  /** Danger countdown, or null when the top row is safe. */
  danger: number | null;
  over: boolean;
}

export type Command =
  | { type: 'move'; col: number; row: number; dir: -1 | 1 }
  | { type: 'raise'; held: boolean };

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
  | { type: 'dangerStarted' }
  | { type: 'dangerEnded' }
  | { type: 'gameOver'; score: number };
