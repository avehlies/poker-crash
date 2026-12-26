import { describe, expect, it } from 'vitest';
import { createConfig, createGame, findHands, ROW_UNITS, step } from '../../src/core';
import type { GameEvent, GameState } from '../../src/core';
import { advance, at, boardState, move, ofType, TALL, tileCount } from './helpers';

/** Command steps compared against an identical game that received nothing. */
function expectIgnored(state: GameState, ...commands: Parameters<typeof step>[1] & object) {
  const control = structuredClone(state);
  step(state, commands);
  step(control);
  expect(state).toEqual(control);
}

describe('moves', () => {
  it('swaps two settled neighbours over four ticks', () => {
    const state = boardState(['Ts Jh ..']);
    const first = step(state, [move(0, 0, 1)]);
    expect(ofType(first, 'moved')).toHaveLength(2);
    expect(at(state, 1, 0)).toMatchObject({ rank: 0, phase: 'move' });
    advance(state, 2);
    expect(at(state, 1, 0)?.phase).toBe('move');
    step(state);
    expect(at(state, 1, 0)?.phase).toBe('settled');
    expect(at(state, 0, 0)).toMatchObject({ rank: 1, phase: 'settled' });
  });

  it('slides into an empty cell', () => {
    const state = boardState(['Ts .. ..']);
    step(state, [move(0, 0, 1)]);
    expect(at(state, 0, 0)).toBeNull();
    expect(at(state, 1, 0)?.rank).toBe(0);
  });

  it('ignores invalid commands', () => {
    const state = boardState(['Ts Jh ..']);
    expectIgnored(state, move(0, 0, -1));
    expectIgnored(state, move(2, 0, 1));
    expectIgnored(state, move(2, 0, -1)); // empty source
    expectIgnored(state, move(0, 12, 1));
    expectIgnored(state, move(0.5, 0, 1));
  });

  it('refuses to move or swap with sliding, falling and locked tiles', () => {
    const sliding = boardState(['Ts Jh Qd']);
    step(sliding, [move(0, 0, 1)]);
    expectIgnored(sliding, move(1, 0, 1));
    expectIgnored(sliding, move(2, 0, -1));

    const falling = boardState(['.. Qd ..', '.. .. ..', '.. .. ..', '.. .. ..', 'Jh Ks ..']);
    falling.board[1] = null;
    advance(falling, 8);
    const row = [0, 1, 2, 3, 4].find((r) => at(falling, 1, r)?.phase === 'fall') as number;
    expect(row).toBeGreaterThan(0);
    expectIgnored(falling, move(1, row, -1));

    const locked = boardState(['Ts Th Td Jh']);
    step(locked);
    expectIgnored(locked, move(2, 0, 1));
    expectIgnored(locked, move(3, 0, -1));
  });
});

describe('gravity', () => {
  it('hangs for six ticks, then falls a row every two', () => {
    const state = boardState(['Ts', '..', '..'].map((c) => `${c} .. ..`));
    step(state);
    expect(at(state, 0, 2)).toMatchObject({ phase: 'hang', timer: 6 });
    advance(state, 6);
    expect(at(state, 0, 2)?.phase).toBe('fall');
    advance(state, 2);
    expect(at(state, 0, 1)?.phase).toBe('fall');
    const events = advance(state, 2);
    expect(at(state, 0, 0)?.phase).toBe('settled');
    expect(ofType(events, 'landed')).toHaveLength(1);
  });

  it('lets a hanging tile be carried across a gap', () => {
    const state = boardState(['Ts .. ..', 'Jh .. Qd']);
    step(state, [move(0, 1, 1)]);
    advance(state, 4);
    expect(at(state, 1, 1)?.phase).toBe('hang');
    step(state, [move(1, 1, 1)]);
    advance(state, 20);
    expect(at(state, 2, 1)).toMatchObject({ rank: 0, phase: 'settled' });
  });

  it('keeps tiles above a locked tile until it clears', () => {
    const state = boardState(['Ks .. ..', 'Qh .. ..', 'Jd .. ..']);
    Object.assign(at(state, 0, 0)!, { phase: 'lock', timer: 3 });
    state.board[0] = null;
    Object.assign(at(state, 0, 1)!, { phase: 'lock', timer: 3 });
    advance(state, 2);
    expect(at(state, 0, 2)?.phase).toBe('settled');
    step(state);
    expect(at(state, 0, 2)?.phase).toBe('hang');
  });
});

describe('matching and scoring', () => {
  it('locks a hand for forty ticks, then removes it', () => {
    const state = boardState(['Ts Th Td']);
    const matched = ofType(step(state), 'matched')[0]!;
    expect(matched.hands).toMatchObject([{ type: 'kind', points: 100, multiplier: 1 }]);
    expect(state.score).toBe(100);
    advance(state, 39);
    expect(tileCount(state)).toBe(3);
    expect(ofType(step(state), 'cleared')[0]?.ids).toHaveLength(3);
    expect(tileCount(state)).toBe(0);
    expect(state.cleared).toBe(3);
  });

  it('matches a tile once it has slid into place', () => {
    const state = boardState(['Ts Th .. Td']);
    expect(ofType(step(state, [move(3, 0, -1)]), 'matched')).toHaveLength(0);
    expect(ofType(advance(state, 3), 'matched')).toHaveLength(1);
  });

  it('pauses the tide while tiles are locked', () => {
    const state = boardState(['Ts Th Td']);
    advance(state, 40);
    expect(state.rise).toBe(0);
    step(state);
    expect(state.rise).toBeGreaterThan(0);
  });

  it('levels up every thirty cleared tiles', () => {
    const state = boardState(['Ts Th Td']);
    state.cleared = 28;
    const events = advance(state, 41);
    expect(ofType(events, 'levelUp')).toEqual([{ type: 'levelUp', level: 2 }]);
  });
});

describe('chains', () => {
  const column = (...bottomUp: string[]) => bottomUp.reverse().map((card) => `${card} .. ..`);

  it('scores a second-link match double and then resets', () => {
    const state = boardState(column('Ks', 'Qh', 'Th', 'Jh', 'Ah', 'Kd', 'Kc'));
    const events = advance(state, 200);
    expect(ofType(events, 'matched').map((e) => [e.chain, e.hands[0]!.points])).toEqual([
      [1, 200],
      [2, 200],
    ]);
    expect(ofType(events, 'chainAdvanced')).toEqual([{ type: 'chainAdvanced', chain: 2 }]);
    expect(ofType(events, 'chainEnded')).toEqual([{ type: 'chainEnded', chain: 2 }]);
    expect(state).toMatchObject({ score: 400, chain: 1 });
  });

  it('reaches a third link', () => {
    const state = boardState(column('Jd', 'Qd', 'Ks', 'Qh', 'Th', 'Jh', 'Ah', 'Kc', 'Ks', 'Ad', 'Td'));
    const events = advance(state, 300);
    expect(ofType(events, 'matched').map((e) => e.hands[0]!.points)).toEqual([200, 200, 600]);
    expect(ofType(events, 'chainEnded')).toEqual([{ type: 'chainEnded', chain: 3 }]);
    expect(state.score).toBe(1000);
    expect(tileCount(state)).toBe(0);
  });

  it('advances once per tick however many marked hands there are', () => {
    const state = boardState(['Ts Th Td .. Js Jh Jd']);
    at(state, 0, 0)!.chain = true;
    at(state, 4, 0)!.chain = true;
    const matched = ofType(step(state), 'matched')[0]!;
    expect(matched.chain).toBe(2);
    expect(matched.hands.map((h) => h.points)).toEqual([200, 200]);
  });

  it('scores an unmarked match during a chain at x1 without advancing', () => {
    const state = boardState(['Ts Th Td .. Js']);
    state.chain = 3;
    Object.assign(at(state, 4, 0)!, { phase: 'lock', timer: 10 });
    const events = step(state);
    expect(ofType(events, 'matched')[0]!.hands[0]).toMatchObject({ points: 100, multiplier: 1 });
    expect(state.chain).toBe(3);
    expect(ofType(events, 'chainAdvanced')).toHaveLength(0);
  });

  it('drops the mark from a tile that settles without matching', () => {
    const state = boardState(['Ks .. ..', 'Ts Th Td']);
    const events = advance(state, 100);
    expect(at(state, 0, 0)).toMatchObject({ rank: 3, chain: false });
    expect(state.chain).toBe(1);
    expect(ofType(events, 'chainEnded')).toHaveLength(0);
  });
});

describe('tide', () => {
  const rowZeroHands = (state: GameState) =>
    findHands(state.board, state.config.columns, state.config.rows).filter((h) =>
      h.cells.some((c) => c.row === 0),
    );

  it('adds the preview row after exactly the level interval', () => {
    for (const level of [1, 2]) {
      const state = createGame(3);
      state.level = level;
      const interval = state.config.rowIntervals[level - 1]!;
      const preview = state.nextRow.map((c) => c.id);
      expect(ofType(advance(state, interval - 1), 'rowAdded')).toHaveLength(0);
      expect(ofType(step(state), 'rowAdded')[0]?.ids).toEqual(preview);
      expect(state.rise).toBe(0);
    }
  });

  it('has a decreasing interval table with a floor', () => {
    const table = createConfig().rowIntervals;
    expect(table.slice(0, 3)).toEqual([480, 451, 423]);
    expect(table.at(-1)).toBe(90);
  });

  it('rises much faster while raise is held', () => {
    const state = createGame(3);
    step(state, [{ type: 'raise', held: true }]);
    expect(ofType(advance(state, 15), 'rowAdded')).toHaveLength(1);
    step(state, [{ type: 'raise', held: false }]);
    expect(ofType(advance(state, 100), 'rowAdded')).toHaveLength(0);
  });

  it.each([5, 6])('never brings a ready hand, %i columns, with or without fallback', (columns) => {
    for (const rerollLimit of [32, 0]) {
      for (let seed = 0; seed < 20; seed++) {
        const state = createGame(seed, createConfig({ columns, rerollLimit }));
        expect(findHands(state.board, columns, state.config.rows)).toEqual([]);
        expect(tileCount(state)).toBe(columns * 5);
        step(state, [{ type: 'raise', held: true }]);
        for (let t = 0; t < 120; t++) {
          if (ofType(step(state), 'rowAdded').length) expect(rowZeroHands(state)).toEqual([]);
        }
      }
    }
  });

  it('keeps the shown preview and scores a hand it completes on arrival', () => {
    const state = boardState(['Ts .. ..', 'Th .. ..']);
    state.nextRow = state.nextRow.map((c, i) => ({ ...c, rank: i % 2, suit: 1 + (i % 2) }));
    const shown = JSON.parse(JSON.stringify(state.nextRow));
    state.rise = ROW_UNITS - 1;
    expect(ofType(step(state), 'rowAdded')).toHaveLength(1);
    expect(at(state, 0, 0)).toMatchObject(shown[0]);
    const matched = ofType(step(state), 'matched');
    expect(matched[0]?.hands).toHaveLength(1);
    expect(matched[0]?.hands[0]).toMatchObject({ type: 'kind', points: 100 });
  });

  it('carries an in-flight move across a row shift', () => {
    const state = boardState(['Ts .. ..']);
    state.rise = ROW_UNITS - 1;
    const events = step(state, [move(0, 0, 1)]);
    expect(ofType(events, 'rowAdded')).toHaveLength(1);
    expect(at(state, 1, 1)).toMatchObject({ rank: 0, phase: 'move', timer: 3 });
    advance(state, 3);
    expect(at(state, 1, 1)?.phase).toBe('settled');
  });

  it('carries a falling tile across a row shift', () => {
    const state = boardState(['Ks .. ..', '.. .. ..', '.. .. ..', '.. .. ..']);
    advance(state, 7);
    expect(at(state, 0, 3)?.phase).toBe('fall');
    state.rise = ROW_UNITS - 1;
    step(state);
    expect(at(state, 0, 4)?.phase).toBe('fall');
    advance(state, 20);
    expect(at(state, 0, 1)).toMatchObject({ rank: 3, phase: 'settled' });
  });
});

describe('danger and game over', () => {
  it('ends the game when the countdown runs out, without pushing a tile off', () => {
    const state = boardState(TALL);
    state.rise = ROW_UNITS - 1;
    const events: GameEvent[] = advance(state, 120);
    expect(ofType(events, 'dangerStarted')).toHaveLength(1);
    expect(ofType(events, 'rowAdded')).toHaveLength(0);
    expect(state.over).toBe(false);
    expect(ofType(step(state), 'gameOver')).toHaveLength(1);
    expect(tileCount(state)).toBe(12);
    const frozen = structuredClone(state);
    expect(step(state, [move(0, 0, 1)])).toEqual([]);
    expect(state).toEqual(frozen);
  });

  it('pauses while tiles are locked', () => {
    const tall = TALL.map((line, i) => (i === 11 ? 'Ts Th Td' : line));
    const state = boardState(tall);
    step(state);
    advance(state, 30);
    expect(state.danger).toBe(120);
  });

  it('ends danger once the top row empties', () => {
    const state = boardState(TALL);
    step(state);
    // Slide the top tile over the empty column: it falls out of the top row.
    const events = step(state, [move(0, 11, 1)]);
    events.push(...advance(state, 20));
    expect(ofType(events, 'dangerEnded')).toHaveLength(1);
    expect(state.danger).toBeNull();
    expect(state.over).toBe(false);
  });
});
