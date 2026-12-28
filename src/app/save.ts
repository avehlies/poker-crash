/** Settings and progress in one versioned record. Storage may be missing or throw. */
import { RANK_COUNT, ROW_UNITS, SUIT_COUNT, type GameState } from '../core';
import { GLASS, type GlassId } from '../render/palette';
import { OUTFITS, type OutfitId } from '../ui/pim';
import { BEST_HANDS, type BestHand } from './bestHand';
import { dailyConfig, type DailyResult } from './daily';
import type { PuzzleDay } from './dailyPuzzle';
import { isPace } from './ghost';
import { parseInputs, type DailyInputs } from './dailyReplay';
import { GRAPHICS, type Graphics } from './quality';
import { STRETCHES } from './share';

export const SAVE_KEY = 'pokerCrash.save';
export const SAVE_VERSION = 1;
/** The best score as the first release kept it. */
const LEGACY_BEST_KEY = 'pokerCrash.best';

export type MotionSetting = 'system' | 'on' | 'off';

export interface Settings {
  /** 0..100 */
  music: number;
  effects: number;
  muted: boolean;
  /** 'on' means motion is reduced. */
  reducedMotion: MotionSetting;
  highContrast: boolean;
  graphics: Graphics;
  /** Which hand the on-screen buttons favour. */
  hand: 'right' | 'left';
  vibration: boolean;
  /** The looks chosen; a locked one is not worn. */
  glass: GlassId;
  outfit: OutfitId;
}

export interface Progress {
  bestEndless: number;
  bestSprint: number;
  /** How the best runs' scores grew, to race them again. */
  sprintPace: number[];
  endlessPace: number[];
  /** Puzzle ids. */
  solved: string[];
  tutorialDone: boolean;
  /** The lesson step reached and not yet finished, from 0. */
  lesson: number;
  /** The "turn your phone" note has been closed. */
  rotateDismissed: boolean;
  /** Daily Tide results by day number. */
  daily: Record<string, DailyResult>;
  /** Daily Puzzle records by day number. */
  puzzleDays: Record<string, PuzzleDay>;
  /** Longest chain and best hand of any finished run. */
  bestChain: number;
  bestHand: BestHand | null;
}

export interface Save {
  version: number;
  settings: Settings;
  progress: Progress;
}

export const defaultSettings = (): Settings => ({
  music: 80,
  effects: 90,
  muted: false,
  reducedMotion: 'system',
  highContrast: false,
  graphics: 'auto',
  hand: 'right',
  vibration: true,
  glass: 'shore',
  outfit: 'oilskin',
});

export const defaultProgress = (): Progress => ({
  bestEndless: 0,
  bestSprint: 0,
  sprintPace: [],
  endlessPace: [],
  solved: [],
  tutorialDone: false,
  lesson: 0,
  rotateDismissed: false,
  daily: {},
  puzzleDays: {},
  bestChain: 1,
  bestHand: null,
});

const record = (value: unknown): Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
const flag = (value: unknown, fallback: boolean) => (typeof value === 'boolean' ? value : fallback);
const oneOf = <T extends string>(value: unknown, choices: readonly T[], fallback: T) =>
  choices.includes(value as T) ? (value as T) : fallback;
const percent = (value: unknown, fallback: number) =>
  typeof value === 'number' && Number.isFinite(value) ? Math.round(Math.max(0, Math.min(100, value))) : fallback;
const score = (value: unknown) => (typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : 0);

const whole = (value: unknown) => Math.floor(score(value));

const isStretches = (value: unknown, min: number): value is number[] =>
  Array.isArray(value) && value.length >= min && value.length <= STRETCHES && value.every((n) => Number.isSafeInteger(n) && n >= 0);

function dailyResults(value: unknown): Record<string, DailyResult> {
  const results: Record<string, DailyResult> = {};
  for (const [day, entry] of Object.entries(record(value))) {
    if (!/^[1-9]\d{0,5}$/.test(day) || record(entry) !== entry) continue;
    const r = record(entry);
    const stretches = isStretches(r.stretches, 0) ? r.stretches : undefined;
    results[day] = {
      ...(stretches && { stretches }),
      score: whole(r.score),
      best: Math.max(whole(r.best), whole(r.score)),
      chain: Math.max(1, whole(r.chain)),
      hand: BEST_HANDS.includes(r.hand as BestHand) ? (r.hand as BestHand) : null,
      late: flag(r.late, false),
    };
  }
  return results;
}

function puzzleDays(value: unknown): Record<string, PuzzleDay> {
  const days: Record<string, PuzzleDay> = {};
  for (const [day, entry] of Object.entries(record(value))) {
    if (!/^[1-9]\d{0,5}$/.test(day) || record(entry) !== entry) continue;
    const r = record(entry);
    days[day] = { moves: whole(r.moves), solved: flag(r.solved, false), hint: flag(r.hint, false) };
  }
  return days;
}

/**
 * Reads whatever was stored, field by field, so that damage to one value costs
 * only that value. `legacyBest` is used when there is no record yet.
 */
export function migrate(stored: string | null, legacyBest: string | null = null): Save {
  let data: Record<string, unknown> = {};
  try {
    data = record(JSON.parse(stored ?? 'null'));
  } catch {
    // Not JSON: start again.
  }
  const s = record(data.settings);
  const p = record(data.progress);
  const d = defaultSettings();
  return {
    version: SAVE_VERSION,
    settings: {
      music: percent(s.music, d.music),
      effects: percent(s.effects, d.effects),
      muted: flag(s.muted, d.muted),
      reducedMotion: oneOf(s.reducedMotion, ['system', 'on', 'off'], d.reducedMotion),
      highContrast: flag(s.highContrast, d.highContrast),
      graphics: oneOf(s.graphics, GRAPHICS, d.graphics),
      hand: oneOf(s.hand, ['right', 'left'], d.hand),
      vibration: flag(s.vibration, d.vibration),
      glass: oneOf(s.glass, Object.keys(GLASS) as GlassId[], d.glass),
      outfit: oneOf(s.outfit, Object.keys(OUTFITS) as OutfitId[], d.outfit),
    },
    progress: {
      bestEndless: score(p.bestEndless) || (stored === null ? score(Number(legacyBest)) : 0),
      bestSprint: score(p.bestSprint),
      sprintPace: isPace(p.sprintPace, 'sprint') ? p.sprintPace : [],
      endlessPace: isPace(p.endlessPace, 'endless') ? p.endlessPace : [],
      solved: Array.isArray(p.solved) ? [...new Set(p.solved.filter((id): id is string => typeof id === 'string'))] : [],
      tutorialDone: flag(p.tutorialDone, false),
      lesson: whole(p.lesson),
      rotateDismissed: flag(p.rotateDismissed, false),
      daily: dailyResults(p.daily),
      puzzleDays: puzzleDays(p.puzzleDays),
      bestChain: Math.max(1, whole(p.bestChain)),
      bestHand: BEST_HANDS.includes(p.bestHand as BestHand) ? (p.bestHand as BestHand) : null,
    },
  };
}

type Store = Pick<Storage, 'getItem' | 'setItem'>;

const browserStore = (): Store | null => {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
};

/** `first` is true when nothing has ever been saved here. */
export function loadSave(store: Store | null = browserStore()): { save: Save; first: boolean } {
  try {
    const stored = store?.getItem(SAVE_KEY) ?? null;
    const legacy = store?.getItem(LEGACY_BEST_KEY) ?? null;
    return { save: migrate(stored, legacy), first: stored === null && legacy === null };
  } catch {
    return { save: migrate(null), first: true };
  }
}

export function writeSave(save: Save, store: Store | null = browserStore()): void {
  try {
    store?.setItem(SAVE_KEY, JSON.stringify(save));
  } catch {
    // Kept for this visit only.
  }
}

/**
 * Another tab saved: take its save up into `save`, so that the next save here keeps it.
 * False if `key` is not the save's.
 */
export function takeUp(save: Save, key: string | null, store: Store | null = browserStore()): boolean {
  if (key !== SAVE_KEY) return false;
  Object.assign(save, loadSave(store).save);
  return true;
}

// Unfinished Daily Tide runs, kept apart from the save ------------------------

const RUNS_KEY = 'pokerCrash.dailyRuns';
/** Bump when GameState or the dealing rules change: older runs are dropped. */
const RUN_VERSION = 3;
const RUNS_KEPT = 3;

/** A run so far: the board, and the inputs that replay it from the start. */
export interface DailyRun extends DailyInputs {
  state: GameState;
  bestChain: number;
  bestHand: BestHand | null;
  /** Points scored in each stretch so far. */
  stretches: number[];
  /** The run was not begun on its own day. */
  late: boolean;
}

const natural = (value: unknown, min = 0, max = Number.MAX_SAFE_INTEGER) =>
  Number.isSafeInteger(value) && (value as number) >= min && (value as number) <= max;

const isCard = (value: unknown) => {
  const c = record(value);
  return natural(c.id, 1) && natural(c.rank, 0, RANK_COUNT - 1) && natural(c.suit, 0, SUIT_COUNT - 1) &&
    [null, 'kelp', 'ice'].includes(c.coat as null);
};

const isTile = (value: unknown) => {
  const t = record(value);
  return isCard(t) && ['settled', 'move', 'hang', 'fall', 'lock'].includes(t.phase as string) &&
    natural(t.timer) && typeof t.chain === 'boolean';
};

/** Enough of a check that a damaged record cannot crash the game. */
function isDailyState(value: unknown, day: number): value is GameState {
  const s = record(value);
  const config = dailyConfig(day);
  const { columns, rows } = config;
  const list = (v: unknown, length: number, item: (v: unknown) => boolean) =>
    Array.isArray(v) && v.length === length && v.every(item);
  const row = (v: unknown) => list(v, columns, isCard);
  const counts = [s.tick, s.rng, s.nextId, s.cleared, s.broken, s.washed, s.score, s.swell, s.slow, s.moves];
  const surge = record(s.surge);
  return (
    JSON.stringify(s.config) === JSON.stringify(config) &&
    s.over === false &&
    s.finished === null &&
    typeof s.raising === 'boolean' &&
    counts.every((n) => natural(n)) &&
    natural(s.rise, 0, ROW_UNITS) &&
    natural(s.level, 1) &&
    natural(s.chain, 1) &&
    natural(surge.timer) &&
    natural(surge.rows) &&
    (s.danger === null || natural(s.danger)) &&
    list(s.board, columns * rows, (cell) => cell === null || isTile(cell)) &&
    row(s.nextRow) &&
    Array.isArray(s.dealt) &&
    s.dealt.every(row)
  );
}

/** Stored runs, the most recently saved last. */
function storedRuns(store: Store | null): Record<string, unknown>[] {
  try {
    const data: unknown = JSON.parse(store?.getItem(RUNS_KEY) ?? '[]');
    return Array.isArray(data) ? data.map(record) : [];
  } catch {
    return [];
  }
}

function writeRuns(runs: unknown[], store: Store | null): void {
  try {
    store?.setItem(RUNS_KEY, JSON.stringify(runs));
  } catch {
    // Kept for this visit only.
  }
}

export function loadRun(day: number, store: Store | null = browserStore()): DailyRun | null {
  const run = storedRuns(store).find((r) => r.day === day);
  if (!run || run.version !== RUN_VERSION || !isDailyState(run.state, day)) return null;
  const { state, bestChain, bestHand, stretches, late } = run;
  if (!natural(bestChain, 1) || typeof late !== 'boolean' || !isStretches(stretches, STRETCHES)) return null;
  if (bestHand !== null && !BEST_HANDS.includes(bestHand as BestHand)) return null;
  // A run paused before its first tick has no inputs, which parseInputs does not take.
  const unplayed = run.ticks === 0 && Array.isArray(run.commands) && run.commands.length === 0;
  const inputs = unplayed ? { ticks: 0, commands: [] } : parseInputs(run);
  if (!inputs || inputs.ticks !== state.tick) return null;
  return { state, ...inputs, bestChain: bestChain as number, bestHand: bestHand as BestHand | null, stretches, late };
}

export function saveRun(day: number, run: DailyRun, store: Store | null = browserStore()): void {
  const others = storedRuns(store).filter((r) => r.day !== day);
  writeRuns([...others, { ...run, version: RUN_VERSION, day }].slice(-RUNS_KEPT), store);
}

export function clearRun(day: number, store: Store | null = browserStore()): void {
  writeRuns(storedRuns(store).filter((r) => r.day !== day), store);
}

export function clearRuns(store: Store | null = browserStore()): void {
  writeRuns([], store);
}
