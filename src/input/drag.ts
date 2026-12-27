import type { GameState, Position } from '../core';
import { clamp } from './cursor';
import type { Slide } from './slider';

/** Where the board is drawn, in CSS pixels relative to the canvas. */
export interface BoardGeometry {
  x: number;
  /** y of the waterline: the bottom edge of row 0 when the tide is at rest. */
  waterline: number;
  cell: number;
  /** How far the tide has lifted the rows, in rows. */
  offset: number;
}

/** The board cell under a point, or null outside the playable board. */
export function cellAt(geometry: BoardGeometry, x: number, y: number, columns: number, rows: number): Position | null {
  const col = Math.floor((x - geometry.x) / geometry.cell);
  const row = Math.floor((geometry.waterline - y) / geometry.cell - geometry.offset);
  if (col < 0 || col >= columns || row < 0 || row >= rows) return null;
  return { col, row };
}

/** How far above a tile, in cells, a press still takes hold of it. */
const REACH = 0.35;

/**
 * The cell a press means: the one under it, or the tile just below when the
 * press lands on empty water a little above it, as a fingertip often does.
 */
export function pressedCell(state: GameState, geometry: BoardGeometry, x: number, y: number): Position | null {
  const { columns, rows } = state.config;
  const filled = (cell: Position | null) => !!cell && !!state.board[cell.row * columns + cell.col];
  const under = cellAt(geometry, x, y, columns, rows);
  if (filled(under)) return under;
  const below = cellAt(geometry, x, y + geometry.cell * REACH, columns, rows);
  return filled(below) ? below : under;
}

/** The column under x, clamped so dragging past the edge means the edge. */
export function columnAt(geometry: BoardGeometry, x: number, columns: number): number {
  return clamp(Math.floor((x - geometry.x) / geometry.cell), columns - 1);
}

export interface Drag {
  pointerId: number;
  tileId: number;
  column: number;
}

/** Starts a drag if a tile is under the press. */
export function startDrag(state: GameState, pointerId: number, cell: Position | null): Drag | null {
  if (!cell) return null;
  const tile = state.board[cell.row * state.config.columns + cell.col];
  return tile ? { pointerId, tileId: tile.id, column: cell.col } : null;
}

/** A new target each time the pointer crosses into another column. */
export function dragTo(drag: Drag, column: number): Slide | null {
  if (column === drag.column) return null;
  drag.column = column;
  return { id: drag.tileId, target: column };
}
