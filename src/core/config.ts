/** Every tunable number of the game. Times are in ticks; 60 ticks = 1 second. */
import type { Mode, Twist } from './types';

export const TICKS_PER_SECOND = 60;
export const RANK_COUNT = 5; // 10, J, Q, K, A
export const SUIT_COUNT = 4;

/** Fixed-point size of one row of tide rise. */
export const ROW_UNITS = 1 << 24;

const TWISTS: readonly Twist[] = ['none', 'kelp', 'surge', 'ice'];

/** The twist in force at a level. */
export function twistAt(config: GameConfig, level: number): Twist {
  const table = config.twistByLevel;
  if (!table) return config.twist;
  return table[Math.min(level, table.length) - 1] as Twist;
}

export const SCORES = {
  kind3: 100,
  kind4: 400,
  kind5: 1000, // five or more
  flush4: 200,
  flushExtra: 100, // per card beyond four
  fullHouse: 500,
  straight: 1500,
  royalFlush: 10000,
} as const;

export interface GameConfig {
  columns: number;
  rows: number;
  initialRows: number;
  moveTicks: number;
  hangTicks: number;
  fallTicks: number;
  lockTicks: number;
  dangerTicks: number;
  /** Ticks per row at level 1. */
  rowTicks: number;
  rowTicksFloor: number;
  /** Row interval reduction per level, in percent. */
  speedupPercent: number;
  levelCards: number;
  /** Ticks per row while raise is held. */
  raiseTicks: number;
  /** Random attempts for an incoming row before the deterministic fallback. */
  rerollLimit: number;
  /** Ticks per row by level (index 0 = level 1). Derived by createConfig. */
  rowIntervals: number[];

  mode: Mode;
  /** False: no rise, preview row, raising or danger. Always false in puzzles. */
  tide: boolean;
  /**
   * True: the arriving rows depend only on the seed, never on play or level, so
   * everyone with the same seed gets the same tiles.
   */
  sharedRows: boolean;
  /** Matches send frozen tiles to another board, which can send them back. */
  versus: boolean;
  twist: Twist;
  /**
   * Twist by level (index 0 = level 1; later levels keep the last entry), or
   * null to use `twist` throughout.
   */
  twistByLevel: Twist[] | null;
  /** Sprint length. */
  timeLimit: number;
  /** Puzzle move allowance, or null for no limit. */
  moveLimit: number | null;

  swellMax: number;
  swellPerTile: number;
  /** Extra swell per link beyond the first, when a chain advances. */
  swellChainBonus: number;
  breakCost: number;
  slowCost: number;
  crashCost: number;
  slowTicks: number;
  /** While slowed the tide rises on one tick in this many. */
  slowTideFactor: number;
  /** While slowed hang and fall timers count on one tick in this many. */
  slowFallFactor: number;
  crashRows: number;

  /** Coated tiles in each arriving row, 0..2, under the matching twist. */
  kelpPerRow: number;
  icePerRow: number;
  /** Ticks from one surge to the next. */
  surgeInterval: number;
  surgeWarningTicks: number;
  surgeRows: number;
}

function rowIntervalTable(start: number, floor: number, percent: number): number[] {
  const table = [Math.max(start, floor)];
  let current = table[0] as number;
  while (current > floor) {
    const scaled = current * (100 - percent);
    current = Math.max(floor, (scaled - (scaled % 100)) / 100);
    table.push(current);
  }
  return table;
}

export function createConfig(overrides: Partial<Omit<GameConfig, 'rowIntervals'>> = {}): GameConfig {
  const base = {
    columns: 6,
    rows: 12,
    initialRows: 5,
    moveTicks: 4,
    hangTicks: 6,
    fallTicks: 2,
    lockTicks: 40,
    dangerTicks: 120,
    rowTicks: 360,
    rowTicksFloor: 6,
    speedupPercent: 20,
    levelCards: 30,
    raiseTicks: 16,
    rerollLimit: 32,
    mode: 'endless' as Mode,
    tide: overrides.mode !== 'puzzle',
    sharedRows: false,
    versus: false,
    twist: 'none' as Twist,
    twistByLevel: null as Twist[] | null,
    timeLimit: 10800,
    moveLimit: null as number | null,
    swellMax: 1000,
    swellPerTile: 8,
    swellChainBonus: 15,
    breakCost: 200,
    slowCost: 350,
    crashCost: 1000,
    slowTicks: 480,
    slowTideFactor: 4,
    slowFallFactor: 2,
    crashRows: 2,
    kelpPerRow: 1,
    icePerRow: 1,
    surgeInterval: 1200,
    surgeWarningTicks: 120,
    surgeRows: 2,
    ...overrides,
  };
  const mayBeZero = ['rerollLimit', 'initialRows', 'swellPerTile', 'swellChainBonus', 'kelpPerRow', 'icePerRow'];
  for (const [key, value] of Object.entries(base)) {
    if (key === 'rowIntervals' || key === 'mode' || key === 'tide' || key === 'sharedRows' || key === 'versus' || key === 'twist' || key === 'twistByLevel') continue;
    if (key === 'moveLimit' && value === null) continue;
    const min = mayBeZero.includes(key) ? 0 : 1;
    if (!Number.isInteger(value) || (value as number) < min) {
      throw new RangeError(`invalid config value for ${key}`);
    }
  }
  if (base.columns < 3) throw new RangeError('columns must be at least 3');
  if (base.initialRows >= base.rows) throw new RangeError('initialRows must be below rows');
  if (base.speedupPercent >= 100) throw new RangeError('speedupPercent must be below 100');
  // ceil(ROW_UNITS / ticks) is only tick-exact while ticks^2 < ROW_UNITS.
  if (Math.max(base.rowTicks, base.rowTicksFloor, base.raiseTicks) >= 4096) {
    throw new RangeError('row ticks must be below 4096');
  }
  if (!['endless', 'sprint', 'puzzle'].includes(base.mode)) throw new RangeError('unknown mode');
  if (!TWISTS.includes(base.twist)) throw new RangeError('unknown twist');
  const table = base.twistByLevel;
  if (table !== null && (!Array.isArray(table) || table.length === 0 || table.some((t) => !TWISTS.includes(t)))) {
    throw new RangeError('twistByLevel needs a list of known twists');
  }
  if (typeof base.tide !== 'boolean') throw new RangeError('tide must be true or false');
  if (typeof base.sharedRows !== 'boolean') throw new RangeError('sharedRows must be true or false');
  if (typeof base.versus !== 'boolean') throw new RangeError('versus must be true or false');
  if (base.mode === 'puzzle' && base.tide) throw new RangeError('puzzles have no tide');
  if (base.kelpPerRow > 2 || base.icePerRow > 2) throw new RangeError('at most 2 coated tiles per row');
  if (base.surgeWarningTicks >= base.surgeInterval) {
    throw new RangeError('surgeWarningTicks must be below surgeInterval');
  }
  return {
    ...base,
    rowIntervals: rowIntervalTable(base.rowTicks, base.rowTicksFloor, base.speedupPercent),
  };
}
