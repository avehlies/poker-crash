import type { BoardHand } from './hands';
import type { GameState, MatchedHand, Tile } from './types';

/**
 * Applies the chain rule to one evaluation tick's hands and adds their score.
 * The chain advances once if any hand holds a marked tile; only those hands are
 * multiplied.
 */
export function scoreHands(state: GameState, hands: readonly BoardHand[]): {
  matched: MatchedHand[];
  advanced: boolean;
} {
  const tileAt = (col: number, row: number) => state.board[row * state.config.columns + col] as Tile;
  const marked = hands.map((hand) => hand.cells.some(({ col, row }) => tileAt(col, row).chain));
  const advanced = marked.includes(true);
  if (advanced) state.chain++;
  const matched = hands.map((hand, i): MatchedHand => {
    const multiplier = marked[i] ? state.chain : 1;
    const points = hand.points * multiplier;
    state.score += points;
    return {
      type: hand.type,
      cells: hand.cells,
      ids: hand.cells.map(({ col, row }) => tileAt(col, row).id),
      points,
      multiplier,
    };
  });
  return { matched, advanced };
}

export function levelFor(cleared: number, levelCards: number): number {
  return 1 + (cleared - (cleared % levelCards)) / levelCards;
}
