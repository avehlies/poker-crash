import type { Command, GameState, Position, Tile } from '../core';
import { clamp } from './cursor';

/** A tile (by id) on its way to a column. Only the latest target is kept. */
export interface Slide {
  id: number;
  target: number;
  /** A finger or mouse still holds the tile: wait for a blocked way to open. */
  held?: boolean;
}

const movesSpent = ({ config, moves }: GameState) =>
  config.mode === 'puzzle' && config.moveLimit !== null && moves >= config.moveLimit;

export function findTile(state: GameState, id: number): (Position & { tile: Tile }) | null {
  const { columns } = state.config;
  const index = state.board.findIndex((tile) => tile?.id === id);
  if (index < 0) return null;
  const col = index % columns;
  return { col, row: (index - col) / columns, tile: state.board[index] as Tile };
}

/** A new slide one column further than the tile's current goal. */
export function nudge(state: GameState, pending: Slide | null, id: number, dir: -1 | 1): Slide | null {
  const found = findTile(state, id);
  if (!found) return null;
  const base = pending?.id === id ? pending.target : found.col;
  return { id, target: clamp(base + dir, state.config.columns - 1) };
}

/**
 * The command to issue this tick, at most one cell. `done` means the slide is
 * over: it arrived, or the tile can no longer get there.
 */
export function advanceSlide(state: GameState, slide: Slide): { command: Command | null; done: boolean; blocked?: -1 | 1 } {
  const found = findTile(state, slide.id);
  const stop = { command: null, done: true };
  const wait = { command: null, done: false };
  if (!found || movesSpent(state)) return stop;
  const { col, row, tile } = found;
  if (tile.phase === 'move') return wait;
  if (col === slide.target) return stop;
  const dir = slide.target > col ? 1 : -1;
  /** Stops here, and says which way the tile could not go. */
  const refuse = { ...stop, blocked: dir as -1 | 1 };
  if (tile.coat === 'kelp' || tile.phase === 'lock' || tile.phase === 'fall') return refuse;
  const other = state.board[row * state.config.columns + col + dir];
  if (other?.coat === 'kelp') return refuse;
  if (other?.phase === 'lock' || other?.phase === 'fall') return slide.held ? wait : refuse;
  if (other?.phase === 'move') return wait;
  return { command: { type: 'move', col, row, dir }, done: false };
}
