/** A board as 72 characters, one a cell, for showing on the other player's screen. */
import { RANK_COUNT, SUIT_COUNT, type GameState } from '../core';

const CARDS = RANK_COUNT * SUIT_COUNT;
/** Plain, then kelp, then ice: a run of 20 letters each. */
const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz01234567';

export interface SnapshotCell {
  rank: number;
  suit: number;
  coat: 'kelp' | 'ice' | null;
}

export function encodeBoard(state: GameState): string {
  return state.board
    .map((tile) => {
      if (!tile) return '.';
      const coat = tile.coat === 'kelp' ? 1 : tile.coat === 'ice' ? 2 : 0;
      return LETTERS[coat * CARDS + tile.rank * SUIT_COUNT + tile.suit]!;
    })
    .join('');
}

/** Anything unreadable is an empty cell. */
export function decodeBoard(cells: string): (SnapshotCell | null)[] {
  return [...cells].map((letter) => {
    const n = LETTERS.indexOf(letter);
    if (n < 0) return null;
    const card = n % CARDS;
    const coat = ([null, 'kelp', 'ice'] as const)[Math.floor(n / CARDS)] ?? null;
    return { rank: Math.floor(card / SUIT_COUNT), suit: card % SUIT_COUNT, coat };
  });
}
