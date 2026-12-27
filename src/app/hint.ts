/** A nudge for a player who has not made a hand in a while: the best one that is a single swap away. Pure. */
import { findHands, type GameState, type Position } from '../core';

/** Ticks without a hand before it shows. */
export const HINT_AFTER = 6 * 60;

/** The two neighbors to swap, or null when no swap makes a hand. */
export function bestSwap({ board, config: { columns, rows } }: GameState): [Position, Position] | null {
  const settled = board.map((tile) => (tile?.phase === 'settled' && tile.coat !== 'ice' ? tile : null));
  let best: [Position, Position] | null = null;
  let most = 0;
  for (let i = 0; i < settled.length; i++) {
    const a = settled[i];
    const b = settled[i + 1];
    // Two tiles side by side that can both move. A gap would drop one, so those are left out.
    if (i % columns === columns - 1 || !a || !b || a.coat === 'kelp' || b.coat === 'kelp') continue;
    settled[i] = b;
    settled[i + 1] = a;
    const points = findHands(settled, columns, rows).reduce((sum, hand) => sum + hand.points, 0);
    settled[i] = a;
    settled[i + 1] = b;
    if (points > most) {
      most = points;
      const at = { col: i % columns, row: Math.floor(i / columns) };
      best = [at, { col: at.col + 1, row: at.row }];
    }
  }
  return best;
}
