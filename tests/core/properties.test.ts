import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { createConfig, createGame, findHands, hashState, REPLAY_VERSION, run, step } from '../../src/core';
import type { Command, GameState, Replay, Tile } from '../../src/core';

const command: fc.Arbitrary<Command> = fc.oneof(
  {
    weight: 9,
    arbitrary: fc.record({
      type: fc.constant('move' as const),
      col: fc.integer({ min: 0, max: 5 }),
      row: fc.integer({ min: 0, max: 11 }),
      dir: fc.constantFrom(-1 as const, 1 as const),
    }),
  },
  { weight: 1, arbitrary: fc.record({ type: fc.constant('raise' as const), held: fc.boolean() }) },
);

const script = fc.array(fc.array(command, { maxLength: 3 }), { minLength: 50, maxLength: 150 });
const columns = fc.constantFrom(5, 6);
const seed = fc.integer({ min: 0, max: 0xffffffff });

/** Each scripted entry is followed by a few idle ticks, so moves and falls can finish. */
const toTicks = (entries: Command[][]) => entries.flatMap((commands) => [commands, [], []]);

/** A random settled board, ready hands included, so clears and chains happen often. */
const stacks = fc.array(
  fc.array(fc.record({ rank: fc.integer({ min: 0, max: 4 }), suit: fc.integer({ min: 0, max: 3 }) }), {
    maxLength: 12,
  }),
  { minLength: 6, maxLength: 6 },
);

/** `rowArrived`: a row entered this tick, so a hand it completed matches on the next one. */
function assertInvariants(state: GameState, rowArrived: boolean): void {
  const { columns: width, rows } = state.config;
  expect(state.board).toHaveLength(width * rows);
  const tiles = state.board.filter((t): t is Tile => t !== null);
  const ids = [...tiles, ...state.nextRow].map((t) => t.id);
  expect(new Set(ids).size).toBe(ids.length);
  expect(tiles.length).toBe(state.nextId - 1 - state.nextRow.length - state.cleared);
  state.board.forEach((tile, i) => {
    if (tile?.phase !== 'settled' || i < width) return;
    const below = state.board[i - width];
    expect(below && below.phase !== 'hang' && below.phase !== 'fall').toBeTruthy();
  });
  const settled = state.board.map((t) => (t?.phase === 'settled' ? t : null));
  if (!rowArrived) expect(findHands(settled, width, rows)).toEqual([]);
  JSON.stringify(state, (_key, value) => {
    if (typeof value === 'number' && !Number.isInteger(value)) throw new Error(`non-integer ${value}`);
    return value;
  });
}

describe('properties', () => {
  it('holds invariants from random boards and commands', () => {
    fc.assert(
      fc.property(seed, columns, stacks, script, (s, width, piles, entries) => {
        const state = createGame(s, createConfig({ columns: width, initialRows: 0 }));
        piles.slice(0, width).forEach((pile, col) => {
          pile.forEach((card, row) => {
            state.board[row * width + col] = {
              ...card,
              id: state.nextId++,
              phase: 'settled',
              timer: 0,
              chain: false,
            };
          });
        });
        // The first step resolves the built-in hands; invariants hold from then on.
        for (const commands of toTicks(entries)) {
          const events = step(state, commands);
          assertInvariants(state, events.some((e) => e.type === 'rowAdded'));
        }
      }),
      { numRuns: 30 },
    );
  });

  it('replays deterministically', () => {
    fc.assert(
      fc.property(seed, columns, script, (s, width, entries) => {
        const config = createConfig({ columns: width });
        const ticks = toTicks(entries);
        const live = createGame(s, config);
        let rowArrived = false;
        for (const commands of ticks) {
          rowArrived = step(live, commands).some((e) => e.type === 'rowAdded');
        }
        const replay: Replay = {
          version: REPLAY_VERSION,
          seed: s,
          config,
          commands: ticks.flatMap((commands, tick) => (commands.length ? [{ tick, commands }] : [])),
          ticks: ticks.length,
        };
        const copy = JSON.parse(JSON.stringify(replay)) as Replay;
        expect(hashState(run(copy))).toBe(hashState(live));
        assertInvariants(live, rowArrived);
      }),
      { numRuns: 30 },
    );
  });

  it('resumes from a serialised state', () => {
    const a = createGame(9);
    for (let i = 0; i < 100; i++) step(a);
    const b = JSON.parse(JSON.stringify(a)) as GameState;
    for (let i = 0; i < 900; i++) {
      step(a);
      step(b);
    }
    expect(hashState(b)).toBe(hashState(a));
  });

  it('hashes different states differently and rejects unknown replay versions', () => {
    expect(hashState(createGame(1))).not.toBe(hashState(createGame(2)));
    const replay = { version: 2, seed: 1, config: createConfig(), commands: [], ticks: 0 };
    expect(() => run(replay)).toThrow(/version/);
  });
});
