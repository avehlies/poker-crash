import type { Position } from '../core';
import type { Direction } from './types';

export function moveCursor(cursor: Position, dir: Direction, columns: number, rows: number): Position {
  const col = cursor.col + (dir === 'right' ? 1 : dir === 'left' ? -1 : 0);
  const row = cursor.row + (dir === 'up' ? 1 : dir === 'down' ? -1 : 0);
  return { col: clamp(col, columns - 1), row: clamp(row, rows - 1) };
}

/** The tide rose a row: stay on the same tiles. */
export function followTide(cursor: Position, rows: number): Position {
  return { col: cursor.col, row: clamp(cursor.row + 1, rows - 1) };
}

export function clamp(value: number, max: number): number {
  return Math.max(0, Math.min(max, value));
}
