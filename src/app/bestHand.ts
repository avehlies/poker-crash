/** The best hand of a game, for results and sharing. */
import type { MatchedHand } from '../core';

/** In rising order. */
export const BEST_HANDS = ['three', 'flush', 'four', 'fullHouse', 'five', 'straight', 'royalFlush'] as const;
export type BestHand = (typeof BEST_HANDS)[number];

export const BEST_HAND_NAMES: Record<BestHand, string> = {
  three: 'three of a kind',
  flush: 'flush',
  four: 'four of a kind',
  fullHouse: 'full house',
  five: 'five of a kind',
  straight: 'straight',
  royalFlush: 'royal flush',
};

export function bestHandOf(current: BestHand | null, { type, cells }: MatchedHand): BestHand {
  const hand = type !== 'kind' ? type : cells.length === 3 ? 'three' : cells.length === 4 ? 'four' : 'five';
  return current && BEST_HANDS.indexOf(current) > BEST_HANDS.indexOf(hand) ? current : hand;
}
