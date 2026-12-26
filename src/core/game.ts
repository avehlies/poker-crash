import { createConfig, ROW_UNITS, type GameConfig } from './config';
import { dealNewRow } from './deal';
import { findHands } from './hands';
import { levelFor, scoreHands } from './scoring';
import type { Command, GameEvent, GameState, Position, Tile } from './types';

export function createGame(seed: number, config: GameConfig = createConfig()): GameState {
  const state: GameState = {
    config: structuredCloneJson(config),
    tick: 0,
    rng: seed >>> 0,
    nextId: 1,
    board: new Array<Tile | null>(config.columns * config.rows).fill(null),
    nextRow: [],
    rise: 0,
    raising: false,
    level: 1,
    cleared: 0,
    score: 0,
    chain: 1,
    danger: null,
    over: false,
  };
  for (let i = 0; i < config.initialRows; i++) pushRow(state, dealNewRow(state));
  state.nextRow = dealNewRow(state);
  return state;
}

function structuredCloneJson<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

/** Shifts everything up one row and puts `row` at the bottom. The top row must be empty. */
function pushRow(state: GameState, row: GameState['nextRow']): void {
  const { columns } = state.config;
  state.board.splice(state.board.length - columns, columns);
  state.board.unshift(...row.map((card): Tile => ({ ...card, phase: 'settled', timer: 0, chain: false })));
}

/**
 * Advances exactly one tick, mutating the state. After game over it does nothing.
 *
 * Order within a tick:
 *  1. commands, in the order given;
 *  2. move timers (a move issued this tick counts this tick);
 *  3. lock timers: expired tiles are all removed together and mark those above;
 *  4. gravity, bottom-up, so emptied cells make tiles hang before they can match;
 *  5. matching on settled tiles, then unmatched settled tiles lose their mark;
 *  6. chain reset if nothing is locked, hanging, falling or marked;
 *  7. tide, unless a tile is locked (includes locks created in step 5);
 *  8. danger, so a row pushed into the top starts the countdown at once.
 */
export function step(state: GameState, commands: readonly Command[] = []): GameEvent[] {
  if (state.over) return [];
  const events: GameEvent[] = [];
  for (const command of commands) applyCommand(state, command, events);
  advanceMoves(state);
  advanceLocks(state, events);
  applyGravity(state, events);
  matchHands(state, events);
  endChain(state, events);
  advanceTide(state, events);
  updateDanger(state, events);
  state.tick++;
  return events;
}

const movable = (tile: Tile) => tile.phase === 'settled' || tile.phase === 'hang';

function applyCommand(state: GameState, command: Command, events: GameEvent[]): void {
  if (command.type === 'raise') {
    state.raising = command.held === true;
    return;
  }
  if (command.type !== 'move') return;
  const { col, row, dir } = command;
  const { columns, rows, moveTicks } = state.config;
  const toCol = col + dir;
  if (dir !== 1 && dir !== -1) return;
  if (!Number.isInteger(col) || !Number.isInteger(row)) return;
  if (row < 0 || row >= rows || col < 0 || col >= columns || toCol < 0 || toCol >= columns) return;
  const from = row * columns + col;
  const to = row * columns + toCol;
  const tile = state.board[from];
  const other = state.board[to] ?? null;
  if (!tile || !movable(tile) || (other && !movable(other))) return;
  state.board[from] = other;
  state.board[to] = tile;
  const moved = (t: Tile, a: number, b: number) => {
    t.phase = 'move';
    t.timer = moveTicks;
    events.push({ type: 'moved', id: t.id, from: { col: a, row }, to: { col: b, row } });
  };
  moved(tile, col, toCol);
  if (other) moved(other, toCol, col);
}

function advanceMoves(state: GameState): void {
  for (const tile of state.board) {
    if (tile?.phase === 'move' && --tile.timer === 0) tile.phase = 'settled';
  }
}

function advanceLocks(state: GameState, events: GameEvent[]): void {
  const { columns, rows, levelCards } = state.config;
  const ids: number[] = [];
  const cells: Position[] = [];
  state.board.forEach((tile, i) => {
    if (tile?.phase !== 'lock' || --tile.timer > 0) return;
    ids.push(tile.id);
    cells.push({ col: i % columns, row: (i - (i % columns)) / columns });
    state.board[i] = null;
  });
  if (ids.length === 0) return;
  for (const { col, row } of cells) {
    for (let r = row + 1; r < rows; r++) {
      const above = state.board[r * columns + col];
      if (above) above.chain = true;
    }
  }
  events.push({ type: 'cleared', ids, cells });
  state.cleared += ids.length;
  const level = levelFor(state.cleared, levelCards);
  if (level > state.level) {
    state.level = level;
    events.push({ type: 'levelUp', level });
  }
}

/**
 * Bottom-up per column. A tile resting on a hanging or falling tile copies its
 * phase and timer, so stacks fall together.
 */
function applyGravity(state: GameState, events: GameEvent[]): void {
  const { columns, rows, hangTicks, fallTicks } = state.config;
  const { board } = state;
  const supported = (col: number, row: number) => {
    if (row === 0) return true;
    const below = board[(row - 1) * columns + col];
    return !!below && below.phase !== 'hang' && below.phase !== 'fall';
  };
  const settle = (tile: Tile, col: number, row: number) => {
    tile.phase = 'settled';
    tile.timer = 0;
    events.push({ type: 'landed', id: tile.id, col, row });
  };
  for (let col = 0; col < columns; col++) {
    for (let row = 0; row < rows; row++) {
      const tile = board[row * columns + col];
      if (!tile || tile.phase === 'lock' || tile.phase === 'move') continue;
      if (supported(col, row)) {
        if (tile.phase !== 'settled') settle(tile, col, row);
        continue;
      }
      const below = board[(row - 1) * columns + col];
      if (below) {
        tile.phase = below.phase;
        tile.timer = below.timer;
      } else if (tile.phase === 'settled') {
        tile.phase = 'hang';
        tile.timer = hangTicks;
      } else if (--tile.timer === 0) {
        if (tile.phase === 'hang') {
          tile.phase = 'fall';
          tile.timer = fallTicks;
        } else {
          board[row * columns + col] = null;
          board[(row - 1) * columns + col] = tile;
          if (supported(col, row - 1)) settle(tile, col, row - 1);
          else tile.timer = fallTicks;
        }
      }
    }
  }
}

function matchHands(state: GameState, events: GameEvent[]): void {
  const { columns, rows, lockTicks } = state.config;
  const settled = state.board.map((tile) => (tile?.phase === 'settled' ? tile : null));
  const hands = findHands(settled, columns, rows);
  if (hands.length > 0) {
    const { matched, advanced } = scoreHands(state, hands);
    if (advanced) events.push({ type: 'chainAdvanced', chain: state.chain });
    events.push({ type: 'matched', hands: matched, chain: state.chain });
    for (const { cells } of hands) {
      for (const { col, row } of cells) {
        const tile = state.board[row * columns + col] as Tile;
        tile.phase = 'lock';
        tile.timer = lockTicks;
      }
    }
  }
  for (const tile of state.board) {
    if (tile?.phase === 'settled') tile.chain = false;
  }
}

function endChain(state: GameState, events: GameEvent[]): void {
  if (state.chain === 1) return;
  const busy = state.board.some(
    (t) => t && (t.chain || t.phase === 'lock' || t.phase === 'hang' || t.phase === 'fall'),
  );
  if (busy) return;
  events.push({ type: 'chainEnded', chain: state.chain });
  state.chain = 1;
}

const topRow = (state: GameState) => state.board.slice(-state.config.columns);

function advanceTide(state: GameState, events: GameEvent[]): void {
  if (state.board.some((tile) => tile?.phase === 'lock')) return;
  const { rowIntervals, raiseTicks } = state.config;
  const interval = rowIntervals[Math.min(state.level, rowIntervals.length) - 1] as number;
  const ticks = state.raising ? Math.min(raiseTicks, interval) : interval;
  // ceil(ROW_UNITS / ticks) gives a row after exactly `ticks` ticks.
  const perTick = (ROW_UNITS + ticks - 1 - ((ROW_UNITS + ticks - 1) % ticks)) / ticks;
  state.rise = Math.min(ROW_UNITS, state.rise + perTick);
  // A full row waits while anything occupies the top, so no tile is pushed off.
  if (state.rise < ROW_UNITS || topRow(state).some((tile) => tile !== null)) return;
  // Safe when dealt. If the player has since lined the board up with the preview,
  // the hand it makes on arrival is theirs, so shown cards never change.
  const ids = state.nextRow.map((card) => card.id);
  pushRow(state, state.nextRow);
  state.nextRow = dealNewRow(state);
  state.rise = 0;
  events.push({ type: 'rowAdded', ids });
}

function updateDanger(state: GameState, events: GameEvent[]): void {
  const top = topRow(state);
  if (state.danger === null) {
    if (top.some((tile) => tile?.phase === 'settled')) {
      state.danger = state.config.dangerTicks;
      events.push({ type: 'dangerStarted' });
    }
  } else if (top.every((tile) => tile === null)) {
    state.danger = null;
    events.push({ type: 'dangerEnded' });
  } else if (!state.board.some((tile) => tile?.phase === 'lock') && --state.danger === 0) {
    state.over = true;
    events.push({ type: 'gameOver', score: state.score });
  }
}
