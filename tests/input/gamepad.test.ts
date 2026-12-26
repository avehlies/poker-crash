import { describe, expect, it } from 'vitest';
import { createGamepadInput, TIMING, type PadSnapshot } from '../../src/input/gamepad';
import { hatDirection, stickDirection } from '../../src/input/stick';
import type { Context } from '../../src/input/types';

function pad(options: { index?: number; mapping?: string; axes?: number[]; down?: number[] } = {}): PadSnapshot {
  const down = new Set(options.down ?? []);
  return {
    index: options.index ?? 0,
    mapping: options.mapping ?? 'standard',
    axes: options.axes ?? [0, 0, 0, 0],
    buttons: Array.from({ length: 17 }, (_, i) => ({ pressed: down.has(i), value: down.has(i) ? 1 : 0 })),
  };
}

function rig(context: Context = 'game', screen = 'playing') {
  const input = createGamepadInput();
  return (pads: PadSnapshot[], now: number, c = context, s = screen) => input.poll(pads, now, c, s);
}

describe('stick', () => {
  it('has a radial deadzone with hysteresis', () => {
    expect(stickDirection(0.45, 0, null)).toBeNull();
    expect(stickDirection(0.55, 0, null)).toBe('right');
    expect(stickDirection(0.4, 0, 'right')).toBe('right');
    expect(stickDirection(0.3, 0, 'right')).toBeNull();
    expect(stickDirection(-0.4, -0.4, null)).not.toBeNull(); // radial, not per axis
  });

  it('keeps its axis near a diagonal', () => {
    expect(stickDirection(0.6, -0.65, 'right')).toBe('right');
    expect(stickDirection(0.6, -0.65, 'up')).toBe('up');
    expect(stickDirection(0.3, -0.9, 'right')).toBe('up');
  });

  it('decodes a one-axis hat', () => {
    expect([-1, -3 / 7, 1 / 7, 5 / 7].map(hatDirection)).toEqual(['up', 'right', 'down', 'left']);
    expect(hatDirection(1.2857)).toBeNull();
    expect(hatDirection(0)).toBeNull();
    expect(hatDirection(undefined)).toBeNull();
  });
});

describe('gamepad', () => {
  it('turns one flick into one slide and repeats while held', () => {
    const poll = rig();
    const right = pad({ axes: [0, 0, 0.9, 0] });
    const slides = (t: number, p = right) => poll([p], t).actions.length;
    expect(slides(0)).toBe(1);
    expect(slides(50)).toBe(0);
    expect(slides(TIMING.slideDelay - 1)).toBe(0);
    expect(slides(TIMING.slideDelay)).toBe(1);
    expect(slides(TIMING.slideDelay + TIMING.slideInterval)).toBe(1);
    // Wobbling inside the hysteresis band is still the same push.
    expect(slides(1000, pad({ axes: [0, 0, 0.4, 0] }))).toBeLessThanOrEqual(1);
    slides(1001, pad());
    expect(slides(1002)).toBe(1);
  });

  it('moves the cursor from the d-pad or left stick', () => {
    const poll = rig();
    expect(poll([pad({ down: [12] })], 0).actions).toEqual([{ type: 'cursor', dir: 'up' }]);
    poll([pad()], 1);
    expect(poll([pad({ axes: [-1, 0, 0, 0] })], 2).actions).toEqual([{ type: 'cursor', dir: 'left' }]);
  });

  it('slides with X and B and raises with RT or RB', () => {
    const poll = rig();
    expect(poll([pad({ down: [2] })], 0).actions).toEqual([{ type: 'slide', dir: -1 }]);
    poll([pad()], 1);
    expect(poll([pad({ down: [1] })], 2).actions).toEqual([{ type: 'slide', dir: 1 }]);
    expect(poll([pad({ down: [7] })], 3).raise).toBe(true);
    expect(poll([pad({ down: [5] })], 4).raise).toBe(true);
    expect(poll([pad()], 5).raise).toBe(false);
  });

  it('does not let a held button act again on the next screen', () => {
    const poll = rig();
    expect(poll([pad({ down: [0] })], 0, 'menu', 'title').actions).toEqual([{ type: 'confirm' }]);
    expect(poll([pad({ down: [0] })], 16, 'menu', 'over').actions).toEqual([]);
    // B pressed as "back" in a menu must not start sliding in the game.
    poll([pad()], 20, 'menu', 'paused');
    expect(poll([pad({ down: [1] })], 30, 'menu', 'paused').actions).toEqual([{ type: 'back' }]);
    for (const t of [40, 500, 900]) {
      expect(poll([pad({ down: [1] })], t, 'game', 'playing').actions).toEqual([]);
    }
    poll([pad()], 910, 'game', 'playing');
    expect(poll([pad({ down: [1] })], 920, 'game', 'playing').actions).toHaveLength(1);
  });

  it('pauses on Start once per press', () => {
    const poll = rig();
    expect(poll([pad({ down: [9] })], 0).actions).toEqual([{ type: 'pause' }]);
    expect(poll([pad({ down: [9] })], 16, 'menu', 'paused').actions).toEqual([]);
  });

  it('follows the last used pad and reports losing it', () => {
    const poll = rig();
    const idle = pad({ index: 0 });
    poll([idle, pad({ index: 1 })], 0);
    expect(poll([idle, pad({ index: 1, down: [14] })], 1).actions).toEqual([{ type: 'cursor', dir: 'left' }]);
    // The idle pad going away is not a loss.
    expect(poll([pad({ index: 1 })], 2).lost).toBe(false);
    expect(poll([], 3).lost).toBe(true);
    expect(poll([], 4).lost).toBe(false);
  });

  it('copes with a non-standard pad', () => {
    const poll = rig();
    // An axis resting at -1 (a trigger) is ignored until it has been centred.
    const odd = (axes: number[]) => [pad({ mapping: '', axes })];
    const rest = [0, 0, -1, 0, 0, 0, 0, 0, 0, 1.2857];
    expect(poll(odd(rest), 0).actions).toEqual([]);
    const hatRight = [...rest];
    hatRight[9] = -3 / 7;
    expect(poll(odd(hatRight), 1).actions).toEqual([{ type: 'cursor', dir: 'right' }]);
  });
});
