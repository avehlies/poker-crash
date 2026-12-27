import { expect, it } from 'vitest';
import { records } from '../src/app/records';
import { defaultProgress } from '../src/app/save';

it('shows dashes and zeros to a new player', () => {
  const values = records(defaultProgress(), 30).flatMap(([, stats]) => stats.map(([, value]) => value));
  expect(values).toEqual(['–', '–', '–', '–', '–', 0, '0 / 30', 0, 0, '2 / 10']);
});

it('takes the best from single runs and Daily Tides alike', () => {
  const p = { ...defaultProgress(), bestSprint: 4200, bestChain: 2, bestHand: 'flush' as const };
  p.daily = { 3: { score: 900, best: 1500, chain: 4, hand: 'straight', late: false } };
  const groups = Object.fromEntries(records(p, 30).map(([name, stats]) => [name, Object.fromEntries(stats)]));
  expect(groups['Best scores']).toMatchObject({ Sprint: '4,200', 'Daily Tide': '1,500' });
  expect(groups['Best plays']).toEqual({ 'Longest chain': '×4', 'Best hand': 'Straight', 'Longest streak': 1 });
  expect(groups.Totals).toMatchObject({ 'Daily Tides': 1 });
});
