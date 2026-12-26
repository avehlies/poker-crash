import { describe, expect, it } from 'vitest';
import type { DailyResult } from '../src/app/daily';
import { dailyView, resultLine, titleLine } from '../src/app/dailyView';

const result = (over: Partial<DailyResult> = {}): DailyResult => ({
  score: 18450,
  best: 18450,
  chain: 4,
  hand: 'fullHouse',
  late: false,
  ...over,
});

describe('Daily Tide words', () => {
  it('sum up today on the title', () => {
    expect(titleLine(undefined, false, 3)).toBe('Today’s three-minute run');
    expect(titleLine(undefined, true, 0)).toBe('Your run is waiting');
    expect(titleLine(result(), false, 1)).toBe('18,450 today');
    expect(titleLine(result(), false, 4)).toBe('18,450 today · 4-day streak');
  });
  it('close a run', () => {
    expect(resultLine(true, false, 1, 0)).toBe('That’s today’s tide in the books.');
    expect(resultLine(true, false, 3, 0)).toBe('3 days running. The lamp’s lit.');
    expect(resultLine(true, true, 3, 0)).toBe('An old tide, sorted at last.');
    expect(resultLine(false, false, 3, 18450)).toBe('Just practice. Your 18,450 still stands.');
  });
  it('announce posting only before a run that would post', () => {
    const notice = (results: Record<string, DailyResult>, selected: number, late?: boolean) =>
      dailyView(results, {
        today: 9,
        selected,
        month: { year: 2027, month: 0 },
        run: late === undefined ? null : ({ late, state: { tick: 0, score: 0, config: { timeLimit: 1 } } } as never),
        notice: 'Posts.',
      }).notice;
    expect([notice({}, 9), notice({}, 10), notice({}, 8), notice({ 9: result() }, 9)]).toEqual(['Posts.', 'Posts.', '', '']);
    // A run begun on its own day still posts the next; one begun late never does.
    expect([notice({}, 8, false), notice({}, 9, true)]).toEqual(['Posts.', '']);
  });
  it('describe the selected day and mark the month', () => {
    const view = dailyView(
      { 2: result({ best: 20000, late: true }), 3: result() },
      { today: 9, selected: 2, month: { year: 2027, month: 0 }, run: null },
    );
    expect(view.line).toBe('18,450 points · best hand: full house · best chain ×4 · personal best 20,000 · played later');
    expect(view.play).toBe('Play again for practice');
    expect(view.month).toMatchObject({ name: 'January 2027', prev: true, next: false, blanks: 4 });
    expect(view.month.days.slice(0, 4).map((d) => d.state)).toEqual(['missed', 'missed', 'missed', 'off']);
    expect(view.month.days[3]!.label).toBe('January 4');
    const december = dailyView({ 3: result() }, { today: 9, selected: 9, month: { year: 2026, month: 11 }, run: null });
    expect(december.month.days[27]!.label).toBe('December 28, Daily Tide 3, played, 18,450 points');
    expect([december.play, december.month.days[24]!.state]).toEqual(['Play', 'off']);
  });
});
