/**
 * Decides how much to draw. Tier 0 is everything; 1 holds the scenery still;
 * 2 also draws at a lower resolution. On 'auto' it starts at 0 and steps down,
 * never back up, when play cannot keep up with the display. Pure.
 */
export const GRAPHICS = ['auto', 'full', 'saver'] as const;
export type Graphics = (typeof GRAPHICS)[number];
export type Tier = 0 | 1 | 2;

/** Battery saver draws every other frame of a 60 Hz screen. */
export const SAVER_DRAW_MS = 30;
/** Frames judged at a time, and frames let pass after a change. */
export const WINDOW = 120;
export const SETTLE = 60;
/** A gap this long is a hidden tab or a stall, not a slow device. */
const PAUSE_MS = 250;

const median = (values: number[]) => [...values].sort((a, b) => a - b)[values.length >> 1]!;

export function createQuality() {
  let choice: Graphics = 'auto';
  let reached: Tier = 0;
  /** How often the display refreshes, seen while nothing was being drawn. */
  const idle: number[] = [];
  let slow: number[] = [];
  let settling = SETTLE;

  return {
    get tier(): Tier {
      return choice === 'full' ? 0 : choice === 'saver' ? 2 : reached;
    },
    choose(next: Graphics) {
      choice = next;
      this.interrupt();
    },
    /** Play stopped or the picture was rebuilt: start judging afresh. */
    interrupt() {
      slow = [];
      settling = SETTLE;
    },
    /** A frame that followed one where nothing was drawn. */
    idle(ms: number) {
      if (ms <= 0 || ms >= PAUSE_MS) return;
      idle.push(ms);
      if (idle.length > 40) idle.shift();
    },
    /** The time between two drawn frames of play. True if the tier stepped down. */
    drawn(ms: number): boolean {
      if (choice !== 'auto' || reached === 2 || ms <= 0 || ms >= PAUSE_MS) return false;
      if (settling > 0) {
        settling--;
        return false;
      }
      slow.push(ms);
      if (slow.length < WINDOW) return false;
      // Under about 40 frames a second, or well under a display that is itself slower (low power mode).
      const display = idle.length ? Math.min(34, median(idle)) : 1000 / 60;
      const behind = median(slow) > Math.max(25, display * 1.4);
      slow = [];
      if (!behind) return false;
      reached++;
      settling = SETTLE;
      return true;
    },
  };
}
