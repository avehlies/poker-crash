/** Daily Tide: everyone gets the same tiles each calendar day. Pure: callers pass dates or day numbers. */
import { createConfig, type GameConfig } from '../core';
import { THEMES, type ThemeId } from '../levels/themes';
import type { BestHand } from './bestHand';

/** Daily Tide #1: 26 December 2026. Months count from 0, as in Date. */
const FIRST = { year: 2026, month: 11, date: 26 };
const DAY_MS = 86_400_000;

/**
 * The day of the player's local calendar date; below 1 before #1. Counted
 * between UTC midnights, so daylight saving never shifts it.
 */
export function dayNumber(date: Date): number {
  const local = Date.UTC(date.getFullYear(), date.getMonth(), date.getDate());
  return (local - Date.UTC(FIRST.year, FIRST.month, FIRST.date)) / DAY_MS + 1;
}

/** The local date of a day, at noon. */
export const dateOfDay = (day: number) => new Date(FIRST.year, FIRST.month, FIRST.date + day - 1, 12);

/** The day to offer now. */
export const currentDay = (date: Date) => Math.max(1, dayNumber(date));

export const isLate = (day: number, today: number) => day < today;

/**
 * The first day of the gentler tide: 30 December 2026. Rules go by the day, so
 * nobody's day changes under them, and an older run still replays as it was played.
 */
export const EASED_DAY = 5;

/** The rules of a day's tide. */
export const dailyConfig = (day: number): GameConfig =>
  createConfig({
    mode: 'sprint',
    sharedRows: true,
    // The first row takes 7 seconds, not 6, and each level speeds up by less.
    ...(day >= EASED_DAY ? { rowTicks: 420, speedupPercent: 15 } : {}),
  });

/**
 * The day's seed, scrambled because Mulberry32 streams of related seeds can
 * overlap. Changing this or the dealing rules changes everyone's boards.
 */
export function dailySeed(day: number): number {
  let x = Math.imul(day, 0x9e3779b1) ^ 0x706f6b65;
  x = Math.imul(x ^ (x >>> 16), 0x85ebca6b);
  x = Math.imul(x ^ (x >>> 13), 0xc2b2ae35);
  return (x ^ (x >>> 16)) >>> 0;
}

/** Look and music only: the daily rules have no twist. */
export const dailyTheme = (day: number): ThemeId => THEMES[(day - 1) % THEMES.length]!.id;

export interface DailyResult {
  /** Score, chain and hand of the first finished run, the one that counts. */
  score: number;
  /** Best score of any run of the day, practice included. */
  best: number;
  chain: number;
  hand: BestHand | null;
  /** The counted run was not begun on its own day. */
  late: boolean;
  /** Points of the counted run in each stretch it survived, for the share text. */
  stretches?: number[];
}

export function recordDaily(
  results: Record<string, DailyResult>,
  day: number,
  { score, chain, hand, stretches }: Pick<DailyResult, 'score' | 'chain' | 'hand' | 'stretches'>,
  late: boolean,
): 'counted' | 'practice' {
  const result = results[day];
  if (result) {
    result.best = Math.max(result.best, score);
    return 'practice';
  }
  results[day] = { score, best: score, chain, hand, late, ...(stretches && { stretches }) };
  return 'counted';
}

/**
 * Streaks are of consecutive days played on time. Today may still be open, and
 * tomorrow may already be played (the local date moved back, as on a flight west).
 */
export function streaks(results: Record<string, DailyResult>, today: number) {
  const onTime = new Set(Object.keys(results).filter((day) => !results[day]!.late).map(Number));
  const endingAt = (day: number) => {
    let length = 0;
    while (onTime.has(day - length)) length++;
    return length;
  };
  return {
    current: Math.max(endingAt(today + 1), endingAt(today), endingAt(today - 1)),
    longest: Math.max(0, ...[...onTime].map(endingAt)),
    played: Object.keys(results).length,
  };
}

export interface Month {
  year: number;
  /** 0..11 */
  month: number;
}

/** A calendar page with weeks from Monday; days before #1 are below 1. */
export function monthDays(year: number, month: number): { blanks: number; days: number[] } {
  const first = new Date(year, month, 1, 12);
  const length = new Date(year, month + 1, 0, 12).getDate();
  const start = dayNumber(first);
  return { blanks: (first.getDay() + 6) % 7, days: Array.from({ length }, (_, i) => start + i) };
}

/** The month before or after, or null outside the months from #1 to today's. */
export function stepMonth({ year, month }: Month, delta: -1 | 1, today: number): Month | null {
  const index = (date: Date) => date.getFullYear() * 12 + date.getMonth();
  const next = year * 12 + month + delta;
  if (next < index(dateOfDay(1)) || next > index(dateOfDay(today))) return null;
  return { year: Math.floor(next / 12), month: next % 12 };
}
