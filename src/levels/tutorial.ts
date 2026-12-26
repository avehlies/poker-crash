/** The interactive tutorial as data. Play each step with the tide off. */
import type { HandType } from '../core/types';
import type { PuzzleMove } from './puzzles';

export type InputDevice = 'touch' | 'mouse' | 'keyboard' | 'gamepad';

export type Success =
  | { event: 'moved' }
  /** direction: which way the hand lies, when the step teaches one. */
  | { event: 'matched'; hand: HandType; direction?: 'row' | 'column' }
  | { event: 'chain'; min: number }
  /** The player broke a tile with the Swell. */
  | { event: 'swell' };

export interface TutorialStep {
  id: string;
  title: string;
  /** Rows top to bottom, 6 columns, as in puzzles. */
  layout: string[];
  /**
   * What to do, per input device. `{swell}` is for the UI to replace with the
   * label of its Swell control on that device.
   */
  instruction: Record<InputDevice, string>;
  success: Success;
  /** What Pim, the lighthouse keeper, says. */
  pim: string;
  /** Moves that pass the step, for a "show me" hint. */
  solution: PuzzleMove[];
  /** Tile to break, on the Swell step. */
  swellTarget?: { col: number; row: number };
  /** Set when the step needs a core command beyond moving. */
  requires?: 'swell';
}

const slide = (what: string, way: 'left' | 'right'): Record<InputDevice, string> => ({
  touch: `Drag ${what} ${way} with your finger.`,
  mouse: `Drag ${what} ${way} with the mouse.`,
  keyboard: `Move the cursor to ${what} with the arrows, then press ${way === 'left' ? 'A' : 'D'}.`,
  gamepad: `Move the cursor to ${what}, then push the right stick ${way} or press ${way === 'left' ? 'X' : 'B'}.`,
});

export const TUTORIAL: readonly TutorialStep[] = [
  {
    id: 'move',
    title: 'Slide a tile',
    layout: ['.. Ts .. .. Jh ..'],
    instruction: slide('the 10', 'right'),
    success: { event: 'moved' },
    pim: "Ahoy, I'm Pim! These sea-glass tiles only slide sideways. Give one a nudge.",
    solution: [{ col: 1, row: 0, dir: 1 }],
  },
  {
    id: 'three-across',
    title: 'Three of a kind',
    layout: ['Qs Qh .. Qd .. ..'],
    instruction: slide('the lone Queen', 'left'),
    success: { event: 'matched', hand: 'kind', direction: 'row' },
    pim: 'Three matching letters side by side is called three of a kind. Watch them wash away!',
    solution: [{ col: 3, row: 0, dir: -1 }],
  },
  {
    id: 'three-up',
    title: 'Stack them up',
    layout: ['.. .. Kc .. .. ..', '.. Kh Jd .. .. ..', '.. Ks Th .. .. ..'],
    instruction: slide('the top King', 'left'),
    success: { event: 'matched', hand: 'kind', direction: 'column' },
    pim: 'Up and down counts too. Drop that King onto its friends.',
    solution: [{ col: 2, row: 2, dir: -1 }],
  },
  {
    id: 'flush',
    title: 'Flush',
    layout: ['Th Jh Qh .. Ah ..'],
    instruction: slide('the Ace', 'left'),
    success: { event: 'matched', hand: 'flush' },
    pim: 'Each tile has a sign: spade, heart, diamond or club. Four of one sign in a line is a flush.',
    solution: [{ col: 4, row: 0, dir: -1 }],
  },
  {
    id: 'full-house',
    title: 'Full house',
    layout: ['Qs Qh Ks Qd Kh ..'],
    instruction: slide('the middle King', 'right'),
    success: { event: 'matched', hand: 'fullHouse' },
    pim: 'Three of one and two of another, side by side, make a full house. Cosy!',
    solution: [{ col: 2, row: 0, dir: 1 }],
  },
  {
    id: 'straight',
    title: 'Straight',
    layout: ['Ts Jh Qd Ac Ks ..'],
    instruction: slide('the King', 'left'),
    success: { event: 'matched', hand: 'straight' },
    pim: 'They climb like lighthouse stairs: 10, Jack, Queen, King, Ace. That is a straight, worth plenty.',
    solution: [{ col: 4, row: 0, dir: -1 }],
  },
  {
    id: 'chain',
    title: 'Chain',
    layout: ['.. Kh Kd .. .. ..', 'Js Jh Ks Jd .. ..'],
    instruction: slide('the King in the bottom row', 'right'),
    success: { event: 'chain', min: 2 },
    pim: 'Clear the Jacks and the Kings above will fall into line. A chain multiplies your points!',
    solution: [{ col: 2, row: 0, dir: 1 }],
  },
  {
    id: 'swell',
    title: 'The Swell',
    layout: ['.. .. Qd .. .. ..', '.. .. Th .. .. ..', '.. .. Qh .. .. ..', '.. .. Qs .. .. ..'],
    instruction: {
      touch: 'Use {swell} on the 10 to break it.',
      mouse: 'Use {swell} on the 10 to break it.',
      keyboard: 'Move the cursor to the 10 and press {swell} to break it.',
      gamepad: 'Move the cursor to the 10 and press {swell} to break it.',
    },
    success: { event: 'swell' },
    pim: 'In a tight spot, call the Swell. One splash breaks a tile, and the rest tumble down.',
    solution: [],
    swellTarget: { col: 2, row: 2 },
    requires: 'swell',
  },
];
