/** Every tunable number of the game. Times are in ticks; 60 ticks = 1 second. */

export const TICKS_PER_SECOND = 60;
export const RANK_COUNT = 5; // 10, J, Q, K, A
export const SUIT_COUNT = 4;

/** Fixed-point size of one row of tide rise. */
export const ROW_UNITS = 1 << 24;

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
    rowTicks: 480,
    rowTicksFloor: 90,
    speedupPercent: 6,
    levelCards: 30,
    raiseTicks: 16,
    rerollLimit: 32,
    ...overrides,
  };
  for (const [key, value] of Object.entries(base)) {
    if (key === 'rowIntervals') continue;
    const min = key === 'rerollLimit' || key === 'initialRows' ? 0 : 1;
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
  return {
    ...base,
    rowIntervals: rowIntervalTable(base.rowTicks, base.rowTicksFloor, base.speedupPercent),
  };
}
