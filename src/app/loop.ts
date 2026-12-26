export const TICK_MS = 1000 / 60;
export const MAX_TICKS_PER_FRAME = 5;

/** Fixed-step accumulator, independent of the display's refresh rate. */
export function createAccumulator() {
  let pending = 0;
  return {
    /** Ticks to run for a frame that took `elapsedMs`. Time beyond the clamp is dropped. */
    advance(elapsedMs: number): number {
      pending += Math.max(0, elapsedMs);
      // The small allowance stops a 60 Hz display from alternating 0 and 2 ticks.
      let ticks = Math.floor((pending + 0.5) / TICK_MS);
      if (ticks > MAX_TICKS_PER_FRAME) {
        ticks = MAX_TICKS_PER_FRAME;
        pending = 0;
      } else pending -= ticks * TICK_MS;
      return ticks;
    },
    /** Progress towards the next tick, 0..1, for interpolation. */
    get alpha() {
      return Math.min(1, Math.max(0, pending / TICK_MS));
    },
    reset() {
      pending = 0;
    },
  };
}
