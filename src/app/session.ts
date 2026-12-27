import {
  createConfig,
  createGame,
  REPLAY_VERSION,
  step,
  type Command,
  type GameConfig,
  type GameEvent,
  type GameState,
  type Layout,
  type Position,
  type Replay,
  type SwellAction,
} from '../core';
import { bestHandOf, type BestHand } from './bestHand';
import { STRETCHES } from './share';
import { clamp, followTide, moveCursor } from '../input/cursor';
import { advanceSlide, findTile, nudge, type Slide } from '../input/slider';
import type { Direction } from '../input/types';

export interface SessionOptions {
  seed: number;
  config?: GameConfig;
  layout?: Layout;
  cursor?: Position;
  /**
   * The starting board is already made (tutorial steps, resumed runs). The
   * replay then reproduces the game only if the inputs that made the board are
   * given too, as `commands` and `ticks`.
   */
  state?: GameState;
  /** Carried over by a resumed run. */
  commands?: Replay['commands'];
  ticks?: number;
  bestChain?: number;
  bestHand?: BestHand | null;
  stretches?: readonly number[];
}

interface Snapshot {
  state: GameState;
  cursor: Position;
  commands: number;
  ticks: number;
}

/** One game: the core state plus the cursor, the pending input and the replay. */
export function createSession(options: SessionOptions) {
  const { seed, config = createConfig(), layout, cursor: start, state: given } = options;
  const state = given ?? createGame(seed, config, layout);
  const { columns, rows } = state.config;
  /**
   * Puzzles take moves only from a resting board, which makes move limits
   * exact. One move may wait its turn.
   */
  const restOnly = state.config.mode === 'puzzle';
  const replay: Replay = {
    version: REPLAY_VERSION,
    seed,
    config: structuredClone(state.config),
    ...(layout ? { layout } : {}),
    commands: structuredClone(options.commands ?? []),
    ticks: options.ticks ?? 0,
  };
  let cursor: Position = start ?? { col: 2, row: 2 };
  let slide: Slide | null = null;
  /** True while the cursor travels with a tile slid by button or key. */
  let follow = false;
  /** A raise finishes the row it started, so that a tap brings one whole row. */
  let raising = false;
  /** A move the last tick had to refuse. */
  let blocked: { id: number; dir: -1 | 1 } | null = null;
  let bestChain = options.bestChain ?? 1;
  let bestHand = options.bestHand ?? null;
  /** Points scored in each stretch of the time limit. */
  const stretches = options.stretches ? [...options.stretches] : new Array<number>(STRETCHES).fill(0);
  const stretchAt = (tick: number) => Math.min(STRETCHES - 1, Math.floor((tick * STRETCHES) / state.config.timeLimit));
  /** Swell commands for the next tick; a break names its tile by id. */
  let powers: ({ power: 'slow' | 'crash' } | { power: 'break'; id: number })[] = [];
  /** Attacks from the other player for the next tick. */
  let attacks: number[] = [];
  const history: Snapshot[] = [];

  const resting = () => state.board.every((tile) => !tile || tile.phase === 'settled');
  const tileAt = ({ col, row }: Position) => state.board[row * columns + col];

  return {
    state,
    replay,
    get cursor() {
      return cursor;
    },
    get bestChain() {
      return bestChain;
    },
    get bestHand() {
      return bestHand;
    },
    get stretches() {
      return [...stretches];
    },
    /** The stretches survived: all of them, unless the tide won. */
    get survived() {
      return stretches.slice(0, state.finished === 'tide' ? stretchAt(state.tick - 1) : STRETCHES);
    },
    /** The move refused on the last tick, if any. */
    get blocked() {
      return blocked;
    },
    get canUndo() {
      return history.length > 0;
    },

    moveCursor(dir: Direction) {
      follow = false;
      cursor = moveCursor(cursor, dir, columns, rows);
    },

    /** Slide the tile under the cursor. */
    slideSelected(dir: -1 | 1) {
      // One move is already waiting.
      if (restOnly && slide && findTile(state, slide.id)?.col !== slide.target) return;
      // While a slide is under way the cursor still means that tile.
      const moving = follow && slide ? findTile(state, slide.id) : null;
      const tile = moving?.tile ?? tileAt(cursor);
      if (!tile) return;
      slide = nudge(state, slide, tile.id, dir);
      follow = true;
    },

    /** Drag or press with a pointer: put the cursor there. */
    select(position: Position) {
      follow = false;
      cursor = position;
    },

    slideTo(target: Slide) {
      const found = restOnly ? findTile(state, target.id) : null;
      const next = found ? Math.max(found.col - 1, Math.min(found.col + 1, target.target)) : target.target;
      follow = true;
      slide = { id: target.id, target: next, held: true };
    },

    /** The pointer let go: a blocked slide no longer waits for its way to open. */
    release() {
      if (slide) slide.held = false;
    },

    /** Use a Swell power; Break takes the tile at `at`, or under the cursor. */
    swell(power: SwellAction, at: Position = cursor) {
      if (power !== 'break') powers.push({ power });
      else {
        cursor = at;
        const tile = tileAt(at);
        if (tile) powers.push({ power, id: tile.id });
      }
    },

    /** Versus: the other player has sent frozen tiles. */
    receive(count: number) {
      attacks.push(count);
    },

    /** Puts the board back as it was before the last move. */
    undo(): boolean {
      const last = history.pop();
      if (!last) return false;
      Object.assign(state, last.state);
      cursor = last.cursor;
      replay.commands.length = last.commands;
      replay.ticks = last.ticks;
      slide = null;
      follow = false;
      raising = false;
      return true;
    },

    tick(raiseHeld: boolean): GameEvent[] {
      if (state.over) return [];
      const commands: Command[] = [];
      const over = state.config.mode === 'sprint' && state.tick >= state.config.timeLimit;
      // A full top row holds the tide, so there is no row left to finish.
      const full = state.board.slice(-columns).some(Boolean);
      raising = !over && (raiseHeld || (raising && !full));
      if (state.config.tide && !over && raising !== state.raising) commands.push({ type: 'raise', held: raising });
      for (const queued of powers) {
        if (queued.power !== 'break') commands.push({ type: queued.power });
        else {
          const found = findTile(state, queued.id);
          if (found) commands.push({ type: 'break', col: found.col, row: found.row });
        }
      }
      powers = [];
      for (const count of attacks) commands.push({ type: 'receive', count });
      attacks = [];
      blocked = null;
      if (slide && (!restOnly || resting())) {
        const next = advanceSlide(state, slide);
        if (next.command) commands.push(next.command);
        if (next.blocked) blocked = { id: slide.id, dir: next.blocked };
        if (next.done) {
          slide = null;
          follow = false;
        }
      }
      if (restOnly && commands.some((c) => c.type === 'move')) {
        history.push({
          state: structuredClone(state),
          cursor: { ...cursor },
          commands: replay.commands.length,
          ticks: replay.ticks,
        });
      }
      if (commands.length > 0) replay.commands.push({ tick: state.tick, commands });
      const at = stretchAt(state.tick);
      const before = state.score;
      const events = step(state, commands);
      stretches[at]! += state.score - before;
      replay.ticks++;
      for (const event of events) {
        // Stay on the same tiles as the stack shifts.
        if (event.type === 'crashed') cursor = { col: cursor.col, row: clamp(cursor.row - event.rows, rows - 1) };
        else if (event.type === 'rowAdded') {
          cursor = followTide(cursor, rows);
          raising = false;
        } else if (event.type === 'matched') {
          // Stop to let the hand be seen, unless the player is still asking.
          raising = raiseHeld;
          bestHand = event.hands.reduce(bestHandOf, bestHand);
        }
      }
      if (follow && slide) {
        const found = findTile(state, slide.id);
        if (found) cursor = { col: found.col, row: cursor.row };
      }
      bestChain = Math.max(bestChain, state.chain);
      return events;
    },
  };
}

export type Session = ReturnType<typeof createSession>;
