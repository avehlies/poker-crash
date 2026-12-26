/** Runs puzzle layouts through the real rules in puzzle mode, one resting move at a time. */
import { createConfig, createGame, parseLayout, step } from '../../src/core';
import type { GameEvent, GameState } from '../../src/core';

export interface Move { col: number; row: number; dir: -1 | 1 }

/** Layout rows are top to bottom; '..' is empty. */
export function puzzleState(layout: readonly string[]): GameState {
  return createGame(1, createConfig({ mode: 'puzzle', tide: false }), parseLayout(layout));
}

export const atRest = (state: GameState) => state.board.every((t) => !t || t.phase === 'settled');

export const isEmpty = (state: GameState) => state.board.every((t) => !t);

/** Makes one move and runs until the board is at rest. */
export function playMove(state: GameState, move: Move): GameEvent[] {
  const events = step(state, [{ type: 'move', ...move }]);
  for (let i = 0; !atRest(state); i++) {
    if (i > 2000) throw new Error('board never came to rest');
    events.push(...step(state));
  }
  return events;
}
