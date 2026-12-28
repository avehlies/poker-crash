import { describe, expect, it } from 'vitest';
import { clearRun, clearRuns, defaultSettings, loadRun, loadSave, migrate, saveRun, SAVE_KEY, takeUp, writeSave } from '../src/app/save';
import { dailyConfig, dailySeed, EASED_DAY } from '../src/app/daily';
import { bestSwap } from '../src/app/hint';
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
  it('takes up what another tab saved, so a later save keeps it', () => {
    const store = memory();
    const here = loadSave(store).save;
    const there = loadSave(store).save;
    there.progress.bestSprint = 4200;
    writeSave(there, store);
    expect(takeUp(here, 'something else', store)).toBe(false);
    expect(here.progress.bestSprint).not.toBe(4200);
    expect(takeUp(here, SAVE_KEY, store)).toBe(true);
    here.settings.highContrast = true;
    writeSave(here, store);
    const stored = loadSave(store).save;
    expect([stored.progress.bestSprint, stored.settings.highContrast]).toEqual([4200, true]);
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

describe('daily save', () => {
  it('reads results field by field', () => {
    const daily = {
      3: { score: 500.5, best: 20, chain: 3, hand: 'flush', late: true },
      4: { score: -1, best: 'x', hand: 'pair' },
      5: 7,
      0: {},
      x: {},
    };
    expect(migrate(JSON.stringify({ progress: { daily } })).progress.daily).toEqual({
      3: { score: 500, best: 500, chain: 3, hand: 'flush', late: true },
      4: { score: 0, best: 0, chain: 1, hand: null, late: false },
    });
    expect(migrate(null).progress.daily).toEqual({});
  });

  const newRun = () => {
    const seed = dailySeed(1);
    const session = createSession({ seed, config: dailyConfig(1) });
    return { seed, session };
  };
  const snapshot = (session: ReturnType<typeof createSession>) => ({
    state: session.state,
    commands: session.replay.commands,
    ticks: session.replay.ticks,
    bestChain: session.bestChain,
    bestHand: session.bestHand,
    stretches: session.stretches,
    late: false,
  });
  /** Slides tiles about, raising now and then. */
  const play = (session: ReturnType<typeof createSession>, from: number, to: number) => {
    for (let i = from; i < to; i++) {
      if (i % 20 === 0) {
        session.select({ col: (i / 20) % 5, row: (i / 20) % 3 });
        session.slideSelected(1);
      }
      session.tick(i % 200 < 30);
    }
  };

  it('resumes a run exactly', () => {
    const { seed, session } = newRun();
    play(session, 0, 700);
    const store = memory();
    saveRun(1, snapshot(session), store);
    const loaded = loadRun(1, store)!;
    const resumed = createSession({ seed, ...loaded });
    expect([resumed.bestChain, resumed.bestHand]).toEqual([session.bestChain, session.bestHand]);
    play(session, 700, 1500);
    play(resumed, 700, 1500);
    expect(hashState(resumed.state)).toBe(hashState(session.state));
    expect(resumed.bestHand).toBe(session.bestHand);
  });

  it('keeps the three latest and rejects damage', () => {
    const run = snapshot(newRun().session);
    const store = memory();
    for (const day of [1, 2, 3, 1, 4]) saveRun(day, run, store);
    expect([1, 2, 3, 4].map((day) => loadRun(day, store) !== null)).toEqual([true, false, true, true]);
    clearRun(3, store);
    expect(loadRun(3, store)).toBeNull();
    clearRuns(store);
    expect(loadRun(4, store)).toBeNull();

    saveRun(1, run, store);
    const stored = store.getItem('pokerCrash.dailyRuns')!;
    const damage: ((r: any) => void)[] = [
      (r) => (r.version = 0),
      (r) => (r.state.over = true),
      (r) => r.state.board.pop(),
      (r) => (r.state.board[0].rank = 9),
      (r) => (r.state.nextRow[0] = null),
      (r) => (r.state.config.timeLimit = 1),
      (r) => delete r.state.dealt,
      (r) => (r.bestHand = 'pair'),
      (r) => r.stretches.pop(),
      (r) => (r.stretches[0] = -1),
      (r) => (r.ticks = 1),
      (r) => delete r.commands,
      (r) => (r.commands = [{ tick: 0, commands: [{ type: 'slow' }] }]),
    ];
    for (const hurt of damage) {
      const runs = JSON.parse(stored);
      hurt(runs[0]);
      expect(loadRun(1, memory({ 'pokerCrash.dailyRuns': JSON.stringify(runs) }))).toBeNull();
    }
    expect(loadRun(1, memory({ 'pokerCrash.dailyRuns': '{' }))).toBeNull();
    const broken = {
      getItem: () => {
        throw new Error('no');
      },
      setItem: () => {
        throw new Error('no');
      },
    };
    expect(() => saveRun(1, run, broken)).not.toThrow();
    expect(loadRun(1, null)).toBeNull();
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

describe('raise', () => {
  const rows = (session: ReturnType<typeof createSession>) => session.state.board.filter(Boolean).length / 6;

  it('brings one whole row for a tap', () => {
    const session = createSession({ seed: 7 });
    const before = rows(session);
    session.tick(true);
    for (let i = 0; i < 30; i++) session.tick(false);
    expect([rows(session), session.state.raising, session.state.rise]).toEqual([before + 1, false, expect.any(Number)]);
    expect(run(session.replay).board).toEqual(session.state.board);
  });

  it('keeps going while held, and finishes the row when let go', () => {
    const session = createSession({ seed: 7 });
    const before = rows(session);
    for (let i = 0; i < 20; i++) session.tick(true);
    for (let i = 0; i < 30; i++) session.tick(false);
    expect([rows(session), session.state.raising]).toEqual([before + 2, false]);
  });
});

describe('slider', () => {
  it('waits for a blocked way only while the tile is held', () => {
    const state = createGame(1, createConfig({ tide: false }), parseLayout(['Ts Jh .. .. .. ..']));
    state.board[1]!.phase = 'lock';
    const slide = { id: state.board[0]!.id, target: 3 };
    expect(advanceSlide(state, { ...slide, held: true })).toEqual({ command: null, done: false });
    expect(advanceSlide(state, slide)).toEqual({ command: null, done: true, blocked: 1 });
  });

  it('stops at kelp and when the moves are spent', () => {
    const state = createGame(1, createConfig({ mode: 'puzzle', moveLimit: 1 }), parseLayout(['Ts Jh .. Qd .. ..']));
    const id = state.board[0]!.id;
    const slide = { id, target: 4 };
    expect(advanceSlide(state, slide).command).not.toBeNull();
    state.board[1]!.coat = 'kelp';
    expect(advanceSlide(state, slide)).toEqual({ command: null, done: true, blocked: 1 });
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

describe('the eased Daily Tide', () => {
  it('leaves the days already played under their own rules', () => {
    expect([dailyConfig(EASED_DAY - 1).rowTicks, dailyConfig(EASED_DAY - 1).speedupPercent]).toEqual([360, 20]);
    expect([dailyConfig(EASED_DAY).rowTicks, dailyConfig(EASED_DAY).speedupPercent]).toEqual([420, 15]);
  });

  it('points at the best swap, and at nothing when there is none', () => {
    const state = createGame(1, createConfig({ tide: false }), parseLayout(['Ks Qh Kd Kc .. ..']));
    expect(bestSwap(state)).toEqual([{ col: 0, row: 0 }, { col: 1, row: 0 }]);
    state.board[1]!.coat = 'kelp';
    expect(bestSwap(state)).toBeNull();
  });
});
