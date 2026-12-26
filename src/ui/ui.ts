import { RANK_NAMES, SUIT_NAMES } from '../render/palette';
import { drawTile } from '../render/tileArt';
import type { Context, Device, Direction } from '../input/types';
import { nextFocus } from './menuNav';
import { PIM_LINES, pimSvg, type PimMood } from './pim';
import { PAGE, SWELL_COSTS } from './templates';

export type Screen = 'title' | 'howto' | 'playing' | 'paused' | 'over';

const HINTS: Record<Device, Record<Context, string>> = {
  keyboard: {
    game: 'Arrows: cursor · A / D: slide · Shift or Space: raise · Esc / P: pause',
    menu: 'Arrows: choose · Enter: confirm · Esc: back',
  },
  gamepad: {
    game: 'Stick / D-pad: cursor · Right stick or X / B: slide · RT / RB: raise · Start: pause',
    menu: 'Stick / D-pad: choose · A: confirm · B: back',
  },
  touch: { game: 'Drag a tile sideways · Hold Raise', menu: 'Tap to choose' },
  mouse: { game: 'Drag a tile sideways · Hold Raise', menu: 'Click to choose' },
};

export interface Hud {
  score: number;
  level: number;
  chain: number;
  best: number;
}

function drawExamples(root: HTMLElement) {
  for (const holder of root.querySelectorAll<HTMLElement>('.example')) {
    for (const token of (holder.dataset.cards ?? '').split(' ')) {
      const canvas = document.createElement('canvas');
      const rank = RANK_NAMES.findIndex((name) => (name === '10' ? 'T' : name) === token[0]);
      const suit = SUIT_NAMES.findIndex((name) => name[0] === token[1]);
      drawTile(canvas, rank, suit, 64);
      holder.append(canvas);
    }
  }
}

/** Ticks (60 a second) as m:ss, rounded up. */
export function formatTime(ticks: number): string {
  const seconds = Math.max(0, Math.ceil(ticks / 60));
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}

export interface Mode {
  swell?: boolean;
  timer?: boolean;
  goal?: boolean;
}

export function createUi(root: HTMLElement, onAction: (name: string) => void) {
  root.innerHTML = PAGE;
  drawExamples(root);
  const find = <T extends HTMLElement>(selector: string) => root.querySelector(selector) as T;
  const overlay = find('#overlay');
  const panels = [...root.querySelectorAll<HTMLElement>('.panel')];
  const hints = [...root.querySelectorAll<HTMLElement>('.hint')];
  const announce = find('#announce');
  const texts = new Map<string, string>();
  let screen: Screen = 'title';
  let device: Device = 'keyboard';

  const slots = [...root.querySelectorAll<HTMLElement>('.pim-slot')];
  const lines = [...root.querySelectorAll<HTMLElement>('.pim-line')];
  const powers = [...root.querySelectorAll<HTMLButtonElement>('.power')];
  const meter = find('.swell-meter');
  const fill = find('.swell-fill');
  const timer = find('#timer');
  const goal = find('#goal');
  let pim = '';
  let swell = -1;
  let mode: Required<Mode> = { swell: false, timer: false, goal: false };
  let ticksLeft: number | null = null;
  let goalText: string | null = null;

  function setPim(mood: PimMood, line: string = PIM_LINES[mood]) {
    if (pim !== mood) {
      pim = mood;
      const svg = pimSvg(mood);
      for (const slot of slots) slot.innerHTML = svg;
    }
    for (const element of lines) if (element.textContent !== line) element.textContent = line;
  }

  function setSwell(value: number) {
    const next = Math.max(0, Math.min(1000, Math.round(value)));
    if (next === swell) return;
    swell = next;
    fill.style.width = `${next / 10}%`;
    meter.setAttribute('aria-valuenow', String(next));
    for (const power of powers) {
      const name = power.dataset.action!.slice('swell-'.length) as keyof typeof SWELL_COSTS;
      power.disabled = next < SWELL_COSTS[name];
    }
  }

  function showSlots() {
    root.toggleAttribute('data-swell', mode.swell);
    timer.hidden = !mode.timer || ticksLeft === null;
    goal.hidden = !mode.goal || goalText === null;
  }

  setPim('idle');
  setSwell(0);

  const setText = (selector: string, value: string | number) => {
    const text = String(value);
    if (texts.get(selector) === text) return;
    texts.set(selector, text);
    find(selector).textContent = text;
  };

  const panel = () => panels.find((p) => p.dataset.screen === screen);
  const buttons = () => [...(panel()?.querySelectorAll<HTMLButtonElement>('button') ?? [])];

  function hint() {
    const text = HINTS[device][screen === 'playing' ? 'game' : 'menu'];
    for (const element of hints) element.textContent = text;
    root.dataset.device = device;
  }

  root.addEventListener('click', (event) => {
    const target = (event.target as Element).closest<HTMLElement>('[data-action]');
    const action = target?.dataset.action;
    // Keys pressed next belong to the game, not to the power button just used.
    if (action?.startsWith('swell-')) target?.blur();
    if (action) onAction(action);
  });

  return {
    board: find('#board'),
    raiseButton: find<HTMLButtonElement>('#raise'),

    setPim,
    /** The Swell meter, 0..1000. Also enables the powers that can be afforded. */
    setSwell,

    /** Which of the Swell controls, timer and goal are shown. */
    setMode(next: Mode) {
      mode = { swell: !!next.swell, timer: !!next.timer, goal: !!next.goal };
      showSlots();
    },

    setTimer(ticks: number | null) {
      ticksLeft = ticks;
      if (ticks !== null) setText('#timer', formatTime(ticks));
      showSlots();
    },

    setGoal(text: string | null) {
      goalText = text;
      if (text !== null) setText('#goal', text);
      showSlots();
    },

    show(next: Screen) {
      if (next === 'title') setPim('idle', 'Hello! Mind the tide.');
      else if (next === 'playing' && screen !== 'paused') setPim('idle');
      screen = next;
      root.dataset.screen = next;
      overlay.hidden = next === 'playing';
      find('.controls').inert = next !== 'playing';
      // The board stays out of sight for the whole pause, so it is not a planning tool.
      if (next !== 'howto') root.classList.toggle('veiled', next === 'paused');
      for (const p of panels) p.hidden = p.dataset.screen !== next;
      hint();
      if (next === 'playing') (document.activeElement as HTMLElement | null)?.blur();
      else {
        const current = panel();
        if (current) current.scrollTop = 0;
        buttons()[0]?.focus({ preventScroll: true });
      }
    },

    setDevice(next: Device) {
      if (next === device) return;
      device = next;
      hint();
    },

    /** Move menu focus. A lone button leaves up and down free to scroll the panel. */
    navigate(dir: Direction) {
      const list = buttons();
      if (list.length === 1 && (dir === 'up' || dir === 'down')) {
        panel()?.scrollBy(0, dir === 'up' ? -80 : 80);
        list[0]?.focus({ preventScroll: true });
        return;
      }
      const current = list.indexOf(document.activeElement as HTMLButtonElement);
      list[nextFocus(current, list.length, dir)]?.focus();
    },

    confirm() {
      const list = buttons();
      const focused = list.find((b) => b === document.activeElement);
      if (focused) focused.click();
      else list[0]?.focus();
    },

    hud({ score, level, chain, best }: Hud) {
      setText('#score', score);
      setText('#level', level);
      setText('#chain', chain > 1 ? `×${chain}` : '–');
      setText('#best', best);
      setText('.best-line', best > 0 ? `Best score: ${best}` : '');
    },

    lastHand(text: string) {
      setText('#last-hand', text);
    },

    gameOver(score: number, bestChain: number, level: number, best: number) {
      setText('#final-score', score);
      setText('#final-chain', bestChain > 1 ? `×${bestChain}` : '–');
      setText('#final-level', level);
      setText('#final-best', best);
      setPim('defeated');
      announce.textContent = `Game over. Score ${score}, level ${level}, best score ${best}.`;
    },

    clearAnnouncement() {
      announce.textContent = '';
    },
  };
}
