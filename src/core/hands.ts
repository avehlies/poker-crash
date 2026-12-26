import { SCORES } from './config';
import type { Card, HandType, Position } from './types';

/** A hand within one line: cells start .. start + length - 1. */
export interface LineHand {
  type: HandType;
  start: number;
  length: number;
  points: number;
}

export interface BoardHand {
  type: HandType;
  cells: Position[];
  points: number;
}

type Line = readonly (Card | null)[];

function runs(line: Line, key: 'rank' | 'suit', min: number): { start: number; length: number }[] {
  const found: { start: number; length: number }[] = [];
  let start = 0;
  for (let i = 1; i <= line.length; i++) {
    const first = line[start];
    const card = line[i];
    if (first && card && card[key] === first[key]) continue;
    if (first && i - start >= min) found.push({ start, length: i - start });
    start = i;
  }
  return found;
}

/** Full house or straight in the five cells beginning at start. */
function fiveCardHand(line: Line, start: number): LineHand | null {
  const cards: Card[] = [];
  for (let i = start; i < start + 5; i++) {
    const card = line[i];
    if (!card) return null;
    cards.push(card);
  }
  const [a, b, c, d, e] = cards as [Card, Card, Card, Card, Card];
  if (a.rank === b.rank && d.rank === e.rank && a.rank !== e.rank && (c.rank === a.rank || c.rank === e.rank)) {
    return { type: 'fullHouse', start, length: 5, points: SCORES.fullHouse };
  }
  const ascending = cards.every((card, i) => card.rank === i);
  const descending = cards.every((card, i) => card.rank === 4 - i);
  if (!ascending && !descending) return null;
  return cards.every((card) => card.suit === a.suit)
    ? { type: 'royalFlush', start, length: 5, points: SCORES.royalFlush }
    : { type: 'straight', start, length: 5, points: SCORES.straight };
}

/** All scoring hands in one line (a row or a column). Null cells break the line. */
export function findHandsInLine(line: Line): LineHand[] {
  const hands: LineHand[] = [];
  for (const { start, length } of runs(line, 'rank', 3)) {
    const points = length === 3 ? SCORES.kind3 : length === 4 ? SCORES.kind4 : SCORES.kind5;
    hands.push({ type: 'kind', start, length, points });
  }
  for (const { start, length } of runs(line, 'suit', 4)) {
    const points = SCORES.flush4 + SCORES.flushExtra * (length - 4);
    hands.push({ type: 'flush', start, length, points });
  }
  for (let start = 0; start + 5 <= line.length; start++) {
    const hand = fiveCardHand(line, start);
    if (hand) hands.push(hand);
  }
  // A hand inside a more valuable hand on the same line does not score.
  return hands.filter(
    (hand) =>
      !hands.some(
        (other) =>
          other.points > hand.points &&
          other.start <= hand.start &&
          other.start + other.length >= hand.start + hand.length,
      ),
  );
}

/** All hands in every row and column of a board indexed row * columns + col. */
export function findHands(cells: Line, columns: number, rows: number): BoardHand[] {
  const found: BoardHand[] = [];
  const scan = (length: number, position: (i: number) => Position) => {
    const line: (Card | null)[] = [];
    for (let i = 0; i < length; i++) {
      const { col, row } = position(i);
      line.push(cells[row * columns + col] ?? null);
    }
    for (const hand of findHandsInLine(line)) {
      found.push({
        type: hand.type,
        points: hand.points,
        cells: Array.from({ length: hand.length }, (_, i) => position(hand.start + i)),
      });
    }
  };
  for (let row = 0; row < rows; row++) scan(columns, (col) => ({ col, row }));
  for (let col = 0; col < columns; col++) scan(rows, (row) => ({ col, row }));
  return found;
}
