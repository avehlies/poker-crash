/** Held-direction auto repeat: fires on press, after a delay, then steadily. */
export interface Repeater<T> {
  held: T | null;
  next: number;
  /** Set on a screen change: ignore what is held until it is released. */
  blocked: boolean;
}

export const createRepeater = <T>(): Repeater<T> => ({ held: null, next: 0, blocked: false });

export function repeat<T>(r: Repeater<T>, value: T | null, now: number, delay: number, interval: number): T | null {
  if (value === null) {
    r.held = null;
    r.blocked = false;
    return null;
  }
  if (r.blocked) return null;
  if (value !== r.held) {
    r.held = value;
    r.next = now + delay;
    return value;
  }
  if (now < r.next) return null;
  // Never burst after a stall.
  r.next = Math.max(r.next + interval, now + interval / 2);
  return value;
}
