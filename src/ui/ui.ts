import { RANK_NAMES, SUIT_NAMES } from '../render/palette';
import { drawTile } from '../render/tileArt';
import type { Context, Device, Direction } from '../input/types';
import { nextFocus } from './menuNav';
import { PAGE } from './templates';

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
    const action = (event.target as Element).closest<HTMLElement>('[data-action]')?.dataset.action;
    if (action) onAction(action);
  });

  return {
    board: find('#board'),
    raiseButton: find<HTMLButtonElement>('#raise'),

    show(next: Screen) {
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
      announce.textContent = `Game over. Score ${score}, level ${level}, best score ${best}.`;
    },

    clearAnnouncement() {
      announce.textContent = '';
    },
  };
}
