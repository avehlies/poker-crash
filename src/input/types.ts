import type { SwellAction } from '../core';

export type Direction = 'up' | 'down' | 'left' | 'right';
export type Device = 'keyboard' | 'gamepad' | 'touch' | 'mouse';
/** Which set of controls applies: playing the board, or navigating a menu. */
export type Context = 'game' | 'menu';

/** What any input device can ask for. Raise is a held state, reported separately. */
export type Action =
  | { type: 'cursor'; dir: Direction }
  | { type: 'slide'; dir: -1 | 1 }
  | { type: 'nav'; dir: Direction }
  | { type: 'swell'; power: SwellAction }
  /** Undo, reset, hint, or the controller's View button (meaning set by the mode). */
  | { type: 'tool'; name: 'undo' | 'reset' | 'hint' | 'view' }
  | { type: 'pause' }
  | { type: 'confirm' }
  | { type: 'back' };
