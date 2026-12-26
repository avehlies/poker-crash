import { RANK_COUNT, SUIT_COUNT, twistAt } from './config';
import { findHandsInLine } from './hands';
import { randomInt } from './rng';
import type { Card, GameState } from './types';

/** Settled cards of the current board shifted up one row, leaving row 0 empty. */
function shiftedSettled(state: GameState): (Card | null)[] {
  const { columns, rows } = state.config;
  const cells: (Card | null)[] = new Array<Card | null>(columns * rows).fill(null);
  for (let i = 0; i < columns * (rows - 1); i++) {
    const tile = state.board[i];
    if (tile?.phase === 'settled' && tile.coat !== 'ice') cells[i + columns] = tile;
  }
  return cells;
}

/** Would placing `row` at the bottom create a hand using any of its cards? */
export function rowCreatesHand(state: GameState, row: readonly (Card | null)[]): boolean {
  const { columns, rows } = state.config;
  const cells = shiftedSettled(state);
  if (findHandsInLine(row).length > 0) return true;
  return row.some((card, col) => {
    if (!card) return false;
    const column: (Card | null)[] = [card];
    for (let r = 1; r < rows; r++) column.push(cells[r * columns + col] ?? null);
    return findHandsInLine(column).some((hand) => hand.start === 0);
  });
}

function randomCard(state: GameState, id: number): Card {
  return { id, rank: randomInt(state, RANK_COUNT), suit: randomInt(state, SUIT_COUNT), coat: null };
}

/**
 * Deterministic fallback: fill left to right with the first card that completes
 * nothing. A new cell ends at most one vertical and one horizontal line of each
 * pattern, so at most a few of the 20 cards are ever excluded.
 */
function fallbackRow(state: GameState, ids: readonly number[]): Card[] {
  const row: (Card | null)[] = ids.map(() => null);
  ids.forEach((id, col) => {
    for (let n = 0; n < RANK_COUNT * SUIT_COUNT; n++) {
      // Vary the starting card by column so the fallback row is not monotonous.
      const k = (n + col * 7) % (RANK_COUNT * SUIT_COUNT);
      row[col] = { id, rank: k % RANK_COUNT, suit: k % SUIT_COUNT, coat: null };
      if (!rowCreatesHand(state, row)) return;
    }
    throw new Error('no safe card for incoming row');
  });
  return row as Card[];
}

/** A row that creates no ready hand, keeping the given tile ids. */
export function dealRow(state: GameState, ids: readonly number[]): Card[] {
  for (let attempt = 0; attempt < state.config.rerollLimit; attempt++) {
    const row = ids.map((id) => randomCard(state, id));
    if (!rowCreatesHand(state, row)) return row;
  }
  return fallbackRow(state, ids);
}

/** Coats some cards of an arriving row, as the level twist asks. */
function coatRow(state: GameState, row: Card[]): void {
  const { kelpPerRow, icePerRow } = state.config;
  const twist = twistAt(state.config, state.level);
  if (twist !== 'kelp' && twist !== 'ice') return;
  const free = row.map((_, col) => col);
  for (let n = twist === 'kelp' ? kelpPerRow : icePerRow; n > 0; n--) {
    const [col] = free.splice(randomInt(state, free.length), 1) as [number];
    (row[col] as Card).coat = twist;
  }
}

/** The next arriving row. `coated` is false for the rows a game starts with. */
export function dealNewRow(state: GameState, coated = true): Card[] {
  const ids = Array.from({ length: state.config.columns }, () => state.nextId++);
  const row = dealRow(state, ids);
  if (coated) coatRow(state, row);
  return row;
}
