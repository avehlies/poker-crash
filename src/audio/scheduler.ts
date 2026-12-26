/**
 * Look-ahead step clock. Times come from step numbers, never from adding up
 * intervals, so there is no drift. It knows nothing about Web Audio.
 */

/** A step later than this is dropped instead of played late. */
const LATE_TOLERANCE = 0.02;

export interface StepClock {
  /** Audio time of step 0. */
  readonly start: number;
  readonly stepSeconds: number;
  /** Next step to be emitted. */
  readonly next: number;
  timeOf(step: number): number;
  /** Emits every step due before `now + horizon` exactly once, in order. */
  pump(now: number, horizon: number, emit: (step: number, time: number) => void): void;
  /** First bar line at or after `time`. */
  barAfter(time: number): number;
}

export function createStepClock(
  start: number,
  bpm: number,
  swing: number,
  stepsPerBar = 16,
): StepClock {
  const stepSeconds = 60 / bpm / 4;
  let next = 0;
  const timeOf = (step: number) => start + (step + (step % 2 ? swing : 0)) * stepSeconds;
  return {
    start,
    stepSeconds,
    get next() {
      return next;
    },
    timeOf,
    pump(now, horizon, emit) {
      // After a stall, jump to the present rather than bursting through the backlog.
      if (timeOf(next) < now - LATE_TOLERANCE) {
        next = Math.max(next, Math.floor((now - start) / stepSeconds));
        while (timeOf(next) < now) next++;
      }
      while (timeOf(next) < now + horizon) {
        emit(next, timeOf(next));
        next++;
      }
    },
    barAfter(time) {
      const bar = stepsPerBar * stepSeconds;
      return start + Math.max(0, Math.ceil((time - start) / bar - 1e-9)) * bar;
    },
  };
}
