import { describe, expect, it } from 'vitest';
import { createAccumulator, TICK_MS } from '../../src/app/loop';
import { createSession } from '../../src/app/session';
import { hashState, run, step } from '../../src/core';
import { followTide, moveCursor } from '../../src/input/cursor';
import { cellAt, columnAt, dragTo, pressedCell, startDrag } from '../../src/input/drag';
import { keyAction } from '../../src/input/keyboard';
import { createRepeater, repeat } from '../../src/input/repeat';
import { advanceSlide, findTile, nudge, type Slide } from '../../src/input/slider';
import { createMotion } from '../../src/render/motion';
import { nextFocus } from '../../src/ui/menuNav';
import { at, boardState } from '../core/helpers';

const geometry = { x: 10, waterline: 500, cell: 40, offset: 0 };

const firstId = (state: ReturnType<typeof boardState>) => at(state, 0, 0)!.id;

function drive(state: ReturnType<typeof boardState>, slide: Slide, ticks: number) {
  let pending: Slide | null = slide;
  for (let i = 0; i < ticks; i++) {
    const next: ReturnType<typeof advanceSlide> | null = pending ? advanceSlide(state, pending) : null;
    if (next?.done) pending = null;
    step(state, next?.command ? [next.command] : []);
  }
  return pending;
}

describe('cursor', () => {
  it('stays on the board and follows the tide', () => {
    expect(moveCursor({ col: 0, row: 0 }, 'left', 6, 12)).toEqual({ col: 0, row: 0 });
    expect(moveCursor({ col: 5, row: 11 }, 'up', 6, 12)).toEqual({ col: 5, row: 11 });
    expect(followTide({ col: 2, row: 3 }, 12)).toEqual({ col: 2, row: 4 });
    expect(followTide({ col: 2, row: 11 }, 12)).toEqual({ col: 2, row: 11 });
  });
});

describe('slides', () => {
  it('carries a tile several cells, one move at a time', () => {
    const state = boardState(['Ts Jh Qd Kc .. ..']);
    const id = firstId(state);
    expect(drive(state, { id, target: 3 }, 30)).toBeNull();
    expect(findTile(state, id)).toMatchObject({ col: 3, row: 0 });
  });

  it('carries a tile across a gap before it falls', () => {
    const state = boardState(['Ts .. .. Qh', 'Jh Qd .. Kc']);
    const id = at(state, 0, 1)!.id;
    // Over the hole at column 2 to rest on the tile at column 3 is blocked by Qh.
    drive(state, { id, target: 2 }, 12);
    expect(findTile(state, id)!.col).toBe(2);
    const other = boardState(['Ts .. .. ..', 'Jh .. .. Kc']);
    const first = at(other, 0, 1)!.id;
    drive(other, { id: first, target: 3 }, 40);
    expect(findTile(other, first)).toMatchObject({ col: 3, row: 1 });
  });

  it('adds up presses for the same tile and gives up on a locked neighbour', () => {
    const state = boardState(['Ts Jh Qd Kc .. ..']);
    const id = firstId(state);
    let slide = nudge(state, null, id, 1);
    slide = nudge(state, slide, id, 1);
    expect(slide).toEqual({ id, target: 2 });
    at(state, 1, 0)!.phase = 'lock';
    expect(advanceSlide(state, slide!)).toEqual({ command: null, done: true, blocked: 1 });
  });
});

describe('drag', () => {
  it('maps points to cells, including the tide offset', () => {
    expect(cellAt(geometry, 15, 499, 6, 12)).toEqual({ col: 0, row: 0 });
    expect(cellAt({ ...geometry, offset: 0.5 }, 15, 461, 6, 12)).toEqual({ col: 0, row: 0 });
    expect(cellAt(geometry, 15, 501, 6, 12)).toBeNull();
    expect(columnAt(geometry, -100, 6)).toBe(0);
    expect(columnAt(geometry, 1000, 6)).toBe(5);
  });

  it('takes a press just above a tile to mean that tile', () => {
    const state = boardState(['Ts .. .. ..']);
    // Row 0 spans y 460 to 500; its tile is in column 0.
    expect(pressedCell(state, geometry, 15, 450)).toEqual({ col: 0, row: 0 });
    expect(pressedCell(state, geometry, 15, 430)).toEqual({ col: 0, row: 1 });
    expect(pressedCell(state, geometry, 55, 450)).toEqual({ col: 1, row: 1 });
  });

  it('targets the column under the pointer for the grabbed tile', () => {
    const state = boardState(['Ts .. .. ..']);
    const drag = startDrag(state, 7, { col: 0, row: 0 })!;
    expect(dragTo(drag, 0)).toBeNull();
    expect(dragTo(drag, 3)).toEqual({ id: firstId(state), target: 3 });
    expect(startDrag(state, 7, { col: 1, row: 0 })).toBeNull();
  });
});

describe('keyboard, menus and repeat', () => {
  it('maps keys by context', () => {
    expect(keyAction('ArrowUp', false, 'game')).toEqual({ type: 'cursor', dir: 'up' });
    expect(keyAction('ArrowUp', false, 'menu')).toEqual({ type: 'nav', dir: 'up' });
    expect(keyAction('KeyD', false, 'game')).toEqual({ type: 'slide', dir: 1 });
    expect(keyAction('Escape', false, 'menu')).toEqual({ type: 'back' });
    expect(keyAction('Escape', true, 'game')).toBeNull();
    expect(keyAction('Enter', false, 'menu')).toBeNull();
  });

  it('wraps menu focus', () => {
    expect(nextFocus(0, 3, 'up')).toBe(2);
    expect(nextFocus(2, 3, 'down')).toBe(0);
    expect(nextFocus(-1, 3, 'down')).toBe(0);
  });

  it('does not burst after a stall', () => {
    const r = createRepeater<number>();
    expect(repeat(r, 1, 0, 100, 50)).toBe(1);
    expect(repeat(r, 1, 1000, 100, 50)).toBe(1);
    expect(repeat(r, 1, 1001, 100, 50)).toBeNull();
  });
});

describe('loop', () => {
  it('runs 60 ticks a second at any refresh rate, and clamps', () => {
    for (const hz of [30, 60, 90, 144]) {
      const acc = createAccumulator();
      let ticks = 0;
      for (let i = 0; i < hz; i++) ticks += acc.advance(1000 / hz);
      expect(Math.abs(ticks - 60)).toBeLessThanOrEqual(1);
    }
    const acc = createAccumulator();
    expect(acc.advance(10_000)).toBe(5);
    expect(acc.advance(TICK_MS)).toBe(1);
  });
});

describe('session', () => {
  it('records a replay that reproduces the game', () => {
    const session = createSession({ seed: 123 });
    for (let i = 0; i < 900; i++) {
      if (i % 40 === 0) session.slideSelected(i % 80 === 0 ? 1 : -1);
      if (i % 90 === 0) session.moveCursor('up');
      session.tick(i % 300 < 60);
    }
    expect(hashState(run(session.replay))).toBe(hashState(session.state));
  });

  it('moves the cursor with the tile it slides', () => {
    const session = createSession({ seed: 123 });
    const id = session.state.board[2 * 6 + 2]!.id;
    session.slideSelected(1);
    session.tick(false);
    expect(session.cursor).toEqual({ col: 3, row: 2 });
    expect(session.state.board[2 * 6 + 3]?.id).toBe(id);
  });

  it('keeps the cursor on the same tile as the tide rises', () => {
    const session = createSession({ seed: 123 });
    const id = session.state.board[2 * 6 + 2]!.id;
    while (!session.tick(true).some((e) => e.type === 'rowAdded'));
    expect(session.cursor).toEqual({ col: 2, row: 3 });
    expect(session.state.board[3 * 6 + 2]?.id).toBe(id);
  });
});

describe('motion', () => {
  it('slides over four ticks and does not animate a new row', () => {
    const state = boardState(['Ts .. ..']);
    const motion = createMotion();
    motion.reset(state);
    const id = firstId(state);
    const out = { col: 0, row: 0 };
    motion.sync(state, step(state, [{ type: 'move', col: 0, row: 0, dir: 1 }]));
    motion.position(id, 0, out);
    expect(out.col).toBeCloseTo(0.25);
    for (let i = 0; i < 3; i++) motion.sync(state, step(state));
    motion.position(id, 0, out);
    expect(out.col).toBe(1);

    const rising = createSession({ seed: 1 });
    const moving = createMotion();
    moving.reset(rising.state);
    const tile = rising.state.board[0]!.id;
    let events;
    let before = 0;
    do {
      before = moving.offset(1);
      events = rising.tick(true);
      moving.sync(rising.state, events);
    } while (!events.some((e) => e.type === 'rowAdded'));
    moving.position(tile, 0, out);
    expect(out.row).toBe(1);
    // Same height on screen either side of the new row.
    expect(1 + moving.offset(0)).toBeCloseTo(before, 5);
  });
});
