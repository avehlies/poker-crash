import type { Direction } from './types';

export const ENGAGE = 0.5;
export const RELEASE = 0.35;
/** How much the other axis must lead before the direction switches. */
const SWITCH_MARGIN = 0.15;

/**
 * Radial deadzone with hysteresis: a stick engages past ENGAGE, stays engaged
 * until it drops below RELEASE, and keeps its axis near the diagonals.
 * Gamepad y is positive downwards.
 */
export function stickDirection(x: number, y: number, previous: Direction | null): Direction | null {
  const magnitude = Math.hypot(x, y);
  if (!(magnitude >= (previous ? RELEASE : ENGAGE))) return null;
  const wasHorizontal = previous === 'left' || previous === 'right';
  const bias = previous ? (wasHorizontal ? SWITCH_MARGIN : -SWITCH_MARGIN) : 0;
  if (Math.abs(x) + bias >= Math.abs(y)) return x < 0 ? 'left' : 'right';
  return y < 0 ? 'up' : 'down';
}

const HAT: readonly Direction[] = ['up', 'up', 'right', 'down', 'down', 'down', 'left', 'up'];

/** Non-standard d-pads often report one axis: -1 (up) clockwise to 1, out of range when idle. */
export function hatDirection(value: number | undefined): Direction | null {
  if (value === undefined || !(value >= -1.01 && value <= 1.01)) return null;
  const index = Math.round((value + 1) * 3.5);
  // Reject values that are not on a hat position, such as a centred analogue axis.
  if (Math.abs((value + 1) * 3.5 - index) > 0.1) return null;
  return HAT[index] ?? null;
}
