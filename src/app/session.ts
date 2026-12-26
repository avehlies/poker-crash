import { createGame, REPLAY_VERSION, step, type Command, type GameEvent, type Position, type Replay } from '../core';
import { followTide, moveCursor } from '../input/cursor';
import { advanceSlide, findTile, nudge, type Slide } from '../input/slider';
import type { Direction } from '../input/types';

/** One game: the core state plus the cursor, the pending slide and the replay. */
export function createSession(seed: number) {
  const state = createGame(seed);
  const { columns, rows } = state.config;
  const replay: Replay = {
    version: REPLAY_VERSION,
    seed,
    config: structuredClone(state.config),
    commands: [],
    ticks: 0,
  };
  let cursor: Position = { col: 2, row: 2 };
  let slide: Slide | null = null;
  /** True while the cursor travels with a tile slid by button or key. */
  let follow = false;
  let bestChain = 1;

  return {
    state,
    replay,
    get cursor() {
      return cursor;
    },
    get bestChain() {
      return bestChain;
    },

    moveCursor(dir: Direction) {
      follow = false;
      cursor = moveCursor(cursor, dir, columns, rows);
    },

    /** Slide the tile under the cursor. */
    slideSelected(dir: -1 | 1) {
      // While a slide is under way the cursor still means that tile.
      const moving = follow && slide ? findTile(state, slide.id) : null;
      const tile = moving?.tile ?? state.board[cursor.row * columns + cursor.col];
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
      follow = true;
      slide = target;
    },

    tick(raiseHeld: boolean): GameEvent[] {
      if (state.over) return [];
      const commands: Command[] = [];
      if (raiseHeld !== state.raising) commands.push({ type: 'raise', held: raiseHeld });
      if (slide) {
        const next = advanceSlide(state, slide);
        if (next.command) commands.push(next.command);
        if (next.done) {
          slide = null;
          follow = false;
        }
      }
      if (commands.length > 0) replay.commands.push({ tick: state.tick, commands });
      const events = step(state, commands);
      replay.ticks++;
      if (events.some((e) => e.type === 'rowAdded')) cursor = followTide(cursor, rows);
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
