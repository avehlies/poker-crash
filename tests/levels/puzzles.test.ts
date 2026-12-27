import { describe, expect, it } from 'vitest';
import { PUZZLES } from '../../src/levels/puzzles';
import { replay } from '../../tools/puzzles/analyze';
import { differential } from '../../tools/puzzles/differential';
import { hasFloating, hasReadyHand, parseLayout, solve } from '../../tools/puzzles/sim';

const mirror = (layout: readonly string[]) => layout.map((line) => line.split(' ').reverse().join(' '));

/** The same for layouts that differ only by mirroring or renaming ranks and suits. */
function pattern(layout: readonly string[]): string {
  const read = (lines: readonly string[]) => {
    const ranks: string[] = [], suits: string[] = [];
    const id = (seen: string[], key: string) => (seen.includes(key) ? seen.indexOf(key) : seen.push(key) - 1);
    return lines
      .map((line) => line.split(' ').map((t) => (t === '..' ? '..' : `${id(ranks, t[0]!)}${id(suits, t[1]!)}`)).join(' '))
      .join('/');
  };
  return [read(layout), read(mirror(layout))].sort()[0]!;
}

describe('puzzles', () => {
  it('has 42 in five groups with unique ids, names and layouts', () => {
    expect(PUZZLES).toHaveLength(42);
    expect(PUZZLES.map((p) => p.group)).toEqual([
      ...Array(6).fill('Shore'), ...Array(9).fill('Reef'), ...Array(9).fill('Deep'), ...Array(6).fill('Trench'), ...Array(12).fill('Harbor'),
    ]);
    for (const key of [PUZZLES.map((p) => p.id), PUZZLES.map((p) => p.name), PUZZLES.map((p) => pattern(p.layout))]) {
      expect(new Set(key).size).toBe(42);
    }
  });

  it.each(PUZZLES)('$id $name is well formed and solved within its limit', (puzzle) => {
    for (const line of puzzle.layout) expect(line).toMatch(/^(\.\.|[TJQKA][shdc])( (\.\.|[TJQKA][shdc])){5}$/);
    expect(puzzle.layout.length).toBeLessThan(12);
    const board = parseLayout(puzzle.layout);
    expect(hasReadyHand(board)).toBe(false);
    expect(hasFloating(board)).toBe(false);
    expect(puzzle.solution).toHaveLength(puzzle.moveLimit);
    replay(puzzle.layout, puzzle.solution); // throws unless the board empties
  });

  it('has no shorter solution for puzzles of up to four moves', () => {
    for (const puzzle of PUZZLES.filter((p) => p.moveLimit <= 4)) {
      expect(solve(parseLayout(puzzle.layout), puzzle.moveLimit - 1), puzzle.id).toBeNull();
    }
  });

  it('introduces each hand, then chains, and ends with a royal flush', () => {
    const played = PUZZLES.map((p) => replay(p.layout, p.solution));
    const shapes = played.map((p) => p.shapes.join(' '));
    ['kind3-h', 'kind3-v', 'flush', 'fullHouse', 'straight', 'kind4'].forEach((shape, i) =>
      expect(shapes[i]).toContain(shape),
    );
    for (const p of played.slice(6, 24)) expect(p.maxChain).toBeGreaterThanOrEqual(2);
    for (const p of played.slice(24, 30)) expect(p.maxChain >= 3 || new Set(p.hands).size > 1).toBe(true);
    expect(played[29]!.hands).toContain('royalFlush');
  });

  it('ramps the harbor from four moves to six, every one with a chain', () => {
    const harbor = PUZZLES.slice(30);
    const limits = harbor.map((p) => p.moveLimit);
    expect(limits).toEqual([...limits].sort((a, b) => a - b));
    expect([limits[0], limits.at(-1)]).toEqual([4, 6]);
    for (const p of harbor) expect(replay(p.layout, p.solution).maxChain, p.id).toBeGreaterThanOrEqual(2);
  });

  it('has a solver that agrees with the core', () => {
    expect(differential(7, 3000)).toBe(3000);
  });
});
