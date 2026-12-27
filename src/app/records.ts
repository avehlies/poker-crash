/** The Records screen's numbers, from what has been saved. Pure. */
import { BEST_HANDS } from './bestHand';
import { streaks } from './daily';
import { handLabel } from './dailyView';
import { earnedLooks, GLASS_LOOKS, OUTFIT_LOOKS } from './looks';
import type { Progress } from './save';
import { formatScore } from './share';

export function records(p: Progress, puzzles: number): [string, [string, string | number][]][] {
  const tides = Object.values(p.daily);
  const { longest, played } = streaks(p.daily, Math.max(0, ...Object.keys(p.daily).map(Number)));
  const chain = Math.max(p.bestChain, 1, ...tides.map((r) => r.chain));
  const hands = [p.bestHand, ...tides.map((r) => r.hand)].filter((h) => h !== null);
  const hand = hands.sort((a, b) => BEST_HANDS.indexOf(b) - BEST_HANDS.indexOf(a))[0] ?? null;
  const score = (n: number) => (n > 0 ? formatScore(n) : '–');
  return [
    [
      'Best scores',
      [
        ['Endless', score(p.bestEndless)],
        ['Sprint', score(p.bestSprint)],
        ['Daily Tide', score(Math.max(0, ...tides.map((r) => r.best)))],
      ],
    ],
    [
      'Best plays',
      [
        ['Longest chain', chain > 1 ? `×${chain}` : '–'],
        ['Best hand', handLabel(hand)],
        ['Longest streak', longest],
      ],
    ],
    [
      'Totals',
      [
        ['Puzzles', `${p.solved.length} / ${puzzles}`],
        ['Daily Puzzles', Object.values(p.puzzleDays).filter((d) => d.solved).length],
        ['Daily Tides', played],
        ['Looks', `${earnedLooks(p).length} / ${GLASS_LOOKS.length + OUTFIT_LOOKS.length}`],
      ],
    ],
  ];
}
