import { describe, expect, it } from 'vitest';
import type { GameEvent } from '../../src/core';
import { createTally, spokenBanner, timeBanner } from '../../src/render/callout';

const matched = (chain: number, points: number, multiplier = chain): GameEvent => ({
  type: 'matched',
  chain,
  // The points say which grand hand is meant, if any.
  hands: [{ type: points >= 10000 ? 'royalFlush' : points >= 1500 ? 'straight' : 'kind', cells: [], ids: [], points, multiplier }],
});

describe('callout tally', () => {
  it('says nothing for a small hand on its own', () => {
    expect(createTally().read([matched(1, 100)], 1)).toBeNull();
  });

  it('adds up a chain and starts again after it', () => {
    const tally = createTally();
    tally.read([matched(1, 100)], 1);
    expect(tally.read([matched(2, 200)], 2)).toEqual({ title: 'Chain ×2', detail: '+300', heat: 0 });
    expect(tally.read([matched(3, 300)], 3)).toEqual({ title: 'Chain ×3', detail: '+600', heat: 1 });
    expect(tally.read([{ type: 'chainEnded', chain: 3 }], 1)).toBeNull();
    tally.read([matched(1, 100)], 1);
    expect(tally.read([matched(2, 200)], 2)?.detail).toBe('+300');
  });

  it('names four of a kind and a full house, but not a short flush', () => {
    const hand = (type: 'kind' | 'fullHouse' | 'flush', cards: number): GameEvent => ({
      type: 'matched',
      chain: 1,
      hands: [{ type, cells: Array.from({ length: cards }, (_, col) => ({ col, row: 0 })), ids: [], points: 400, multiplier: 1 }],
    });
    expect(createTally().read([hand('kind', 4)], 1)?.title).toBe('Four of a kind!');
    expect(createTally().read([hand('fullHouse', 5)], 1)?.title).toBe('Full house!');
    expect(createTally().read([hand('flush', 4)], 1)).toBeNull();
  });

  it('names the grand hands', () => {
    expect(createTally().read([matched(1, 1500)], 1)?.title).toBe('Straight!');
    expect(createTally().read([matched(1, 10000)], 1)?.title).toBe('Royal flush!');
  });

  it('tells of the tide and the last seconds', () => {
    expect(createTally().read([{ type: 'surgeWarning', ticks: 120, rows: 2 }], 1)?.title).toBe('Surge coming!');
    expect(createTally().read([{ type: 'levelUp', level: 3 }], 1)?.title).toBe('Level 3');
    expect(timeBanner(600)?.title).toBe('10 seconds');
    expect(timeBanner(599)).toBeNull();
    expect(spokenBanner(timeBanner(600)!)).toBe('10 seconds');
    expect(spokenBanner({ title: 'Chain ×2', detail: '+300', heat: 0 })).toBe('Chain ×2 +300');
  });

  it('has the last word when a game ends', () => {
    const tally = createTally();
    expect(tally.read([matched(2, 200), { type: 'gameOver', score: 0 }], 2)?.title).toBe('Swamped!');
    expect(tally.read([{ type: 'finished', reason: 'time', score: 0 }], 1)?.title).toBe('Time!');
    expect(tally.read([{ type: 'finished', reason: 'stuck', score: 0 }], 1)).toBeNull();
  });
});
