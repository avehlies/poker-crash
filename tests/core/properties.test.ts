import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { createConfig, createGame, findHands, findHandsInLine, hashState, REPLAY_VERSION, run, step, twistAt } from '../../src/core';
import type { Card, Command, GameConfig, GameState, Layout, Replay, Tile } from '../../src/core';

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
  {
    weight: 1,
    arbitrary: fc.record({
      type: fc.constant('break' as const),
      col: fc.integer({ min: -1, max: 6 }),
      row: fc.integer({ min: -1, max: 12 }),
    }),
  },
  { weight: 1, arbitrary: fc.constant({ type: 'slow' as const }) },
  { weight: 1, arbitrary: fc.constant({ type: 'crash' as const }) },
);

/** Modes and twists, with short timers so their events happen within a script. */
const variant = fc.constantFrom<Partial<GameConfig>>(
  {},
  { mode: 'sprint', timeLimit: 200 },
  { tide: false },
  { mode: 'puzzle', moveLimit: 20 },
  { twist: 'kelp', kelpPerRow: 2, rowTicks: 90 },
  { twist: 'ice', icePerRow: 2, rowTicks: 90 },
  { twist: 'surge', surgeInterval: 100, surgeWarningTicks: 30 },
  { sharedRows: true, twist: 'ice', rowTicks: 90 },
);
const swell = fc.integer({ min: 0, max: 1000 });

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

/** Plain check: this runs on every tick of every random game, where `expect` is slow. */
function check(ok: boolean, message: string): void {
  if (!ok) throw new Error(message);
}

/** `rowArrived`: a row entered this tick, so a hand it completed matches on the next one. */
function assertInvariants(state: GameState, rowArrived: boolean): void {
  const { columns: width, rows } = state.config;
  check(state.board.length === width * rows, 'board size changed');
  const tiles = state.board.filter((t): t is Tile => t !== null);
  const ids = [...tiles, ...state.nextRow].map((t) => t.id);
  check(new Set(ids).size === ids.length, 'duplicate tile id');
  const expected = state.nextId - 1 - state.nextRow.length - state.cleared - state.broken - state.washed;
  check(tiles.length === expected, `${tiles.length} tiles on the board, expected ${expected}`);
  check(state.swell >= 0 && state.swell <= state.config.swellMax, `swell out of range: ${state.swell}`);
  check(state.over === (state.finished !== null), 'over and finished disagree');
  state.board.forEach((tile, i) => {
    if (tile?.phase !== 'settled' || i < width) return;
    const below = state.board[i - width];
    check(!!below && below.phase !== 'hang' && below.phase !== 'fall', `tile ${tile.id} floats`);
  });
  const settled = state.board.map((t) => (t?.phase === 'settled' && t.coat !== 'ice' ? t : null));
  if (!rowArrived) check(findHands(settled, width, rows).length === 0, 'unmatched hand left on the board');
  JSON.stringify(state, (_key, value) => {
    if (typeof value === 'number' && !Number.isInteger(value)) throw new Error(`non-integer ${value}`);
    return value;
  });
}

describe('properties', () => {
  it('holds invariants from random boards and commands', () => {
    fc.assert(
      fc.property(seed, columns, stacks, script, variant, swell, (s, width, piles, entries, extra, start) => {
        const state = createGame(s, createConfig({ columns: width, initialRows: 0, ...extra }));
        if (state.config.mode !== 'puzzle') state.swell = start;
        piles.slice(0, width).forEach((pile, col) => {
          pile.forEach((card, row) => {
            state.board[row * width + col] = {
              ...card,
              id: state.nextId++,
              coat: row % 5 === 4 ? (col % 2 ? 'ice' : 'kelp') : null,
              phase: 'settled',
              timer: 0,
              chain: false,
            };
          });
        });
        // The first step resolves the built-in hands; invariants hold from then on.
        for (const commands of toTicks(entries)) {
          const over = state.over;
          const events = step(state, commands);
          if (over) expect(events).toEqual([]);
          else assertInvariants(state, events.some((e) => e.type === 'rowAdded'));
        }
      }),
      { numRuns: 100 },
    );
  }, 20_000); // CI machines are several times slower than a laptop

  it('replays deterministically', () => {
    fc.assert(
      fc.property(seed, columns, script, variant, stacks, (s, width, entries, extra, piles) => {
        // Low costs, so swell commands are used in ordinary play.
        const config = createConfig({ columns: width, breakCost: 20, slowCost: 30, crashCost: 60, ...extra });
        const layout: Layout | undefined =
          config.mode === 'puzzle'
            ? Array.from({ length: 12 }, (_, i) => piles.slice(0, width).map((pile) => pile[11 - i] ?? null))
            : undefined;
        const ticks = toTicks(entries);
        const live = createGame(s, config, layout);
        let rowArrived = false;
        for (const commands of ticks) {
          rowArrived = step(live, commands).some((e) => e.type === 'rowAdded');
        }
        const replay: Replay = {
          version: REPLAY_VERSION,
          seed: s,
          config,
          layout,
          commands: ticks.flatMap((commands, tick) => (commands.length ? [{ tick, commands }] : [])),
          ticks: ticks.length,
        };
        const copy = JSON.parse(JSON.stringify(replay)) as Replay;
        expect(hashState(run(copy))).toBe(hashState(live));
        if (!live.over) assertInvariants(live, rowArrived);
      }),
      { numRuns: 30 },
    );
  });

  it('deals shared rows that depend only on the seed', () => {
    const config = createConfig({
      sharedRows: true,
      twistByLevel: ['none', 'kelp', 'surge', 'ice'],
      levelCards: 3,
      rowTicks: 40,
      breakCost: 20,
      crashCost: 60,
      surgeInterval: 100,
      surgeWarningTicks: 30,
      kelpPerRow: 2,
    });
    const long = fc.array(fc.array(command, { maxLength: 3 }), { minLength: 100, maxLength: 200 });
    /** Every row dealt, the starting ones first, with the twist that coated it. */
    const play = (s: number, entries: Command[][]) => {
      const state = createGame(s, config);
      // The starting rows, bottom row dealt last, as the board holds them.
      const rows: Card[][] = Array.from({ length: config.initialRows }, (_, i) => {
        const from = (config.initialRows - 1 - i) * config.columns;
        return state.board.slice(from, from + config.columns).map((tile) => tile!);
      });
      const coats: { twist: string; cols: string }[] = [];
      const note = () => {
        rows.push(state.dealt.at(-1)!);
        const cols = state.nextRow.map((c) => (c.coat ? 1 : 0)).join('');
        coats.push({ twist: twistAt(config, state.level), cols });
      };
      note();
      for (const commands of toTicks(entries)) {
        if (step(state, commands).some((e) => e.type === 'rowAdded')) note();
      }
      return { rows: rows.map((row) => row.map((c) => `${c.rank}${c.suit}`)), cards: rows, coats };
    };
    fc.assert(
      fc.property(seed, long, long, (s, first, second) => {
        const a = play(s, first);
        const b = play(s, second);
        const length = Math.min(a.rows.length, b.rows.length);
        expect(a.rows.slice(0, length)).toEqual(b.rows.slice(0, length));
        a.coats.slice(0, b.coats.length).forEach((coat, i) => {
          if (coat.twist === b.coats[i]!.twist) expect(coat.cols).toBe(b.coats[i]!.cols);
        });
        // No row completes a hand on the untouched stack of all rows before it.
        for (const { cards } of [a, b]) {
          cards.forEach((row, i) => {
            check(findHandsInLine(row).length === 0, `ready hand in row ${i}`);
            row.forEach((_, col) => {
              const column = cards.slice(0, i + 1).reverse().map((r) => ({ ...r[col]!, coat: null }));
              check(!findHandsInLine(column).some((h) => h.start === 0), `ready hand in column of row ${i}`);
            });
          });
        }
      }),
      { numRuns: 30 },
    );
  }, 20_000);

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
    const replay = { version: 1, seed: 1, config: createConfig(), commands: [], ticks: 0 };
    expect(() => run(replay)).toThrow(/version/);
  });
});
