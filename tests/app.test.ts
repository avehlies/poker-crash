import { describe, expect, it } from 'vitest';
import { defaultSettings, loadSave, migrate, SAVE_KEY, writeSave } from '../src/app/save';
import { nextPuzzle, unlockedPuzzles } from '../src/app/puzzles';
import { createSession } from '../src/app/session';
import { atRest, canStillPass, instructionFor, newStepGame, passes, swellTargetId } from '../src/app/tutorial';
import { createConfig, createGame, hashState, parseLayout, run, step, twistAt } from '../src/core';
import { playEvents } from '../src/audio/events';
import { advanceSlide } from '../src/input/slider';
import { PUZZLES } from '../src/levels/puzzles';
import { TUTORIAL } from '../src/levels/tutorial';
import { createMotion } from '../src/render/motion';
import { gridFocus } from '../src/ui/menuNav';

const memory = (entries: Record<string, string> = {}) => ({
  getItem: (key: string) => entries[key] ?? null,
  setItem: (key: string, value: string) => void (entries[key] = value),
});

describe('save', () => {
  it('starts with defaults and knows the first launch', () => {
    const { save, first } = loadSave(memory());
    expect(first).toBe(true);
    expect(save.settings).toEqual(defaultSettings());
    writeSave(save, memory());
  });
  it('takes over the best score of the first release', () => {
    const { save, first } = loadSave(memory({ 'pokerCrash.best': '900' }));
    expect([first, save.progress.bestEndless]).toEqual([false, 900]);
  });
  it('keeps the good fields of a damaged record', () => {
    const stored = JSON.stringify({ version: 99, settings: { music: 500, hand: 'left', muted: 'yes' }, progress: { solved: [1, 'a', 'a'] } });
    const save = migrate(stored);
    expect(save.settings).toMatchObject({ music: 100, hand: 'left', muted: false });
    expect(save.progress.solved).toEqual(['a']);
    for (const bad of ['{', 'null', '[1]', '3']) expect(migrate(bad).settings).toEqual(defaultSettings());
  });
  it('survives storage that throws', () => {
    const broken = {
      getItem: () => {
        throw new Error('no');
      },
      setItem: () => {
        throw new Error('no');
      },
    };
    const { save } = loadSave(broken);
    expect(() => writeSave(save, broken)).not.toThrow();
    const store = memory();
    writeSave(save, store);
    expect(store.getItem(SAVE_KEY)).toContain('"version":1');
  });
});

describe('puzzle unlocks', () => {
  const list = ['a1', 'a2', 'a3', 'a4', 'a5', 'b1', 'b2'].map((id) => ({ id, group: id[0]! }));
  it('opens each group’s first and the next three unsolved', () => {
    expect([...unlockedPuzzles(list, [])]).toEqual(['a1', 'a2', 'a3', 'a4', 'b1']);
    expect([...unlockedPuzzles(list, ['a2'])]).toEqual(['a1', 'a2', 'a3', 'a4', 'a5', 'b1']);
  });
  it('finds the next one to play', () => {
    expect(nextPuzzle(list, ['a1'], 'a1')).toBe('a2');
    expect(nextPuzzle(list, ['b1'], 'b1')).toBe('a1');
    expect(nextPuzzle(list, list.map((p) => p.id), 'a1')).toBeNull();
  });
});

const first = PUZZLES[0]!;
const puzzleSession = (p = first) =>
  createSession({
    seed: 1,
    config: createConfig({ mode: 'puzzle', moveLimit: p.moveLimit }),
    layout: parseLayout(p.layout),
    cursor: { col: 3, row: 0 },
  });

describe('puzzle session', () => {
  it('undoes a move, replay included', () => {
    const session = puzzleSession(PUZZLES[1]!);
    const before = hashState(session.state);
    expect(session.undo()).toBe(false);
    session.slideSelected(1);
    for (let i = 0; i < 60; i++) session.tick(false);
    expect(session.state.moves).toBe(1);
    expect(session.undo()).toBe(true);
    expect(hashState(session.state)).toBe(before);
    expect(session.replay).toMatchObject({ ticks: 0, commands: [] });
  });
  it('waits for rest, holds one move and replays with its layout', () => {
    const session = puzzleSession(PUZZLES[2]!);
    session.select({ col: 5, row: 0 });
    session.slideSelected(-1);
    session.tick(false);
    session.slideSelected(-1);
    session.slideSelected(-1);
    session.slideSelected(-1);
    for (let i = 0; i < 100; i++) session.tick(false);
    expect(session.state.moves).toBe(2);
    expect(session.state.finished).toBe('solved');
    expect(hashState(run(session.replay))).toBe(hashState(session.state));
  });
});

describe('slider', () => {
  it('stops at kelp and when the moves are spent', () => {
    const state = createGame(1, createConfig({ mode: 'puzzle', moveLimit: 1 }), parseLayout(['Ts Jh .. Qd .. ..']));
    const id = state.board[0]!.id;
    const slide = { id, target: 4 };
    expect(advanceSlide(state, slide).command).not.toBeNull();
    state.board[1]!.coat = 'kelp';
    expect(advanceSlide(state, slide)).toEqual({ command: null, done: true });
    state.board[1]!.coat = null;
    state.board[0]!.coat = 'kelp';
    expect(advanceSlide(state, slide).done).toBe(true);
    state.board[0]!.coat = null;
    state.moves = 1;
    expect(advanceSlide(state, slide)).toEqual({ command: null, done: true });
  });
});

describe('twistByLevel', () => {
  const config = () => createConfig({ twistByLevel: ['none', 'kelp', 'surge'], levelCards: 3, tide: true });
  it('picks by level and keeps the last', () => {
    expect([1, 2, 3, 9].map((level) => twistAt(config(), level))).toEqual(['none', 'kelp', 'surge', 'surge']);
    expect(() => createConfig({ twistByLevel: [] })).toThrow();
    expect(() => createConfig({ twistByLevel: ['fog' as 'ice'] })).toThrow();
  });
  it('coats rows from the new level on, and replays exactly', () => {
    const state = createGame(7, config());
    const replay = { version: 2, seed: 7, config: config(), commands: [{ tick: 0, commands: [{ type: 'raise' as const, held: true }] }], ticks: 90 };
    state.level = 1;
    step(state);
    expect(state.nextRow.some((c) => c.coat)).toBe(false);
    state.level = 2;
    state.raising = true;
    while (!state.board.some((t) => t?.coat === 'kelp') && state.tick < 500) step(state);
    expect(state.board.some((t) => t?.coat === 'kelp')).toBe(true);
    expect(hashState(run(replay))).toBe(hashState(run(structuredClone(replay))));
  });
});

describe('tutorial progress', () => {
  it('passes every step with its solution', () => {
    for (const lesson of TUTORIAL) {
      const state = newStepGame(lesson);
      const target = swellTargetId(lesson, state);
      const moves = lesson.success.event === 'swell' ? [{ type: 'break' as const, ...lesson.swellTarget! }] : lesson.solution.map((m) => ({ type: 'move' as const, ...m }));
      let passed = false;
      for (const command of moves) {
        const events = step(state, [command]);
        for (let i = 0; i < 300; i++) events.push(...step(state));
        passed ||= passes(lesson, events, target);
        expect(atRest(state), lesson.id).toBe(true);
      }
      expect(passed, lesson.id).toBe(true);
    }
  });
  it('notices when a step can no longer be passed', () => {
    const three = TUTORIAL[1]!;
    const state = newStepGame(three);
    expect(canStillPass(three, state)).toBe(true);
    state.board[0] = state.board[1] = null;
    expect(canStillPass(three, state)).toBe(false);
  });
  it('wants the right tile broken, and names the control', () => {
    const swell = TUTORIAL[7]!;
    const state = newStepGame(swell);
    const events = step(state, [{ type: 'break', col: 2, row: 0 }]);
    expect(passes(swell, events, swellTargetId(swell, state))).toBe(false);
    expect(canStillPass(swell, state)).toBe(false);
    expect(['touch', 'keyboard', 'gamepad'].map((d) => instructionFor(swell, d as 'touch'))).toEqual([
      expect.stringContaining('Break'),
      expect.stringContaining('press Q'),
      expect.stringContaining('press Y'),
    ]);
  });
});

describe('motion', () => {
  it('drops the whole stack together after a crash, with no preview row', () => {
    const state = createGame(1, createConfig({ tide: false }), parseLayout(['Ts .. .. .. .. ..', 'Jh .. .. .. .. ..', 'Qd .. .. .. .. ..']));
    const top = state.board[12]!.id;
    const motion = createMotion();
    motion.reset(state);
    state.swell = 1000;
    motion.sync(state, step(state, [{ type: 'crash' }]));
    const at = { col: 0, row: 0 };
    motion.position(top, 0, at);
    expect(at.row).toBeGreaterThan(1.8);
    let previous = at.row;
    for (let i = 0; i < 40; i++) {
      motion.sync(state, step(state));
      motion.position(top, 0, at);
      expect(at.row).toBeLessThanOrEqual(previous);
      expect(previous - at.row).toBeLessThan(0.2);
      previous = at.row;
    }
    expect(at.row).toBe(0);
  });
});

it('gives a stuck puzzle no fanfare', () => {
  const played: string[] = [];
  const sink = { play: (name: string) => played.push(name), setDanger: () => {} };
  for (const reason of ['stuck', 'solved', 'time']) playEvents([{ type: 'finished', reason } as { type: string }], sink);
  expect(played).toEqual(['puzzleSolved', 'sprintFinish']);
});

it('moves through a grid by rows', () => {
  const box = (col: number, row: number) => ({ x: col * 50, y: row * 50, width: 40, height: 40 });
  const boxes = [box(0, 0), box(1, 0), box(2, 0), box(0, 1), box(1, 1)];
  expect(gridFocus(boxes, 1, 'down')).toBe(4);
  expect(gridFocus(boxes, 2, 'down')).toBe(4);
  expect(gridFocus(boxes, 4, 'down')).toBe(1);
  expect(gridFocus(boxes, 0, 'up')).toBe(3);
  expect(gridFocus(boxes, 2, 'right')).toBe(3);
});
