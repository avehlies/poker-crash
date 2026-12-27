/**
 * A ghost to race: the score another run had at each moment of the same length
 * of play. Small enough to travel in a challenge link. Pure.
 */
import { TICKS_PER_SECOND } from '../core';

export type TimedMode = 'sprint' | 'endless';

const EVERY: Record<TimedMode, number> = { sprint: 5 * TICKS_PER_SECOND, endless: 10 * TICKS_PER_SECOND };
/** Three minutes of Sprint; a quarter of an hour of Endless. */
const MOST: Record<TimedMode, number> = { sprint: 36, endless: 90 };
/** Every score is a multiple of this, which keeps the link short. */
const UNIT = 100;

/** Samples the running score. `pace` is added to in place. */
export function recordPace(pace: number[], mode: TimedMode, tick: number, score: number): void {
  if (tick % EVERY[mode] === 0 && pace.length < MOST[mode]) pace.push(score);
}

/** What the ghost had by `tick`, which only changes as each sample comes due. */
export function ghostScore(pace: readonly number[], mode: TimedMode, tick: number, final: number): number {
  const done = Math.floor(tick / EVERY[mode]);
  if (done === 0) return 0;
  if (done <= pace.length) return pace[done - 1]!;
  return final;
}

/** The points gained in each stretch, in hundreds, base 36. */
export const encodePace = (pace: readonly number[]) =>
  pace
    .map((score, i) => Math.round((score - (pace[i - 1] ?? 0)) / UNIT).toString(36))
    .join('.')
    // Past its last sample a ghost holds its final score, so a flat end says nothing.
    .replace(/(\.0)+$/, '');

/** Null for anything `encodePace` could not have made. */
export function decodePace(text: string, mode: TimedMode): number[] | null {
  const parts = text.split('.');
  if (parts.length > MOST[mode] || !parts.every((part) => /^[0-9a-z]{1,4}$/.test(part))) return null;
  let total = 0;
  return parts.map((part) => (total += parseInt(part, 36) * UNIT));
}

export const isPace = (value: unknown, mode: TimedMode): value is number[] =>
  Array.isArray(value) && value.length <= MOST[mode] && value.every((n) => Number.isSafeInteger(n) && n >= 0);
