/** Judges tutorial steps: passed, still possible, or time to try again. */
import { createConfig, createGame, parseLayout, step as tick, type GameEvent, type GameState } from '../core';
import type { InputDevice, TutorialStep } from '../levels/tutorial';

export type Verdict = 'playing' | 'passed' | 'retry';

export const stepConfig = () => createConfig({ tide: false });

export const atRest = (state: GameState) => state.board.every((tile) => !tile || tile.phase === 'settled');

/** Replaces {swell} with the name of the Break control on this device. */
export function instructionFor(step: TutorialStep, device: InputDevice): string {
  const label = { touch: 'Break', mouse: 'Break', keyboard: 'Q', gamepad: 'Y' }[device];
  return step.instruction[device].replaceAll('{swell}', label);
}

export function newStepGame(step: TutorialStep): GameState {
  const state = createGame(1, stepConfig(), parseLayout(step.layout));
  // Exactly one Break, so the other powers stay out of reach.
  if (step.requires === 'swell') state.swell = state.config.breakCost;
  return state;
}

/** Does this tick's news pass the step? `target` is the id of the tile to break. */
export function passes(step: TutorialStep, events: readonly GameEvent[], target: number | null = null): boolean {
  const { success } = step;
  return events.some((event) => {
    if (success.event === 'moved') return event.type === 'moved';
    if (success.event === 'swell') return event.type === 'broken' && event.id === target;
    if (event.type !== 'matched') return false;
    if (success.event === 'chain') return event.chain >= success.min;
    return event.hands.some((hand) => {
      if (hand.type !== success.hand) return false;
      if (!success.direction) return true;
      const across = hand.cells.every((cell) => cell.row === hand.cells[0]!.row);
      return across === (success.direction === 'row');
    });
  });
}

/** The id of the tile the Swell step asks for. */
export function swellTargetId(step: TutorialStep, state: GameState): number | null {
  const at = step.swellTarget;
  return at ? (state.board[at.row * state.config.columns + at.col]?.id ?? null) : null;
}

/** Boards explored before giving the player the benefit of the doubt. */
const SEARCH_LIMIT = 800;

const shape = (state: GameState) => state.board.map((t) => (t ? `${t.rank}${t.suit}` : '.')).join('');

/** Can any sequence of moves from this resting board still pass the step? */
export function canStillPass(step: TutorialStep, from: GameState): boolean {
  if (step.success.event === 'moved') return from.board.some(Boolean);
  if (step.success.event === 'swell') return from.broken === 0;
  const seen = new Set([shape(from)]);
  const queue = [from];
  const { columns } = from.config;
  for (let next = 0; next < queue.length; next++) {
    const state = queue[next]!;
    for (let i = 0; i < state.board.length; i++) {
      if (!state.board[i]) continue;
      for (const dir of [-1, 1] as const) {
        const col = (i % columns) + dir;
        if (col < 0 || col >= columns) continue;
        const after = structuredClone(state);
        const events = tick(after, [{ type: 'move', col: col - dir, row: Math.floor(i / columns), dir }]);
        for (let n = 0; n < 600 && !atRest(after); n++) events.push(...tick(after));
        if (passes(step, events)) return true;
        const key = shape(after);
        if (seen.has(key)) continue;
        if (seen.size >= SEARCH_LIMIT) return true;
        seen.add(key);
        queue.push(after);
      }
    }
  }
  return false;
}
