/** Versus: how many frozen tiles a match sends to the other board. */
import type { MatchedHand } from './types';

/** The most one match can send. */
export const MAX_ATTACK = 18;
/** Ticks between an attack arriving and its tiles dropping: time to see it and answer it. */
export const ATTACK_DELAY = 150;
/** The most frozen tiles that can be waiting over one board. */
export const MAX_INCOMING = 30;

/** A lone three of a kind sends nothing. */
function handAttack({ type, cells }: MatchedHand): number {
  const count = cells.length;
  if (type === 'kind') return count >= 5 ? 4 : count === 4 ? 2 : 0;
  if (type === 'flush') return count >= 5 ? 3 : 1;
  return type === 'fullHouse' ? 3 : type === 'straight' ? 5 : 12;
}

/**
 * Bigger hands send more, each extra hand in the same match (a combo) sends two,
 * and each link of a chain adds two more than the last.
 */
export function attackFor(hands: readonly MatchedHand[], chain: number): number {
  const made = hands.reduce((sum, hand) => sum + handAttack(hand), 0);
  return Math.min(MAX_ATTACK, made + 2 * (hands.length - 1) + 2 * (chain - 1));
}
