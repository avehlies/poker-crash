import type { Direction } from '../input/types';

/** The next focused item in a vertical or horizontal menu; wraps around. */
export function nextFocus(current: number, count: number, dir: Direction): number {
  if (count === 0) return -1;
  if (current < 0) return 0;
  const delta = dir === 'up' || dir === 'left' ? -1 : 1;
  return (current + delta + count) % count;
}
