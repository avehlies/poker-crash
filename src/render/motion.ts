import { ROW_UNITS, type GameEvent, type GameState } from '../core';

interface Motion {
  fromCol: number;
  fromRow: number;
  col: number;
  row: number;
  start: number;
  duration: number;
  seen: number;
}

const progress = (m: Motion, time: number) =>
  m.duration === 0 ? 1 : Math.max(0, Math.min(1, (time - m.start) / m.duration));

/**
 * Turns the core's cell-to-cell jumps into smooth positions. Call `sync` after
 * every tick; positions are remembered by tile id.
 */
export function createMotion() {
  const tiles = new Map<number, Motion>();
  let tick = 0;
  let rise = 0;
  let previousRise = 0;
  /** 1 while the rows may be drawn lifted, 0 while the top row is occupied. */
  let lift = 1;
  let previousLift = 1;

  const topOccupied = (state: GameState) => state.board.slice(-state.config.columns).some(Boolean);

  /** Ticks the whole stack takes to drop after a crash. */
  const CRASH_TICKS = 24;

  function sync(state: GameState, events: readonly GameEvent[] = []) {
    const { columns, moveTicks, fallTicks } = state.config;
    const rowAdded = events.some((e) => e.type === 'rowAdded');
    const crash = events.find((e) => e.type === 'crashed');
    tick = state.tick;
    previousRise = rowAdded ? rise - 1 : rise;
    rise = state.rise / ROW_UNITS;
    previousLift = lift;
    const goal = topOccupied(state) ? 0 : 1;
    // With nothing risen yet the change cannot be seen, so make it at once.
    if (rowAdded) lift = previousLift = goal;
    else lift += Math.max(-0.1, Math.min(0.1, goal - lift));

    state.board.forEach((tile, i) => {
      if (!tile) return;
      const col = i % columns;
      const row = (i - col) / columns;
      const m = tiles.get(tile.id);
      if (!m) {
        tiles.set(tile.id, { fromCol: col, fromRow: row, col, row, start: tick, duration: 0, seen: tick });
        return;
      }
      if (rowAdded) {
        m.row++;
        m.fromRow++;
      }
      m.seen = tick;
      // The stack drops as one: everyone starts together and takes as long.
      const expected = crash ? m.row - crash.rows : m.row;
      if (m.col === col && m.row === row && !crash) return;
      const t = progress(m, tick - 1);
      const remaining = m.start + m.duration - (tick - 1);
      m.fromCol += (m.col - m.fromCol) * t;
      m.fromRow += (m.row - m.fromRow) * t;
      const base = crash && expected === row ? CRASH_TICKS : m.col !== col ? moveTicks : fallTicks;
      // A tile caught mid-drop keeps the drop's pace.
      m.duration = Math.max(base, t < 1 ? remaining : 0);
      m.col = col;
      m.row = row;
      // The command took effect on the tick just run.
      m.start = tick - 1;
    });
    for (const [id, m] of tiles) if (m.seen !== tick) tiles.delete(id);
  }

  return {
    sync,
    reset(state: GameState) {
      tiles.clear();
      rise = previousRise = state.rise / ROW_UNITS;
      lift = previousLift = topOccupied(state) ? 0 : 1;
      sync(state);
    },
    /** Position in cells at `alpha` of the way from the last tick to the next. */
    position(id: number, alpha: number, out: { col: number; row: number }): boolean {
      const m = tiles.get(id);
      if (!m) return false;
      const t = progress(m, tick + alpha);
      out.col = m.fromCol + (m.col - m.fromCol) * t;
      out.row = m.fromRow + (m.row - m.fromRow) * t;
      return true;
    },
    /** How far the rows are lifted, in rows. */
    offset(alpha: number): number {
      const risen = previousRise + (rise - previousRise) * alpha;
      return risen * (previousLift + (lift - previousLift) * alpha);
    },
  };
}
