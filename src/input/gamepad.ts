import { createRepeater, repeat, type Repeater } from './repeat';
import { hatDirection, stickDirection } from './stick';
import type { Action, Context, Direction } from './types';

/** The parts of a Gamepad that are used, so tests can fake them. */
export interface PadSnapshot {
  index: number;
  mapping: string;
  axes: readonly number[];
  buttons: readonly { pressed: boolean; value: number }[];
}

export const BUTTON = { a: 0, b: 1, x: 2, y: 3, lb: 4, rb: 5, lt: 6, rt: 7, view: 8, start: 9, up: 12, down: 13, left: 14, right: 15 } as const;

export const TIMING = { cursorDelay: 220, cursorInterval: 90, slideDelay: 300, slideInterval: 140 } as const;

interface PadMemory {
  buttons: boolean[];
  left: Direction | null;
  right: Direction | null;
  /** A stick counts only after it has been seen at rest (non-standard axes may idle at -1). */
  leftArmed: boolean;
  rightArmed: boolean;
  move: Repeater<Direction>;
  slide: Repeater<-1 | 1>;
}

export interface PadFrame {
  actions: Action[];
  raise: boolean;
  /** Something was newly pressed or pushed. */
  activity: boolean;
  /** The pad in use was unplugged. */
  lost: boolean;
}

export function createGamepadInput() {
  const memory = new Map<number, PadMemory>();
  let active: number | null = null;
  let screen: string | null = null;

  const down = (pad: PadSnapshot, i: number) => {
    const button = pad.buttons[i];
    return !!button && (button.pressed || button.value > 0.3);
  };

  return {
    get activeIndex() {
      return active;
    },

    /** Call once per frame. `screenName` changes block whatever is already held. */
    poll(pads: readonly PadSnapshot[], now: number, context: Context, screenName: string): PadFrame {
      const frame: PadFrame = { actions: [], raise: false, activity: false, lost: false };
      const changed = screen !== null && screen !== screenName;
      screen = screenName;

      for (const index of [...memory.keys()]) {
        if (pads.some((pad) => pad.index === index)) continue;
        memory.delete(index);
        if (index === active) {
          active = null;
          frame.lost = true;
        }
      }

      const readings = pads.map((pad) => {
        let m = memory.get(pad.index);
        if (!m) {
          const standard = pad.mapping === 'standard';
          m = {
            buttons: [],
            left: null,
            right: null,
            leftArmed: standard,
            rightArmed: standard,
            move: createRepeater(),
            slide: createRepeater(),
          };
          memory.set(pad.index, m);
        }
        if (changed) {
          m.move.blocked = true;
          m.slide.blocked = true;
        }
        const [lx = 0, ly = 0, rx = 0, ry = 0] = pad.axes;
        if (!stickDirection(lx, ly, null)) m.leftArmed = true;
        if (!stickDirection(rx, ry, null)) m.rightArmed = true;
        const left = m.leftArmed ? stickDirection(lx, ly, m.left) : null;
        const right = m.rightArmed ? stickDirection(rx, ry, m.right) : null;
        const pressed = pad.buttons.map((_, i) => down(pad, i));
        const hat = pad.mapping === 'standard' ? null : hatDirection(pad.axes[9]);
        const edges = pressed.map((isDown, i) => isDown && !m.buttons[i]);
        const activity =
          edges.includes(true) || (left !== null && left !== m.left) || (right !== null && right !== m.right);
        m.left = left;
        m.right = right;
        m.buttons = pressed;
        if (activity) {
          frame.activity = true;
          active = pad.index;
        }
        return { pad, m, edges, hat };
      });

      active ??= pads[0]?.index ?? null;
      const reading = readings.find((r) => r.pad.index === active);
      if (!reading) return frame;
      const { pad, m, edges, hat } = reading;

      const dpad: Direction | null = down(pad, BUTTON.up)
        ? 'up'
        : down(pad, BUTTON.down)
          ? 'down'
          : down(pad, BUTTON.left)
            ? 'left'
            : down(pad, BUTTON.right)
              ? 'right'
              : hat;
      const direction = repeat(m.move, dpad ?? m.left, now, TIMING.cursorDelay, TIMING.cursorInterval);
      if (direction) frame.actions.push({ type: context === 'game' ? 'cursor' : 'nav', dir: direction });

      if (context === 'game') {
        const stick = m.right === 'left' ? -1 : m.right === 'right' ? 1 : null;
        const buttons = down(pad, BUTTON.x) ? -1 : down(pad, BUTTON.b) ? 1 : null;
        const slide = repeat(m.slide, stick ?? buttons, now, TIMING.slideDelay, TIMING.slideInterval);
        if (slide) frame.actions.push({ type: 'slide', dir: slide });
        frame.raise = down(pad, BUTTON.rt) || down(pad, BUTTON.rb);
        if (edges[BUTTON.y]) frame.actions.push({ type: 'swell', power: 'break' });
        if (edges[BUTTON.lb]) frame.actions.push({ type: 'swell', power: 'slow' });
        if (edges[BUTTON.lt]) frame.actions.push({ type: 'swell', power: 'crash' });
        if (edges[BUTTON.view]) frame.actions.push({ type: 'tool', name: 'view' });
      } else {
        if (edges[BUTTON.a]) frame.actions.push({ type: 'confirm' });
        if (edges[BUTTON.b]) frame.actions.push({ type: 'back' });
      }
      if (edges[BUTTON.start]) frame.actions.push({ type: 'pause' });
      return frame;
    },
  };
}
