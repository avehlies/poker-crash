import type { Direction } from '../input/types';

/** The next focused item in a vertical or horizontal menu; wraps around. */
export function nextFocus(current: number, count: number, dir: Direction): number {
  if (count === 0) return -1;
  if (current < 0) return 0;
  const delta = dir === 'up' || dir === 'left' ? -1 : 1;
  return (current + delta + count) % count;
}

export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

/**
 * Moving in a grid: up and down go to the closest item in the nearest row that
 * way, wrapping to the far end; left and right step through in order.
 */
export function gridFocus(boxes: readonly Box[], current: number, dir: Direction): number {
  const from = boxes[current];
  if (!from || dir === 'left' || dir === 'right') return nextFocus(current, boxes.length, dir);
  const down = dir === 'down';
  const cx = (b: Box) => b.x + b.width / 2;
  const cy = (b: Box) => b.y + b.height / 2;
  const beyond = boxes
    .map((_, i) => i)
    .filter((i) => (down ? cy(boxes[i]!) > from.y + from.height : cy(boxes[i]!) < from.y));
  const pool = beyond.length > 0 ? beyond : boxes.map((_, i) => i).filter((i) => Math.abs(cy(boxes[i]!) - cy(from)) > from.height / 2);
  if (pool.length === 0) return nextFocus(current, boxes.length, dir);
  // Going on: the nearest row that way. Wrapping: the row at the other end. Both are the
  // topmost of the pool going down, and the lowest going up.
  const sign = down ? 1 : -1;
  const row = Math.min(...pool.map((i) => sign * cy(boxes[i]!)));
  return pool
    .filter((i) => sign * cy(boxes[i]!) - row < from.height / 2)
    .reduce((best, i) => (Math.abs(cx(boxes[i]!) - cx(from)) < Math.abs(cx(boxes[best]!) - cx(from)) ? i : best), pool.find((i) => sign * cy(boxes[i]!) - row < from.height / 2)!);
}
