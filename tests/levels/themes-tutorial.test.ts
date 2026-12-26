import { describe, expect, it } from 'vitest';
import { step } from '../../src/core';
import { themeForLevel, THEMES } from '../../src/levels/themes';
import { TUTORIAL, type TutorialStep } from '../../src/levels/tutorial';
import { hasFloating, hasReadyHand, parseLayout } from '../../tools/puzzles/sim';
import { atRest, playMove, puzzleState } from './puzzleHarness';

describe('themes', () => {
  it('cover every level contiguously in order', () => {
    expect(THEMES.map((t) => [t.id, t.twist])).toEqual([
      ['lowTide', 'none'], ['kelpMarket', 'kelp'], ['stormDrain', 'surge'], ['iceShelf', 'ice'],
    ]);
    expect(THEMES[0]!.firstLevel).toBe(1);
    THEMES.slice(1).forEach((theme, i) => expect(theme.firstLevel).toBe(THEMES[i]!.lastLevel + 1));
    expect([1, 3, 4, 6, 7, 9, 10, 99].map((n) => themeForLevel(n).id)).toEqual([
      'lowTide', 'lowTide', 'kelpMarket', 'kelpMarket', 'stormDrain', 'stormDrain', 'iceShelf', 'iceShelf',
    ]);
  });
});

/** Stands in for the Swell until the core has it: remove the tile, let the board settle. */
function swell(step_: TutorialStep) {
  const state = puzzleState(step_.layout);
  const { col, row } = step_.swellTarget!;
  state.board[row * 6 + col] = null;
  const events = step(state);
  while (!atRest(state)) events.push(...step(state));
  return events;
}

describe('tutorial', () => {
  it.each(TUTORIAL)('$id is achievable', (lesson) => {
    const board = parseLayout(lesson.layout);
    expect(hasReadyHand(board)).toBe(false);
    expect(hasFloating(board)).toBe(false);
    const state = puzzleState(lesson.layout);
    const events = lesson.requires === 'swell' ? swell(lesson) : lesson.solution.flatMap((m) => playMove(state, m));
    const matched = events.flatMap((e) => (e.type === 'matched' ? e.hands : []));
    const goal = lesson.success;
    if (goal.event === 'moved') {
      expect(events.some((e) => e.type === 'moved')).toBe(true);
    } else if (goal.event === 'matched') {
      const hit = matched.find((h) => h.type === goal.hand);
      expect(hit).toBeDefined();
      if (goal.direction) {
        expect(hit!.cells[0]!.row === hit!.cells[1]!.row ? 'row' : 'column').toBe(goal.direction);
      }
    } else if (goal.event === 'chain') {
      expect(events.some((e) => e.type === 'matched' && e.chain >= goal.min)).toBe(true);
    } else {
      expect(matched.length).toBeGreaterThan(0);
    }
  });
});
