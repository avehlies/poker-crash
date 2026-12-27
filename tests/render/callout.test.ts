import { describe, expect, it } from 'vitest';
import type { GameEvent } from '../../src/core';
import { createTally } from '../../src/render/callout';

const matched = (chain: number, points: number, multiplier = chain): GameEvent => ({
  type: 'matched',
  chain,
  hands: [{ type: 'kind', cells: [], ids: [], points, multiplier }],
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

  it('names the grand hands', () => {
    expect(createTally().read([matched(1, 1500)], 1)?.title).toBe('Straight!');
    expect(createTally().read([matched(1, 10000)], 1)?.title).toBe('Royal flush!');
  });
});
