import { describe, expect, it } from 'vitest';
import { earnedLooks, GLASS_LOOKS, OUTFIT_LOOKS, worn } from '../src/app/looks';
import { defaultProgress, migrate } from '../src/app/save';

const day = (late = false) => ({ score: 100, best: 100, chain: 1, hand: null, late });

describe('looks', () => {
  it('starts with one of each', () => {
    expect(earnedLooks(defaultProgress())).toEqual(['Shore glass', 'Oilskin']);
  });

  it('earns each look by its own feat', () => {
    const progress = {
      ...defaultProgress(),
      daily: { 1: day(), 2: day(), 3: day() },
      solved: Array.from({ length: 10 }, (_, i) => `puzzle-${i}`),
      bestSprint: 3000,
      bestEndless: 10000,
      tutorialDone: true,
      bestChain: 3,
      bestHand: 'fullHouse' as const,
    };
    expect(earnedLooks(progress)).toHaveLength(GLASS_LOOKS.length + OUTFIT_LOOKS.length);
  });

  it('does not count late tides towards a streak', () => {
    const progress = { ...defaultProgress(), daily: { 1: day(true), 2: day(true), 3: day(true) } };
    expect(earnedLooks(progress)).not.toContain('Captain');
  });

  it('wears the first look until the chosen one is earned', () => {
    const progress = defaultProgress();
    expect(worn(GLASS_LOOKS, 'sunset', progress)).toBe('shore');
    progress.daily[1] = day();
    expect(worn(GLASS_LOOKS, 'sunset', progress)).toBe('sunset');
  });

  it('keeps the choice and the feats in the save', () => {
    const save = migrate(
      JSON.stringify({ settings: { glass: 'sunset', outfit: 'nothing' }, progress: { bestChain: 4, bestHand: 'straight' } }),
    );
    expect(save.settings).toMatchObject({ glass: 'sunset', outfit: 'oilskin' });
    expect(save.progress).toMatchObject({ bestChain: 4, bestHand: 'straight' });
  });
});
