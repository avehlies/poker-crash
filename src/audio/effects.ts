/** Sound effects, all synthesised. Pitched ones are drawn from the current theme's key. */
import type { HandType } from '../core';
import type { Synth } from './synth';
import { frequency, stepNote, type Key } from './theory';

export type EffectName =
  | HandType
  | 'cursor'
  | 'slide'
  | 'land'
  | 'blocked'
  | 'chain'
  | 'clear'
  | 'break'
  | 'slowStart'
  | 'slowEnd'
  | 'crash'
  | 'rowRise'
  | 'danger'
  | 'levelUp'
  | 'gameOver'
  | 'sprintFinish'
  | 'puzzleSolved'
  | 'menuMove'
  | 'menuConfirm'
  | 'menuBack'
  | 'thaw'
  | 'untangle'
  | 'swellReady'
  | 'surgeWarning';

export interface PlayOptions {
  /** Chain number, for 'chain' and the hand effects. */
  chain?: number;
}

export interface EffectContext {
  synth: Synth;
  out: AudioNode;
  at: number;
  key: Key;
  chain: number;
  /** Small repeatable pitch offset so repeats do not sound identical. */
  detune: number;
  /** Small repeatable level change. */
  level: number;
}

export interface Effect {
  /** Most copies sounding at once. */
  voices: number;
  /** Shortest time between two starts, in seconds. */
  gap: number;
  /** How long one copy counts against `voices`. */
  seconds: number;
  /** Lower the music under this one, for this many seconds. */
  duck?: number;
  render(c: EffectContext): void;
}

const note = (c: EffectContext, steps: number) => frequency(stepNote(c.key, steps));

/** A run of bell-like notes at the given scale steps. */
function run(c: EffectContext, steps: readonly number[], spacing: number, release: number, peak: number, delay = 0) {
  steps.forEach((s, i) => {
    const at = c.at + delay + i * spacing;
    c.synth.tone(c.out, at, { freq: note(c, s), detune: c.detune, attack: 0.005, release, peak: peak * c.level });
    c.synth.tone(c.out, at, { type: 'triangle', freq: note(c, s) * 2, detune: c.detune, lowpass: 3500, attack: 0.005, release: release * 0.4, peak: peak * 0.18 * c.level });
  });
}

function blip(c: EffectContext, freq: number, to: number, release: number, peak: number, delay = 0, type: OscillatorType = 'sine') {
  c.synth.tone(c.out, c.at + delay, { type, freq, to, detune: c.detune, lowpass: 3000, attack: 0.004, release, peak: peak * c.level });
}

function swish(c: EffectContext, from: number, to: number, attack: number, release: number, peak: number, delay = 0, q = 0.8) {
  c.synth.noise(c.out, c.at + delay, { filter: 'bandpass', freq: from, to, glide: attack + release, q, attack, release, peak: peak * c.level });
}

/** Later links of a chain play their hand higher up the scale, so no two sound alike. */
const lifted = (c: EffectContext, steps: readonly number[]) => {
  const by = Math.min(Math.max(c.chain - 1, 0), 6);
  return steps.map((s) => s + by);
};

export const EFFECTS: Record<EffectName, Effect> = {
  cursor: { voices: 2, gap: 0.03, seconds: 0.08, render: (c) => blip(c, note(c, 7), note(c, 7), 0.05, 0.22) },
  slide: {
    voices: 2,
    gap: 0.05,
    seconds: 0.12,
    render: (c) => {
      swish(c, 900, 2200, 0.02, 0.07, 0.34);
      blip(c, 300, 420, 0.07, 0.18);
    },
  },
  land: { voices: 3, gap: 0.05, seconds: 0.14, render: (c) => blip(c, 210, 110, 0.09, 0.32) },
  // A dull double knock: that tile is not going anywhere.
  blocked: {
    voices: 1,
    gap: 0.12,
    seconds: 0.18,
    render: (c) => {
      blip(c, 150, 100, 0.06, 0.3, 0, 'triangle');
      blip(c, 130, 90, 0.07, 0.24, 0.07, 'triangle');
    },
  },
  kind: { voices: 3, gap: 0.04, seconds: 0.6, render: (c) => run(c, lifted(c, [0, 2, 4]), 0.06, 0.35, 0.18) },
  flush: {
    voices: 3,
    gap: 0.04,
    seconds: 0.8,
    render: (c) => {
      run(c, lifted(c, [0, 4, 7, 9]), 0.055, 0.4, 0.17);
      swish(c, 600, 3000, 0.12, 0.3, 0.09);
    },
  },
  fullHouse: {
    voices: 2,
    gap: 0.05,
    seconds: 1,
    duck: 0.6,
    render: (c) => {
      run(c, lifted(c, [0, 2, 4]), 0.02, 0.4, 0.15);
      run(c, lifted(c, [7, 9, 11]), 0.02, 0.6, 0.14, 0.18);
      blip(c, note(c, -7), note(c, -7), 0.5, 0.2);
    },
  },
  straight: {
    voices: 2,
    gap: 0.05,
    seconds: 1.3,
    duck: 0.9,
    render: (c) => {
      run(c, [0, 1, 2, 3, 4], 0.065, 0.35, 0.16);
      run(c, [7, 9, 11], 0.015, 0.8, 0.13, 0.36);
      swish(c, 500, 3500, 0.3, 0.3, 0.08);
      blip(c, note(c, -7), note(c, -7), 0.7, 0.2, 0.36);
    },
  },
  royalFlush: {
    voices: 1,
    gap: 0.2,
    seconds: 2.6,
    duck: 2,
    render: (c) => {
      run(c, [0, 2, 4, 7, 9, 11, 14], 0.075, 0.45, 0.15);
      for (const s of [-7, 0, 4, 9]) {
        c.synth.tone(c.out, c.at + 0.55, { type: 'triangle', freq: note(c, s), lowpass: 2200, attack: 0.03, hold: 0.7, release: 0.9, peak: 0.1 });
      }
      run(c, [11, 14, 16, 14, 18], 0.11, 0.5, 0.07, 0.7);
      swish(c, 800, 4500, 0.5, 0.9, 0.07);
    },
  },
  chain: {
    voices: 3,
    gap: 0.04,
    seconds: 0.5,
    render: (c) => {
      // Each link starts one scale step higher.
      const base = Math.min(Math.max(c.chain - 2, 0), 9);
      run(c, [base + 4, base + 7], 0.07, 0.3, 0.17, 0.12);
    },
  },
  clear: {
    voices: 2,
    gap: 0.05,
    seconds: 0.25,
    render: (c) => {
      swish(c, 2600, 900, 0.005, 0.14, 0.24);
      blip(c, note(c, 4), note(c, 7), 0.12, 0.22);
    },
  },
  break: {
    voices: 2,
    gap: 0.06,
    seconds: 0.4,
    render: (c) => {
      swish(c, 1800, 500, 0.003, 0.22, 0.38);
      for (const [i, s] of [11, 9, 6].entries()) blip(c, note(c, s), note(c, s), 0.1, 0.17, i * 0.035, 'triangle');
    },
  },
  slowStart: {
    voices: 1,
    gap: 0.2,
    seconds: 0.8,
    render: (c) => {
      blip(c, note(c, 7), note(c, 0), 0.7, 0.18);
      swish(c, 2500, 300, 0.05, 0.6, 0.1);
    },
  },
  slowEnd: {
    voices: 1,
    gap: 0.2,
    seconds: 0.5,
    render: (c) => {
      blip(c, note(c, 0), note(c, 7), 0.4, 0.16);
      swish(c, 300, 2500, 0.2, 0.2, 0.08);
    },
  },
  crash: {
    voices: 2,
    gap: 0.15,
    seconds: 1.6,
    duck: 1,
    render: (c) => {
      // A wave: noise swells upward, then breaks and drains away.
      c.synth.noise(c.out, c.at, { filter: 'lowpass', freq: 250, to: 3200, glide: 0.4, attack: 0.38, release: 0.5, peak: 0.3 });
      c.synth.noise(c.out, c.at + 0.38, { filter: 'lowpass', freq: 3000, to: 220, glide: 1, attack: 0.02, release: 1, peak: 0.26 });
      blip(c, 90, 40, 0.5, 0.3, 0.36);
    },
  },
  rowRise: {
    voices: 2,
    gap: 0.1,
    seconds: 0.3,
    render: (c) => {
      swish(c, 250, 700, 0.08, 0.18, 0.4);
      blip(c, 100, 150, 0.2, 0.26);
    },
  },
  danger: {
    voices: 1,
    gap: 0.3,
    seconds: 0.3,
    render: (c) => {
      // Muffled double pulse on the key note.
      for (const delay of [0, 0.16]) {
        c.synth.tone(c.out, c.at + delay, { type: 'triangle', freq: note(c, -14), lowpass: 420, attack: 0.012, release: 0.14, peak: 0.36 });
        c.synth.tone(c.out, c.at + delay, { type: 'square', freq: note(c, -7), lowpass: 500, attack: 0.012, release: 0.1, peak: 0.07 });
      }
    },
  },
  levelUp: {
    voices: 1,
    gap: 0.3,
    seconds: 1,
    duck: 0.7,
    render: (c) => {
      run(c, [4, 7, 9], 0.1, 0.25, 0.17);
      run(c, [11], 0, 0.7, 0.19, 0.34);
    },
  },
  gameOver: {
    voices: 1,
    gap: 0.5,
    seconds: 2,
    duck: 2.5,
    render: (c) => {
      run(c, [4, 2, 1], 0.24, 0.5, 0.18);
      run(c, [-7, 0, 2], 0.02, 1.2, 0.14, 0.74);
      swish(c, 1200, 200, 0.3, 1.1, 0.1, 0.2);
    },
  },
  sprintFinish: {
    voices: 1,
    gap: 0.5,
    seconds: 1.6,
    duck: 1.5,
    render: (c) => {
      run(c, [0, 4, 7], 0.08, 0.2, 0.16);
      run(c, [7, 9, 11, 14], 0.015, 0.9, 0.12, 0.3);
      swish(c, 700, 4000, 0.25, 0.5, 0.08);
    },
  },
  puzzleSolved: {
    voices: 1,
    gap: 0.5,
    seconds: 1.5,
    duck: 1.3,
    render: (c) => {
      run(c, [2, 4, 3, 7], 0.13, 0.4, 0.17);
      run(c, [9, 11], 0.02, 0.9, 0.12, 0.54);
    },
  },
  menuMove: { voices: 2, gap: 0.03, seconds: 0.1, render: (c) => blip(c, note(c, 4), note(c, 4), 0.07, 0.22) },
  menuConfirm: { voices: 2, gap: 0.05, seconds: 0.25, render: (c) => run(c, [4, 7], 0.06, 0.16, 0.15) },
  menuBack: { voices: 2, gap: 0.05, seconds: 0.25, render: (c) => run(c, [4, 0], 0.06, 0.16, 0.14) },
  thaw: {
    voices: 2,
    gap: 0.08,
    seconds: 0.6,
    render: (c) => {
      run(c, [14, 11, 9], 0.07, 0.25, 0.08);
      swish(c, 3500, 1200, 0.02, 0.35, 0.07);
    },
  },
  untangle: {
    voices: 2,
    gap: 0.08,
    seconds: 0.5,
    render: (c) => {
      blip(c, note(c, 0), note(c, 4), 0.12, 0.14);
      blip(c, note(c, 2), note(c, 7), 0.16, 0.14, 0.09);
      swish(c, 700, 1800, 0.03, 0.2, 0.09);
    },
  },
  swellReady: {
    voices: 1,
    gap: 0.3,
    seconds: 0.9,
    render: (c) => {
      swish(c, 300, 1600, 0.35, 0.3, 0.13);
      run(c, [7, 11], 0.1, 0.45, 0.12, 0.25);
    },
  },
  surgeWarning: {
    voices: 1,
    gap: 0.5,
    seconds: 0.8,
    render: (c) => {
      for (const delay of [0, 0.22]) blip(c, note(c, 1), note(c, 1), 0.16, 0.16, delay, 'triangle');
      swish(c, 200, 900, 0.4, 0.3, 0.13);
    },
  },
};

export function isEffectName(name: string): name is EffectName {
  return Object.prototype.hasOwnProperty.call(EFFECTS, name);
}
