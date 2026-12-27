/** Daily Puzzle: one small board a day, shared by how many moves it took. Pure. */
import { DAILY_PUZZLES } from '../levels/dailyPuzzles';
import type { Puzzle } from '../levels/puzzles';
import { SITE_URL } from './share';

/** Moves allowed beyond the fewest before the board must be set out again. */
export const SPARE_MOVES = 3;

export const DAILY_PREFIX = 'daily-puzzle-';

export interface PuzzleDay {
  /** Every move made on the day's board until it was solved, resets and undone moves included. */
  moves: number;
  solved: boolean;
  hint: boolean;
}

const RANK_WORDS = ['10', 'Jack', 'Queen', 'King', 'Ace'];
const SUIT_WORDS: Record<string, string> = { s: 'spades', h: 'hearts', d: 'diamonds', c: 'clubs' };

/** The board for a day, round again once the list runs out. */
export function dailyPuzzle(day: number): { puzzle: Puzzle; par: number } {
  const [text, par, col, row, dir] = DAILY_PUZZLES[(day - 1) % DAILY_PUZZLES.length]!;
  const layout = text.split('/');
  const card = layout[layout.length - 1 - row]!.split(' ')[col]!;
  const where = row === 0 ? 'in the bottom row' : `in row ${row + 1} from the bottom`;
  const hint = `Start by sliding the ${RANK_WORDS['TJQKA'.indexOf(card[0]!)]} of ${SUIT_WORDS[card[1]!]} ${where} to the ${
    dir === 1 ? 'right' : 'left'
  }.`;
  const puzzle: Puzzle = {
    id: `${DAILY_PREFIX}${day}`,
    name: `Daily Puzzle #${day}`,
    group: 'Shore',
    layout,
    moveLimit: par + SPARE_MOVES,
    solution: [{ col, row, dir }],
    hint,
  };
  return { puzzle, par };
}

const moveCount = (n: number) => `${n} ${n === 1 ? 'move' : 'moves'}`;

/** A square for each move, the ones over par in another color. */
export function puzzleShareText(day: number, { moves, hint }: PuzzleDay, par: number, streak = 0): string {
  const squares = '🟦'.repeat(Math.min(moves, par)) + '🟨'.repeat(Math.max(0, Math.min(moves, 12) - par));
  return [
    `Poker Crash 🧩 Daily Puzzle #${day}`,
    `${squares}${moves > 12 ? '…' : ''}`,
    `${moveCount(moves)} · par ${par}${hint ? ' · with a hint' : ''}${streak >= 2 ? ` · ${streak}-day streak` : ''}`,
    `Can you beat it? ${SITE_URL}`,
  ].join('\n');
}

/** Days in a row, up to and including `day`, whose puzzle was solved. */
export function puzzleStreak(days: Record<string, PuzzleDay>, day: number): number {
  let length = 0;
  while (days[day - length]?.solved) length++;
  return length;
}

/** The line under the day's button. */
export function puzzleDayLine(record: PuzzleDay | undefined, par: number): string {
  if (record?.solved) return `Solved in ${moveCount(record.moves)} · par ${par}`;
  return record?.moves ? `${moveCount(record.moves)} so far · par ${par}` : `New today · par ${par}`;
}
