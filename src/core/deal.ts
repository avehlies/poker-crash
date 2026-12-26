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

/** Rows of shared history kept: the longest line a new card can complete is 5. */
const DEALT_KEPT = 4;

/**
 * The cards a new row is checked against, laid out as the board with row 0
 * empty. With sharedRows that is the last dealt rows as if never touched, so
 * the deal cannot depend on play.
 */
function stackUnder(state: GameState): (Card | null)[] {
  if (!state.config.sharedRows) return shiftedSettled(state);
  const none = new Array<null>(state.config.columns).fill(null);
  return [none, ...[...state.dealt].reverse()].flat();
}

/** Would placing `row` at the bottom create a hand using any of its cards? */
export function rowCreatesHand(state: GameState, row: readonly (Card | null)[]): boolean {
  const { columns, rows } = state.config;
  const cells = stackUnder(state);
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
  const { kelpPerRow, icePerRow, sharedRows } = state.config;
  const twist = twistAt(state.config, state.level);
  const coat = twist === 'kelp' || twist === 'ice' ? twist : null;
  const count = coat === 'kelp' ? kelpPerRow : coat === 'ice' ? icePerRow : 0;
  const free = row.map((_, col) => col);
  // Shared rows always draw two columns, so the stream is the same at any level.
  for (let n = 0; n < (sharedRows ? 2 : count); n++) {
    const [col] = free.splice(randomInt(state, free.length), 1) as [number];
    if (n < count) (row[col] as Card).coat = coat;
  }
}

/** The next arriving row. `coated` is false for the rows a game starts with. */
export function dealNewRow(state: GameState, coated = true): Card[] {
  const ids = Array.from({ length: state.config.columns }, () => state.nextId++);
  const row = dealRow(state, ids);
  if (state.config.sharedRows) {
    state.dealt.push(row.map((card) => ({ ...card })));
    if (state.dealt.length > DEALT_KEPT) state.dealt.shift();
  }
  if (coated) coatRow(state, row);
  return row;
}
