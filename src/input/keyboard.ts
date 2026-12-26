import type { Action, Context, Direction } from './types';

const ARROWS: Record<string, Direction> = {
  ArrowUp: 'up',
  ArrowDown: 'down',
  ArrowLeft: 'left',
  ArrowRight: 'right',
};

export const isRaiseKey = (code: string) => code === 'ShiftLeft' || code === 'ShiftRight' || code === 'Space';

/**
 * The action for a key press, or null. In menus, Enter and Space are left to the
 * focused button.
 */
export function keyAction(code: string, repeated: boolean, context: Context): Action | null {
  const arrow = ARROWS[code];
  if (arrow) return { type: context === 'game' ? 'cursor' : 'nav', dir: arrow };
  if (context === 'game' && (code === 'KeyA' || code === 'KeyD')) {
    return { type: 'slide', dir: code === 'KeyA' ? -1 : 1 };
  }
  if (repeated) return null;
  if (code === 'KeyP') return { type: 'pause' };
  if (code === 'Escape') return { type: context === 'game' ? 'pause' : 'back' };
  return null;
}
