import { describe, expect, it } from 'vitest';
import { createConfig, createGame, findHands, parseLayout, REPLAY_VERSION, ROW_UNITS, run, step } from '../../src/core';
import type { Command, GameConfig, GameState, Replay } from '../../src/core';
import { advance, at, boardState, move, ofType, TALL, tileCount } from './helpers';

const smash = (col: number, row: number): Command => ({ type: 'break', col, row });
const slow: Command = { type: 'slow' };
const crash: Command = { type: 'crash' };

function puzzle(rows: string[], overrides: Partial<GameConfig> = {}) {
  const layout = parseLayout(rows);
  return createGame(1, createConfig({ mode: 'puzzle', columns: layout[0]!.length, ...overrides }), layout);
}

/** A board with the swell meter already filled. */
function full(picture: string[], overrides: Partial<GameConfig> = {}): GameState {
  const state = boardState(picture, overrides);
  state.swell = 1000;
  return state;
}

/** Ignored commands change nothing: compare with a game that received none. */
function expectIgnored(state: GameState, ...commands: Command[]) {
  const control = structuredClone(state);
  step(state, commands);
  step(control);
  expect(state).toEqual(control);
}

describe('swell meter', () => {
  it('gains per cleared tile and extra on a chain advance', () => {
    const column = ['Kc', 'Kd', 'Ah', 'Jh', 'Th', 'Qh', 'Ks'].map((c) => `${c} .. ..`);
    const state = boardState(column);
    advance(state, 41);
    expect(state.swell).toBe(4 * 8);
    advance(state, 160);
    expect(state.cleared).toBe(7);
    expect(state.swell).toBe(7 * 8 + 15);
  });

  it('announces each threshold once when crossed, and caps', () => {
    const state = boardState(['Ts Th Td']);
    state.swell = 190;
    const events = advance(state, 41);
    expect(ofType(events, 'swellReady')).toEqual([{ type: 'swellReady', action: 'break', swell: 214 }]);
    const capped = boardState(['Ts Th Td']);
    capped.swell = 990;
    expect(ofType(advance(capped, 41), 'swellReady').map((e) => e.action)).toEqual(['crash']);
    expect(capped.swell).toBe(1000);
  });

  it('ignores commands without enough swell or a valid target', () => {
    const state = boardState(['Ks .. ..', 'Jh Qd ..']);
    state.swell = 199;
    expectIgnored(state, smash(0, 0), slow, crash);
    state.swell = 1000;
    expectIgnored(state, smash(2, 0), smash(3, 0), smash(0, 12), smash(0.5, 0), smash(-1, 0));
  });
});

describe('break', () => {
  it('removes a tile and lets those above fall with a chain mark', () => {
    const state = full(['Th .. ..', 'Ks .. ..', 'Qd Ts Td']);
    const events = step(state, [smash(0, 0)]);
    expect(ofType(events, 'broken')).toMatchObject([{ col: 0, row: 0 }]);
    expect(state).toMatchObject({ swell: 800, broken: 1, cleared: 0, chain: 1 });
    expect(at(state, 0, 1)).toMatchObject({ phase: 'hang', chain: true });
    expect(tileCount(state)).toBe(4);
  });

  it('can begin a chain without raising the chain number itself', () => {
    // Breaking the K drops the T beside Ts Td.
    const state = full(['Th .. ..', 'Ks Ts Td', 'Qd Jh Ac']);
    const events = step(state, [smash(0, 1)]);
    expect(state.chain).toBe(1);
    events.push(...advance(state, 20));
    expect(ofType(events, 'matched')[0]).toMatchObject({ chain: 2 });
  });

  it('breaks a hanging tile but not a sliding or locked one', () => {
    const hanging = full(['Ts .. ..', '.. .. ..']);
    step(hanging);
    step(hanging, [smash(0, 1)]);
    expect(tileCount(hanging)).toBe(0);
    const locked = full(['Ts Th Td']);
    step(locked);
    expectIgnored(locked, smash(0, 0));
    const sliding = full(['Ts .. ..']);
    step(sliding, [move(0, 0, 1)]);
    expectIgnored(sliding, smash(1, 0));
  });
});

describe('slow', () => {
  it('quarters the tide for 480 ticks and does not stack', () => {
    const state = createGame(3);
    state.swell = 1000;
    const plain = createGame(3);
    step(plain);
    expect(ofType(step(state, [slow]), 'slowStarted')).toHaveLength(1);
    step(state, [slow]);
    expect(state.swell).toBe(650);
    const events = advance(state, 477);
    expect(state.slow).toBe(1);
    events.push(...advance(state, 1));
    expect(ofType(events, 'slowEnded')).toHaveLength(1);
    expect(state.rise).toBe(plain.rise * 120);
    step(state);
    expect(state.rise).toBe(plain.rise * 121);
  });

  it('halves hanging and falling speed but not sliding', () => {
    const state = full(['Ts .. ..', '.. .. ..', '.. .. ..', 'Jh .. ..']);
    state.board[0] = null;
    const events = step(state, [slow]);
    let ticks = 1;
    while (at(state, 0, 0)?.phase !== 'settled' || at(state, 0, 1)) {
      events.push(...step(state));
      ticks++;
    }
    expect(ticks).toBeGreaterThanOrEqual(2 * (6 + 3 * 2) - 1);
    step(state, [move(0, 0, 1)]);
    advance(state, 3);
    expect(at(state, 1, 0)?.phase).toBe('settled');
  });
});

describe('crash', () => {
  it('washes the bottom two rows away and shifts the rest down intact', () => {
    const state = full(['Ks .. ..', 'Qd .. ..', 'Jh Ts ..', 'Td Ac Kh']);
    const top = [at(state, 0, 2)!.id, at(state, 0, 3)!.id];
    const events = step(state, [crash]);
    expect(ofType(events, 'crashed')[0]?.ids).toHaveLength(5);
    expect(state).toMatchObject({ swell: 0, washed: 5, cleared: 0 });
    expect([at(state, 0, 0)!.id, at(state, 0, 1)!.id]).toEqual(top);
    expect(tileCount(state)).toBe(2);
  });

  it('keeps in-flight phases and is refused while anything is locked', () => {
    const falling = full(['Ks .. ..', '.. .. ..', '.. .. ..', 'Jh .. ..', 'Qd .. ..', 'Th .. ..']);
    falling.board[3 * 3] = null;
    falling.board[4 * 3] = null;
    advance(falling, 2);
    const timer = at(falling, 0, 5)!.timer;
    step(falling, [crash]);
    expect(at(falling, 0, 3)).toMatchObject({ phase: 'hang', timer: timer - 1 });
    const locked = full(['Ks .. ..', 'Ts Th Td']);
    step(locked);
    expectIgnored(locked, crash);
  });

  it('ends danger', () => {
    const state = full(TALL);
    step(state);
    const events = step(state, [crash]);
    expect(ofType(events, 'dangerEnded')).toHaveLength(1);
  });
});

describe('tide off', () => {
  it('has no preview, rise, raise or danger', () => {
    const state = boardState(TALL, { tide: false });
    expect(state.nextRow).toEqual([]);
    const events = step(state, [{ type: 'raise', held: true }]);
    events.push(...advance(state, 600));
    expect(events).toEqual([]);
    expect(state).toMatchObject({ rise: 0, raising: false, danger: null, over: false });
    expect(createGame(1, createConfig({ tide: false })).nextRow).toEqual([]);
  });
});

describe('sprint', () => {
  it('finishes on time', () => {
    const state = createGame(1, createConfig({ mode: 'sprint', timeLimit: 100 }));
    expect(advance(state, 99)).toEqual([]);
    expect(ofType(step(state), 'finished')).toEqual([{ type: 'finished', reason: 'time', score: 0 }]);
    expect(state).toMatchObject({ over: true, finished: 'time' });
    expect(step(state, [move(0, 0, 1)])).toEqual([]);
  });

  it('refuses commands after time but lets chains resolve', () => {
    const column = ['Kc', 'Kd', 'Ah', 'Jh', 'Th', 'Qh', 'Ks'].map((c) => `${c} .. ..`);
    const state = boardState(column, { mode: 'sprint', timeLimit: 10 });
    state.swell = 1000;
    advance(state, 10);
    expect(state.over).toBe(false);
    const rise = state.rise;
    const events = step(state, [move(0, 0, 1), crash, { type: 'raise', held: true }]);
    expect(events).toEqual([]);
    events.push(...advance(state, 300));
    expect(ofType(events, 'matched').at(-1)).toMatchObject({ chain: 2 });
    expect(ofType(events, 'finished')).toEqual([{ type: 'finished', reason: 'time', score: 400 }]);
    expect(state.rise).toBe(rise);
  });

  it('defaults to three minutes', () => {
    expect(createConfig({ mode: 'sprint' }).timeLimit).toBe(10800);
  });
});

describe('puzzle', () => {
  it('parses rows top to bottom', () => {
    const state = puzzle(['.. Ah ..', 'Ts Jd Qc']);
    expect(at(state, 0, 0)).toMatchObject({ rank: 0, suit: 0 });
    expect(at(state, 1, 1)).toMatchObject({ rank: 4, suit: 1 });
    expect(at(state, 2, 1)).toBeNull();
    expect(state.nextRow).toEqual([]);
    expect(() => parseLayout(['Xx'])).toThrow();
    expect(() => createGame(1, createConfig({ mode: 'puzzle' }), parseLayout(['Ts']))).toThrow();
    expect(() => createConfig({ mode: 'puzzle', tide: true })).toThrow();
  });

  it('is solved when the board empties, with swell disabled', () => {
    const state = puzzle(['Ts Th .. Td'], { moveLimit: 1 });
    const events = step(state, [move(3, 0, -1)]);
    events.push(...advance(state, 60));
    expect(ofType(events, 'finished')).toEqual([{ type: 'finished', reason: 'solved', score: 100 }]);
    expect(state).toMatchObject({ swell: 0, moves: 1, finished: 'solved' });
  });

  it('is stuck once the moves are gone and everything rests', () => {
    const state = puzzle(['Ts Jh Qd ..'], { moveLimit: 2 });
    step(state, [move(2, 0, 1)]);
    step(state, [move(0, 0, -1)]); // invalid: not counted
    advance(state, 5);
    expect(state.moves).toBe(1);
    const events = step(state, [move(3, 0, -1), move(1, 0, 1)]);
    expect(ofType(events, 'moved')).toHaveLength(1);
    events.push(...advance(state, 10));
    expect(ofType(events, 'finished')[0]?.reason).toBe('stuck');
    expect(state.moves).toBe(2);
  });

  it('replays with its layout', () => {
    const layout = parseLayout(['Ts Th .. Td']);
    const config = createConfig({ mode: 'puzzle', columns: 4 });
    const replay: Replay = {
      version: REPLAY_VERSION,
      seed: 1,
      config,
      layout,
      commands: [{ tick: 0, commands: [move(3, 0, -1)] }],
      ticks: 60,
    };
    expect(run(replay).finished).toBe('solved');
  });
});

describe('twists', () => {
  const coats = (state: GameState) => state.nextRow.filter((c) => c.coat !== null).map((c) => c.coat);

  it('coats only arriving rows, by the configured count', () => {
    for (const [twist, count] of [['kelp', 1], ['ice', 2]] as const) {
      for (let seed = 0; seed < 20; seed++) {
        const state = createGame(seed, createConfig({ twist, kelpPerRow: 1, icePerRow: 2 }));
        expect(state.board.every((t) => !t?.coat)).toBe(true);
        expect(coats(state)).toEqual(new Array(count).fill(twist));
      }
    }
    expect(coats(createGame(1))).toEqual([]);
    expect(() => createConfig({ icePerRow: 3 })).toThrow();
  });

  it('cannot move or swap with kelp, which still falls and matches', () => {
    const state = boardState(['Ts Jh ..']);
    at(state, 0, 0)!.coat = 'kelp';
    expectIgnored(state, move(0, 0, 1), move(1, 0, -1));
    const hand = boardState(['Ts .. ..', '.. Th Td']);
    at(hand, 0, 1)!.coat = 'kelp';
    expect(ofType(advance(hand, 20), 'matched')).toHaveLength(1);
  });

  it('untangles kelp beside a clear, not diagonally', () => {
    const state = boardState(['Ks .. .. Qh', 'Ts Th Td Jc'], { twist: 'kelp' });
    at(state, 3, 0)!.coat = 'kelp';
    at(state, 3, 1)!.coat = 'kelp';
    const events = advance(state, 41);
    expect(ofType(events, 'untangled')).toMatchObject([{ cells: [{ col: 3, row: 0 }] }]);
    expect(at(state, 3, 0)?.coat).toBeNull();
    expect(at(state, 3, 1)?.coat).toBe('kelp');
  });

  it('keeps ice out of hands until thawed, but lets it move', () => {
    const state = boardState(['Ks Kh Kd ..'], { twist: 'ice' });
    at(state, 2, 0)!.coat = 'ice';
    expect(ofType(advance(state, 5), 'matched')).toHaveLength(0);
    expect(ofType(step(state, [move(2, 0, 1)]), 'moved')).toHaveLength(1);
    const thaw = boardState(['Ks Kh Kd', 'Ts Th Td'], { twist: 'ice' });
    at(thaw, 1, 1)!.coat = 'ice';
    const events = advance(thaw, 120);
    expect(ofType(events, 'thawed')).toHaveLength(1);
    expect(ofType(events, 'matched')).toHaveLength(2);
    expect(tileCount(thaw)).toBe(0);
  });

  it('deals coated rows without ready hands', () => {
    for (let seed = 0; seed < 10; seed++) {
      const state = createGame(seed, createConfig({ twist: 'ice', icePerRow: 2 }));
      state.raising = true;
      for (let t = 0; t < 100; t++) {
        if (!ofType(step(state), 'rowAdded').length) continue;
        const cells = state.board.map((c) => (c?.coat === 'ice' ? null : c));
        expect(findHands(cells, 6, 12).filter((h) => h.cells.some((c) => c.row === 0))).toEqual([]);
      }
    }
  });

  it('warns, then surges two rows at raise speed every twenty seconds', () => {
    const state = createGame(2, createConfig({ twist: 'surge', initialRows: 0, rowTicks: 4000, rowTicksFloor: 4000 }));
    expect(ofType(advance(state, 1079), 'surgeWarning')).toEqual([]);
    expect(ofType(step(state), 'surgeWarning')).toEqual([{ type: 'surgeWarning', ticks: 120, rows: 2 }]);
    expect(ofType(advance(state, 119), 'rowAdded')).toEqual([]);
    const events = advance(state, 33);
    expect(ofType(events, 'rowAdded')).toHaveLength(2);
    expect(state.surge.rows).toBe(0);
    expect(state.rise).toBeLessThan(ROW_UNITS / 4);
    expect(ofType(advance(state, 1100), 'surgeWarning')).toHaveLength(1);
  });
});
