/** Facts about a puzzle and its solution, read from the real core's events. */
import type { HandType } from '../../src/core';
import { isEmpty, playMove, puzzleState } from '../../tests/levels/puzzleHarness';
import { movesOf, play, solve, type Board, type Move } from './sim';

export interface Played {
  hands: HandType[];
  maxChain: number;
  /** Cleared rows/columns by direction, e.g. 'kind3-h'. */
  shapes: string[];
}

export function replay(layout: readonly string[], solution: readonly Move[]): Played {
  const state = puzzleState(layout);
  const played: Played = { hands: [], maxChain: 1, shapes: [] };
  for (const move of solution) {
    for (const event of playMove(state, move)) {
      if (event.type !== 'matched') continue;
      played.maxChain = Math.max(played.maxChain, event.chain);
      for (const hand of event.hands) {
        played.hands.push(hand.type);
        played.shapes.push(`${hand.type}${hand.cells.length}-${hand.cells[0]!.row === hand.cells[1]!.row ? 'h' : 'v'}`);
      }
    }
  }
  if (!isEmpty(state)) throw new Error('solution does not empty the board');
  return played;
}

/** First moves that clear something yet start no solution of the minimal length. */
export function temptingWrongMoves(board: Board, depth: number): number {
  let wrong = 0;
  for (const move of movesOf(board)) {
    const after = play(board, move);
    if (!after.matched || after.board.every((c) => c === 0)) continue;
    if (depth === 1 || solve(after.board, depth - 1) === null) wrong++;
  }
  return wrong;
}
