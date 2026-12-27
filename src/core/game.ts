import { ATTACK_DELAY, attackFor, MAX_ATTACK, MAX_INCOMING } from './attack';
import { createConfig, RANK_COUNT, ROW_UNITS, SUIT_COUNT, twistAt, type GameConfig } from './config';
import { dealNewRow } from './deal';
import { findHands } from './hands';
import { randomInt } from './rng';
import { levelFor, scoreHands } from './scoring';
import type { Command, GameEvent, GameState, Layout, LayoutCell, Position, SwellAction, Tile } from './types';

/**
 * A new game. With a layout the board is exactly that, instead of the dealt
 * starting rows.
 */
export function createGame(seed: number, config: GameConfig = createConfig(), layout?: Layout): GameState {
  const state: GameState = {
    config: structuredCloneJson(config),
    tick: 0,
    rng: seed >>> 0,
    nextId: 1,
    board: new Array<Tile | null>(config.columns * config.rows).fill(null),
    nextRow: [],
    dealt: [],
    rise: 0,
    raising: false,
    level: 1,
    cleared: 0,
    broken: 0,
    washed: 0,
    score: 0,
    swell: 0,
    slow: 0,
    moves: 0,
    surge: { timer: config.surgeInterval, rows: 0 },
    chain: 1,
    danger: null,
    over: false,
    finished: null,
  };
  // A stream of its own, so that attacks never change the rows both players are dealt.
  if (config.versus) state.incoming = { waiting: [], rng: (seed ^ 0x5ea91a55) >>> 0 };
  if (layout) placeLayout(state, layout);
  else for (let i = 0; i < config.initialRows; i++) pushRow(state, dealNewRow(state, false));
  if (config.tide) state.nextRow = dealNewRow(state);
  return state;
}

function placeLayout(state: GameState, layout: Layout): void {
  const { columns, rows } = state.config;
  if (layout.length > rows) throw new RangeError('layout has too many rows');
  [...layout].reverse().forEach((line, row) => {
    if (line.length !== columns) throw new RangeError(`layout rows must have ${columns} cells`);
    line.forEach((cell, col) => {
      if (!cell) return;
      const { rank, suit, coat = null } = cell;
      const valid = (n: number, count: number) => Number.isInteger(n) && n >= 0 && n < count;
      if (!valid(rank, RANK_COUNT) || !valid(suit, SUIT_COUNT)) throw new RangeError('bad layout card');
      state.board[row * columns + col] = {
        id: state.nextId++,
        rank,
        suit,
        coat,
        phase: 'settled',
        timer: 0,
        chain: false,
      };
    });
  });
}

/**
 * Reads rows, top to bottom, of space-separated cells: a rank (T J Q K A) and a
 * suit (s h d c), such as "Ts", or ".." for empty.
 */
export function parseLayout(rows: readonly string[]): (LayoutCell | null)[][] {
  return rows.map((line) =>
    line
      .trim()
      .split(/\s+/)
      .map((token) => {
        if (token === '..') return null;
        const rank = 'TJQKA'.indexOf(token[0] as string);
        const suit = 'shdc'.indexOf(token[1] as string);
        if (token.length !== 2 || rank < 0 || suit < 0) throw new RangeError(`bad layout cell "${token}"`);
        return { rank, suit };
      }),
  );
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
 * Advances exactly one tick, mutating the state. Once over it does nothing.
 *
 * Order within a tick:
 *  1. commands, in the order given (ignored once a sprint's time is up);
 *  2. move timers (a move issued this tick counts this tick);
 *  3. lock timers: expired tiles are all removed together, mark those above and
 *     free coated tiles beside them;
 *  4. gravity, bottom-up, so emptied cells make tiles hang before they can match;
 *  5. matching on settled tiles, then unmatched settled tiles lose their mark;
 *  6. chain reset if nothing is locked, hanging, falling or marked;
 *  7. surge countdown, then tide, unless a tile is locked (includes locks
 *     created in step 5);
 *  8. danger, so a row pushed into the top starts the countdown at once;
 *  9. finishing: puzzle solved or stuck, sprint time up;
 * 10. the slow effect counts down.
 */
export function step(state: GameState, commands: readonly Command[] = []): GameEvent[] {
  if (state.over) return [];
  const events: GameEvent[] = [];
  if (timeUp(state)) state.raising = false;
  else for (const command of commands) applyCommand(state, command, events);
  advanceMoves(state);
  advanceLocks(state, events);
  dropIncoming(state, events);
  applyGravity(state, events);
  matchHands(state, events);
  endChain(state, events);
  // The tide and the danger countdown stop when a sprint's time is up.
  if (state.config.tide && !timeUp(state)) {
    advanceSurge(state, events);
    advanceTide(state, events);
    updateDanger(state, events);
  }
  state.tick++;
  finish(state, events);
  if (state.slow > 0 && --state.slow === 0) events.push({ type: 'slowEnded' });
  return events;
}

const timeUp = (state: GameState) => state.config.mode === 'sprint' && state.tick >= state.config.timeLimit;

const movesSpent = (state: GameState) =>
  state.config.mode === 'puzzle' && state.config.moveLimit !== null && state.moves >= state.config.moveLimit;

function finish(state: GameState, events: GameEvent[]): void {
  if (state.over) return;
  const { mode } = state.config;
  const atRest = () => state.board.every((tile) => !tile || tile.phase === 'settled');
  let reason: 'time' | 'solved' | 'stuck';
  if (mode === 'puzzle' && state.board.every((tile) => tile === null)) reason = 'solved';
  else if (movesSpent(state) && atRest()) reason = 'stuck';
  // A row that arrived on this very tick gets one more tick to complete a hand.
  else if (timeUp(state) && atRest() && !events.some((e) => e.type === 'rowAdded')) reason = 'time';
  else return;
  state.over = true;
  state.finished = reason;
  state.raising = false;
  events.push({ type: 'finished', reason, score: state.score });
}

const movable = (tile: Tile) => tile.coat !== 'kelp' && (tile.phase === 'settled' || tile.phase === 'hang');

function applyCommand(state: GameState, command: Command, events: GameEvent[]): void {
  if (command.type === 'raise') {
    if (state.config.tide) state.raising = command.held === true;
  } else if (command.type === 'move') applyMove(state, command, events);
  else if (command.type === 'break') applyBreak(state, command, events);
  else if (command.type === 'slow') applySlow(state, events);
  else if (command.type === 'crash') applyCrash(state, events);
  else if (command.type === 'receive') applyReceive(state, command.count);
}

/** Frozen tiles waiting to drop on this board. */
export const incomingCount = (state: GameState) => state.incoming?.waiting.reduce((sum, a) => sum + a.count, 0) ?? 0;

function applyReceive(state: GameState, count: number): void {
  if (!state.incoming || !Number.isInteger(count) || count < 1) return;
  const taken = Math.min(count, MAX_ATTACK, MAX_INCOMING - incomingCount(state));
  if (taken > 0) state.incoming.waiting.push({ count: taken, timer: ATTACK_DELAY });
}

/** Uses an attack to cancel what is waiting; returns what is left to send. */
function cancelIncoming(state: GameState, count: number): number {
  const waiting = state.incoming!.waiting;
  let left = count;
  while (left > 0 && waiting.length > 0) {
    const used = Math.min(left, waiting[0]!.count);
    left -= used;
    if ((waiting[0]!.count -= used) === 0) waiting.shift();
  }
  return left;
}

/**
 * Attacks that have waited long enough appear in empty cells of the top row and
 * fall from there. They hold while a hand is washing away, and whatever does not
 * fit waits for room.
 */
function dropIncoming(state: GameState, events: GameEvent[]): void {
  const incoming = state.incoming;
  if (!incoming || incoming.waiting.length === 0) return;
  for (const attack of incoming.waiting) if (attack.timer > 0) attack.timer--;
  if (state.board.some((tile) => tile?.phase === 'lock')) return;
  const { columns, rows, hangTicks } = state.config;
  const first = (rows - 1) * columns;
  const free = Array.from({ length: columns }, (_, col) => first + col).filter((i) => !state.board[i]);
  const ids: number[] = [];
  while (free.length > 0 && incoming.waiting[0]?.timer === 0) {
    const [at] = free.splice(randomInt(incoming, free.length), 1) as [number];
    const tile: Tile = {
      id: state.nextId++,
      rank: randomInt(incoming, RANK_COUNT),
      suit: randomInt(incoming, SUIT_COUNT),
      coat: 'ice',
      phase: 'hang',
      timer: hangTicks,
      chain: false,
    };
    state.board[at] = tile;
    ids.push(tile.id);
    if (--incoming.waiting[0].count === 0) incoming.waiting.shift();
  }
  if (ids.length > 0) events.push({ type: 'dropped', ids });
}

/** Swell is out of play in puzzles. */
const canAfford = (state: GameState, cost: number) => state.config.mode !== 'puzzle' && state.swell >= cost;

function gainSwell(state: GameState, amount: number, events: GameEvent[]): void {
  const { mode, swellMax, breakCost, slowCost, crashCost } = state.config;
  if (mode === 'puzzle') return;
  const before = state.swell;
  state.swell = Math.min(swellMax, before + amount);
  const costs: [SwellAction, number][] = [['break', breakCost], ['slow', slowCost], ['crash', crashCost]];
  for (const [action, cost] of costs) {
    if (before < cost && state.swell >= cost) events.push({ type: 'swellReady', action, swell: state.swell });
  }
}

/** Chain-marks every tile above a removed cell. */
function markAbove(state: GameState, { col, row }: Position): void {
  const { columns, rows } = state.config;
  for (let r = row + 1; r < rows; r++) {
    const above = state.board[r * columns + col];
    if (above) above.chain = true;
  }
}

function applyBreak(state: GameState, { col, row }: Position, events: GameEvent[]): void {
  const { columns, rows, breakCost } = state.config;
  if (!canAfford(state, breakCost)) return;
  if (!Number.isInteger(col) || !Number.isInteger(row)) return;
  if (row < 0 || row >= rows || col < 0 || col >= columns) return;
  const tile = state.board[row * columns + col];
  if (!tile || (tile.phase !== 'settled' && tile.phase !== 'hang')) return;
  state.swell -= breakCost;
  state.board[row * columns + col] = null;
  state.broken++;
  markAbove(state, { col, row });
  events.push({ type: 'broken', id: tile.id, col, row });
}

function applySlow(state: GameState, events: GameEvent[]): void {
  const { slowCost, slowTicks } = state.config;
  if (state.slow > 0 || !canAfford(state, slowCost)) return;
  state.swell -= slowCost;
  state.slow = slowTicks;
  events.push({ type: 'slowStarted', ticks: slowTicks });
}

function applyCrash(state: GameState, events: GameEvent[]): void {
  const { columns, crashCost, crashRows } = state.config;
  if (!canAfford(state, crashCost) || state.board.some((tile) => tile?.phase === 'lock')) return;
  const size = Math.min(crashRows * columns, state.board.length);
  if (state.board.slice(0, size).every((tile) => tile === null)) return;
  state.swell -= crashCost;
  const ids = state.board.splice(0, size).flatMap((tile) => (tile ? [tile.id] : []));
  state.board.push(...new Array<null>(size).fill(null));
  state.washed += ids.length;
  events.push({ type: 'crashed', ids, rows: crashRows });
}

function applyMove(state: GameState, command: Extract<Command, { type: 'move' }>, events: GameEvent[]): void {
  if (movesSpent(state)) return;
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
  state.moves++;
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
  const { columns, levelCards } = state.config;
  const ids: number[] = [];
  const cells: Position[] = [];
  state.board.forEach((tile, i) => {
    if (tile?.phase !== 'lock' || --tile.timer > 0) return;
    ids.push(tile.id);
    cells.push({ col: i % columns, row: (i - (i % columns)) / columns });
    state.board[i] = null;
  });
  if (ids.length === 0) return;
  for (const cell of cells) markAbove(state, cell);
  events.push({ type: 'cleared', ids, cells });
  uncoat(state, cells, events);
  gainSwell(state, ids.length * state.config.swellPerTile, events);
  state.cleared += ids.length;
  const level = levelFor(state.cleared, levelCards);
  if (level > state.level) {
    state.level = level;
    events.push({ type: 'levelUp', level });
  }
}

/** Frees the coated tiles orthogonally beside the cleared cells. */
function uncoat(state: GameState, cleared: readonly Position[], events: GameEvent[]): void {
  const { columns } = state.config;
  const freed = { ice: { ids: [] as number[], cells: [] as Position[] }, kelp: { ids: [] as number[], cells: [] as Position[] } };
  state.board.forEach((tile, i) => {
    if (!tile?.coat) return;
    const col = i % columns;
    const row = (i - col) / columns;
    if (!cleared.some((c) => Math.abs(c.col - col) + Math.abs(c.row - row) === 1)) return;
    freed[tile.coat].ids.push(tile.id);
    freed[tile.coat].cells.push({ col, row });
    tile.coat = null;
  });
  if (freed.ice.ids.length > 0) events.push({ type: 'thawed', ...freed.ice });
  if (freed.kelp.ids.length > 0) events.push({ type: 'untangled', ...freed.kelp });
}

/**
 * Bottom-up per column. A tile resting on a hanging or falling tile copies its
 * phase and timer, so stacks fall together.
 */
function applyGravity(state: GameState, events: GameEvent[]): void {
  const { columns, rows, hangTicks, fallTicks, slowFallFactor } = state.config;
  const { board } = state;
  // While slowed, hang and fall timers count on only some ticks.
  const held = state.slow > 0 && state.slow % slowFallFactor !== 0;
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
      } else if (!held && --tile.timer === 0) {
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
  const settled = state.board.map((tile) => (tile?.phase === 'settled' && tile.coat !== 'ice' ? tile : null));
  const hands = findHands(settled, columns, rows);
  if (hands.length > 0) {
    const { matched, advanced } = scoreHands(state, hands);
    if (advanced) {
      events.push({ type: 'chainAdvanced', chain: state.chain });
      gainSwell(state, state.config.swellChainBonus * (state.chain - 1), events);
    }
    events.push({ type: 'matched', hands: matched, chain: state.chain });
    if (state.incoming) {
      const count = cancelIncoming(state, attackFor(matched, state.chain));
      if (count > 0) events.push({ type: 'attack', count });
    }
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

function advanceSurge(state: GameState, events: GameEvent[]): void {
  const { surgeInterval, surgeWarningTicks, surgeRows } = state.config;
  const { surge } = state;
  if (twistAt(state.config, state.level) !== 'surge') {
    // Leaving a surge level drops any surge still pending.
    surge.timer = surgeInterval;
    surge.rows = 0;
    return;
  }
  surge.timer--;
  if (surge.timer === surgeWarningTicks) {
    events.push({ type: 'surgeWarning', ticks: surgeWarningTicks, rows: surgeRows });
  }
  if (surge.timer === 0) {
    surge.timer = surgeInterval;
    surge.rows = surgeRows;
  }
}

function advanceTide(state: GameState, events: GameEvent[]): void {
  if (state.board.some((tile) => tile?.phase === 'lock')) return;
  const { rowIntervals, raiseTicks, slowTideFactor } = state.config;
  const surging = state.surge.rows > 0;
  // Slow holds back the tide and surges, but not the player's own raise.
  if (state.slow > 0 && !state.raising && state.slow % slowTideFactor !== 0) return;
  const interval = rowIntervals[Math.min(state.level, rowIntervals.length) - 1] as number;
  const ticks = state.raising || surging ? Math.min(raiseTicks, interval) : interval;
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
  if (surging) state.surge.rows--;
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
    state.finished = 'tide';
    events.push({ type: 'gameOver', score: state.score });
  }
}
