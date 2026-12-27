/** Recomputes a finished Daily Tide run from its inputs. Pure: the client and the score intake share it. */
import { createGame, step, TICKS_PER_SECOND, type Command, type FinishReason, type GameState } from '../core';
import { bestHandOf, type BestHand } from './bestHand';
import { dailyConfig, dailySeed } from './daily';

export interface DailyInputs {
  ticks: number;
  commands: { tick: number; commands: Command[] }[];
}

/**
 * Time up ends the game only once the board is at rest. No rows arrive by then,
 * so there are at most 72 / 3 = 24 more clears, each under 100 ticks even when
 * slowed: a 40 tick lock, the hang and a fall of up to 11 rows.
 */
export const SETTLE_TICKS = 40 * TICKS_PER_SECOND;
export const MAX_DAILY_TICKS = dailyConfig(1).timeLimit + SETTLE_TICKS;
/** A tick holds at most one raise, one move and the Swell presses of one frame. */
const MAX_PER_TICK = 16;
/** A move every 4 ticks for three minutes is 2,700 commands. */
const MAX_COMMANDS = 8000;

type Fields = Record<string, unknown>;

/** The value as an object with exactly these keys, or null. */
function fields(value: unknown, keys: readonly string[]): Fields | null {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return null;
  const found = Object.keys(value);
  return found.length === keys.length && keys.every((key) => found.includes(key)) ? (value as Fields) : null;
}

const within = (value: unknown, min: number, max: number): value is number =>
  Number.isInteger(value) && (value as number) >= min && (value as number) <= max;

function parseCommand(value: unknown): Command | null {
  if (value === null || typeof value !== 'object') return null;
  // The board is the same size every day.
  const { columns, rows } = dailyConfig(1);
  const { type } = value as Fields;
  if (type === 'slow' || type === 'crash') return fields(value, ['type']) && { type };
  if (type === 'raise') {
    const c = fields(value, ['type', 'held']);
    return c && typeof c.held === 'boolean' ? { type, held: c.held } : null;
  }
  if (type === 'break') {
    const c = fields(value, ['type', 'col', 'row']);
    return c && within(c.col, 0, columns - 1) && within(c.row, 0, rows - 1) ? { type, col: c.col, row: c.row } : null;
  }
  if (type === 'move') {
    const c = fields(value, ['type', 'col', 'row', 'dir']);
    if (!c || (c.dir !== 1 && c.dir !== -1) || !within(c.col, 0, columns - 1) || !within(c.row, 0, rows - 1)) return null;
    return within(c.col + c.dir, 0, columns - 1) ? { type, col: c.col, row: c.row, dir: c.dir } : null;
  }
  return null;
}

/** Strictly checks untrusted JSON and rebuilds it. Other keys beside `ticks` and `commands` are dropped. */
export function parseInputs(value: unknown): DailyInputs | null {
  if (value === null || typeof value !== 'object') return null;
  const { ticks, commands } = value as Fields;
  if (!within(ticks, 1, MAX_DAILY_TICKS) || !Array.isArray(commands) || commands.length > ticks) return null;
  const entries: DailyInputs['commands'] = [];
  let last = -1;
  let total = 0;
  for (const item of commands) {
    const entry = fields(item, ['tick', 'commands']);
    if (!entry || !within(entry.tick, last + 1, ticks - 1)) return null;
    const list = entry.commands;
    if (!Array.isArray(list) || list.length < 1 || list.length > MAX_PER_TICK) return null;
    total += list.length;
    if (total > MAX_COMMANDS) return null;
    const parsed: Command[] = [];
    for (const raw of list) {
      const command = parseCommand(raw);
      if (!command) return null;
      parsed.push(command);
    }
    last = entry.tick;
    entries.push({ tick: last, commands: parsed });
  }
  return { ticks, commands: entries };
}

export interface DailyOutcome {
  score: number;
  /** Longest chain, as the session counts it. */
  chain: number;
  hand: BestHand | null;
  /** False when the tide won. */
  timeUp: boolean;
  ticks: number;
  /** The game as it ended. */
  state: GameState;
}

/** Null unless the game ends exactly on the last tick. */
export function replayDaily(day: number, { ticks, commands }: DailyInputs): DailyOutcome | null {
  const byTick = new Map(commands.map((entry) => [entry.tick, entry.commands]));
  const state = createGame(dailySeed(day), dailyConfig(day));
  let chain = 1;
  let hand: BestHand | null = null;
  for (let tick = 0; tick < ticks; tick++) {
    if (state.over) return null;
    for (const event of step(state, byTick.get(tick))) {
      if (event.type === 'matched') hand = event.hands.reduce(bestHandOf, hand);
    }
    chain = Math.max(chain, state.chain);
  }
  const finished = state.finished as FinishReason | null;
  if (!finished) return null;
  return { score: state.score, chain, hand, timeUp: finished === 'time', ticks, state };
}
