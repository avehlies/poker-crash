import { describe, expect, it } from 'vitest';
import { dailyPuzzle, puzzleDayLine, puzzleShareText, puzzleStreak, SPARE_MOVES } from '../src/app/dailyPuzzle';
import { createSession } from '../src/app/session';
import { createConfig, parseLayout } from '../src/core';
import { DAILY_PUZZLES } from '../src/levels/dailyPuzzles';
import { parseLayout as parseBoard, play, solve } from '../tools/puzzles/sim';

describe('daily puzzles', () => {
  it('has a year of different boards', () => {
    expect(DAILY_PUZZLES.length).toBe(366);
    expect(new Set(DAILY_PUZZLES.map((p) => p[0])).size).toBe(DAILY_PUZZLES.length);
  });

  it('mixes the shapes and the difficulty', () => {
    const shape = ([text]: (typeof DAILY_PUZZLES)[number]) => {
      const rows = text.split('/').map((line) => line.split(' '));
      return rows[0]!.map((_, col) => rows.filter((row) => row[col] !== '..').length).join('');
    };
    const shapes = DAILY_PUZZLES.map(shape);
    expect(shapes.filter((s, i) => s === shapes[i - 1])).toEqual([]);
    expect(Math.max(...shapes.map((s) => shapes.filter((t) => t === s).length))).toBeLessThanOrEqual(8);
    expect(DAILY_PUZZLES.filter((p) => p[1] === 4)).toHaveLength(122);
  });

  it('can each be solved in par and no fewer, starting as the hint says', () => {
    for (const [text, par, col, row, dir] of DAILY_PUZZLES) {
      const board = parseBoard(text.split('/'));
      const solution = solve(board, par);
      expect(solution && solution !== 'tooBig' ? solution.depth : null, text).toBe(par);
      const rest = solve(play(board, { col, row, dir }).board, par - 1);
      expect(rest, text).not.toBeNull();
    }
  }, 120_000);

  it('loads into the game with spare moves and comes round again', () => {
    const { puzzle, par } = dailyPuzzle(1);
    const config = createConfig({ mode: 'puzzle', moveLimit: puzzle.moveLimit });
    const session = createSession({ seed: 1, config, layout: parseLayout(puzzle.layout) });
    expect(session.state.config.moveLimit).toBe(par + SPARE_MOVES);
    expect(dailyPuzzle(367).puzzle.layout).toEqual(puzzle.layout);
  });

  it('shares a square for each move', () => {
    const text = puzzleShareText(3, { moves: 5, solved: true, hint: true }, 3);
    expect(text).toBe(
      'Poker Crash 🧩 Daily Puzzle #3\n🟦🟦🟦🟨🟨\n5 moves · par 3 · with a hint\nCan you beat it? https://pokercrash.com',
    );
    expect(puzzleDayLine(undefined, 3)).toBe('New today · par 3');
    expect(puzzleDayLine({ moves: 1, solved: false, hint: false }, 3)).toBe('1 move so far · par 3');
  });
});

describe('daily puzzle streak', () => {
  it('counts solved days in a row', () => {
    const day = (solved: boolean) => ({ moves: 3, solved, hint: false });
    const days = { 1: day(true), 3: day(true), 4: day(true), 5: day(false) };
    expect([4, 5, 3, 1].map((d) => puzzleStreak(days, d))).toEqual([2, 0, 1, 1]);
    expect(puzzleShareText(4, day(true), 3, 2)).toContain('3 moves · par 3 · 2-day streak');
  });
});
