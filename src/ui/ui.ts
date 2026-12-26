import { nickname } from '../app/nickname';
import type { Settings } from '../app/save';
import type { Device, Direction } from '../input/types';
import { RANK_NAMES, SUIT_NAMES } from '../render/palette';
import { drawTile } from '../render/tileArt';
import { hintText, type PlayMode } from './hints';
import { gridFocus } from './menuNav';
import { PIM_LINES, pimSvg, type PimMood } from './pim';
import { PAGE, SWELL_COSTS } from './templates';
import { formatTime } from './time';

export type Screen = 'title' | 'howto' | 'settings' | 'confirm' | 'puzzles' | 'daily' | 'challenge' | 'discord' | 'playing' | 'paused' | 'over';

export interface Hud {
  score: number;
  level: number;
  chain: number;
  best: number;
  /** `best` is a friend's score. */
  target?: boolean;
}

/** A friend's challenge, before it is taken on. */
export interface ChallengeView {
  what: string;
  target: string;
  rule: string;
  note: string;
  play: string;
}

export interface MenuItem {
  action: string;
  label: string;
  disabled?: boolean;
}

export interface Results {
  title: string;
  mood: PimMood;
  line: string;
  stats: [string, string | number][];
  items: MenuItem[];
  announce: string;
}

export interface PuzzleCard {
  id: string;
  name: string;
  group: string;
  number: number;
  open: boolean;
  solved: boolean;
}

export interface CalendarDay {
  day: number;
  /** Day of the month. */
  date: number;
  /** 'off' is before #1 or yet to come. */
  state: 'played' | 'late' | 'missed' | 'off';
  today: boolean;
  selected: boolean;
  label: string;
}

/** The Daily Tide screen, for the selected day. */
export interface DailyView {
  title: string;
  date: string;
  line: string;
  play: string;
  /** There is a counted score to share. */
  share: boolean;
  stats: [string, number][];
  month: { name: string; prev: boolean; next: boolean; blanks: number; days: CalendarDay[] };
}

function statBoxes(stats: [string, string | number][]) {
  return stats.map(([name, value]) => {
    const box = document.createElement('div');
    box.className = 'stat';
    const dt = document.createElement('dt');
    const dd = document.createElement('dd');
    dt.textContent = name;
    dd.textContent = String(value);
    box.append(dt, dd);
    return box;
  });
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

const onOff = (on: boolean) => (on ? 'on' : 'off');

export function createUi(root: HTMLElement, onAction: (name: string) => void, onVolume: (name: 'music' | 'effects', value: number) => void) {
  root.innerHTML = PAGE;
  drawExamples(root);
  const find = <T extends HTMLElement>(selector: string) => root.querySelector(selector) as T;
  const overlay = find('#overlay');
  const panels = [...root.querySelectorAll<HTMLElement>('.panel')];
  const hints = [...root.querySelectorAll<HTMLElement>('.hint')];
  const announce = find('#announce');
  const banner = find('#banner');
  const texts = new Map<string, string>();
  let screen: Screen = 'title';
  let device: Device = 'keyboard';
  let mode: PlayMode = 'endless';

  const slots = [...root.querySelectorAll<HTMLElement>('.pim-slot')];
  const lines = [...root.querySelectorAll<HTMLElement>('.pim-line')];
  const powers = [...root.querySelectorAll<HTMLButtonElement>('.power')];
  const meter = find('.swell-meter');
  const fill = find('.swell-fill');
  const timer = find('#timer');
  let pim = '';
  let swell = -1;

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

  const setText = (selector: string, value: string | number) => {
    const text = String(value);
    if (texts.get(selector) === text) return;
    texts.set(selector, text);
    find(selector).textContent = text;
  };

  const panel = () => panels.find((p) => p.dataset.screen === screen);
  const items = () =>
    [...(panel()?.querySelectorAll<HTMLElement>('button, input') ?? [])].filter(
      (e) => !(e as HTMLButtonElement).disabled && !e.hidden,
    );

  function hint() {
    const text = hintText(device, screen === 'playing', mode, root.hasAttribute('data-swell'));
    for (const element of hints) if (element.textContent !== text) element.textContent = text;
    root.dataset.device = device;
  }

  function buttons(menu: HTMLElement, list: MenuItem[]) {
    menu.replaceChildren(
      ...list.map(({ action, label, disabled }) => {
        const element = document.createElement('button');
        element.type = 'button';
        element.dataset.action = action;
        element.textContent = label;
        element.disabled = !!disabled;
        return element;
      }),
    );
  }

  /** Focus the button for `action`, or the first item. */
  function focus(action?: string) {
    const list = items();
    const target = list.find((e) => e.dataset.action === action) ?? list[0];
    target?.focus({ preventScroll: true });
    target?.scrollIntoView({ block: 'nearest' });
  }

  root.addEventListener('click', (event) => {
    const target = (event.target as Element).closest<HTMLElement>('[data-action]');
    const action = target?.dataset.action;
    // Keys pressed next belong to the game, not to the button just used.
    if (target?.closest('.controls, .note')) target.blur();
    if (action) onAction(action);
  });
  // Browsers may drop the click of a tap that follows a drag closely, so the
  // buttons beside the board act on the touch itself. preventDefault stops the click.
  find('.controls').addEventListener('touchend', (event) => {
    const target = (event.target as Element).closest<HTMLButtonElement>('button[data-action]');
    const touch = event.changedTouches[0];
    if (!target || target.disabled || !touch) return;
    event.preventDefault();
    const box = target.getBoundingClientRect();
    const inside =
      touch.clientX >= box.left && touch.clientX <= box.right && touch.clientY >= box.top && touch.clientY <= box.bottom;
    if (inside) onAction(target.dataset.action!);
  });
  root.addEventListener('input', (event) => {
    const input = event.target as HTMLInputElement;
    const name = input.dataset.setting;
    if (name === 'music' || name === 'effects') onVolume(name, Number(input.value));
  });

  /** What came of sharing, below the current panel's buttons. */
  function clearShare() {
    for (const holder of root.querySelectorAll('.shared')) holder.replaceChildren();
  }

  function shareNote(message: string, ...rest: HTMLElement[]) {
    const holder = panel()?.querySelector<HTMLElement>('.shared');
    if (!holder) return;
    const line = document.createElement('p');
    line.textContent = message;
    holder.replaceChildren(line, ...rest);
    holder.scrollIntoView({ block: 'nearest' });
  }

  /** The nickname offered, and the button that agrees to it. */
  function discordName(run: boolean, name: string) {
    setText('#discord-nick', name);
    setText('#discord-agree', `${run ? 'Post' : 'Turn on'} as ${name}`);
  }

  setPim('idle');
  setSwell(0);

  return {
    board: find('#board'),
    raiseButton: find<HTMLButtonElement>('#raise'),

    setPim,
    /** The Swell meter, 0..1000. Also enables the powers that can be afforded. */
    setSwell,

    /** Which game the board and controls are set up for. */
    setMode(next: PlayMode, withSwell: boolean) {
      mode = next;
      root.dataset.mode = next;
      root.toggleAttribute('data-swell', withSwell);
      timer.hidden = next !== 'sprint' && next !== 'daily';
      hint();
    },

    setTimer(ticks: number) {
      setText('#timer', formatTime(ticks));
    },

    /** Break is waiting for a tile. */
    setArmed(armed: boolean) {
      const button = powers[0]!;
      button.classList.toggle('held', armed);
      button.setAttribute('aria-pressed', String(armed));
      root.toggleAttribute('data-armed', armed);
    },

    setCanUndo(can: boolean) {
      find<HTMLButtonElement>('.controls [data-action="undo"]').disabled = !can;
    },
    setCanGoBack(can: boolean) {
      find<HTMLButtonElement>('.controls [data-action="prev"]').disabled = !can;
    },

    coach(title: string, text: string) {
      setText('#coach-title', title);
      setText('#coach-text', text);
    },

    banner(text: string | null) {
      banner.hidden = text === null;
      if (text !== null && banner.textContent !== text) banner.textContent = text;
    },

    note(id: 'rotate' | 'soundhint', visible: boolean) {
      const element = find(`#${id}`);
      if (element.hidden === visible) element.hidden = !visible;
    },

    show(next: Screen, focusAction?: string) {
      screen = next;
      root.dataset.screen = next;
      clearShare();
      overlay.hidden = next === 'playing';
      find('.controls').inert = next !== 'playing';
      for (const p of panels) p.hidden = p.dataset.screen !== next;
      hint();
      if (next === 'playing') (document.activeElement as HTMLElement | null)?.blur();
      else {
        const current = panel();
        if (current) current.scrollTop = 0;
        focus(focusAction);
        // A page of text opens at its top, though its only button is at the end.
        if (next === 'howto' && current) current.scrollTop = 0;
      }
    },

    focus,

    setDevice(next: Device) {
      if (next === device) return;
      device = next;
      hint();
    },

    /** Move menu focus, or turn the focused slider. */
    navigate(dir: Direction) {
      const list = items();
      const current = list.indexOf(document.activeElement as HTMLElement);
      const focused = list[current];
      if (focused instanceof HTMLInputElement && (dir === 'left' || dir === 'right')) {
        if (dir === 'right') focused.stepUp();
        else focused.stepDown();
        focused.dispatchEvent(new Event('input', { bubbles: true }));
        return;
      }
      // A lone button leaves up and down free to scroll the panel.
      if (list.length === 1 && (dir === 'up' || dir === 'down')) {
        panel()?.scrollBy(0, dir === 'up' ? -80 : 80);
        list[0]?.focus({ preventScroll: true });
        return;
      }
      const next = list[current < 0 ? 0 : gridFocus(list.map((e) => e.getBoundingClientRect()), current, dir)];
      next?.focus({ preventScroll: true });
      next?.scrollIntoView({ block: 'nearest' });
    },

    confirm() {
      const list = items();
      const focused = list.find((b) => b === document.activeElement);
      if (focused) focused.click();
      else list[0]?.focus();
    },

    clearShare,

    copied() {
      const message = 'Copied. Paste it to a friend.';
      shareNote(message);
      announce.textContent = message;
    },

    /** Nothing could copy it, so it is shown, selected if a finger or mouse is in use. */
    copyByHand(text: string, select: boolean) {
      const field = document.createElement('textarea');
      field.value = text;
      field.readOnly = true;
      field.setAttribute('aria-label', 'Text to share');
      shareNote('Copy this:', field);
      // Tall enough for all of it, however the link wraps.
      field.style.height = `${field.scrollHeight + field.offsetHeight - field.clientHeight}px`;
      field.parentElement?.scrollIntoView({ block: 'nearest' });
      if (select) {
        field.focus({ preventScroll: true });
        field.select();
        field.scrollTop = 0;
      }
      announce.textContent = 'Couldn’t copy. The text to share is shown: copy this.';
    },

    challenge({ what, target, rule, note, play }: ChallengeView) {
      setText('#challenge-what', what);
      setText('#challenge-target', target);
      setText('#challenge-rule', rule);
      setText('#challenge-note', note);
      find('#challenge-note').hidden = !note;
      setText('#challenge-play', play);
    },

    hud({ score, level, chain, best, target }: Hud) {
      setText('.stat.best dt', target ? 'To beat' : 'Best');
      setText('#score', score);
      setText('#level', level);
      setText('#chain', chain > 1 ? `×${chain}` : '–');
      setText('#best', best);
    },

    bestLine(endless: number, sprint: number, solved: number, total: number) {
      const parts = [];
      if (endless > 0) parts.push(`Endless best: ${endless}`);
      if (sprint > 0) parts.push(`Sprint best: ${sprint}`);
      if (solved > 0) parts.push(`Puzzles: ${solved} / ${total}`);
      setText('.best-line', parts.join(' · '));
    },

    lastHand(text: string) {
      setText('#last-hand', text);
    },

    settings(settings: Settings, fullscreen: boolean, discord: boolean) {
      for (const input of root.querySelectorAll<HTMLInputElement>('input[data-setting]')) {
        input.value = String(settings[input.dataset.setting as 'music' | 'effects']);
      }
      const label = (name: string, text: string) => {
        find(`[data-action="toggle-${name}"]`).textContent = text;
      };
      label('muted', `Sound: ${onOff(!settings.muted)}`);
      label('reducedMotion', `Reduced motion: ${settings.reducedMotion}`);
      label('highContrast', `High contrast: ${onOff(settings.highContrast)}`);
      label('hand', `Buttons: ${settings.hand}-handed`);
      label('vibration', `Vibration: ${onOff(settings.vibration)}`);
      find('[data-action="fullscreen"]').hidden = !fullscreen;
      const { nickname: id } = settings;
      const posting = settings.discord === 'on' && id !== null;
      find('[data-action="discord-setting"]').hidden = !discord;
      find('[data-action="discord-setting"]').textContent =
        `Daily scores to Discord: ${posting ? `on as ${nickname(id)}` : 'off'}`;
      root.dataset.hand = settings.hand;
      root.toggleAttribute('data-still', settings.reducedMotion === 'on');
    },

    puzzles(cards: readonly PuzzleCard[]) {
      const groups = [...new Set(cards.map((c) => c.group))];
      find('#puzzle-grid').replaceChildren(
        ...groups.flatMap((group) => {
          const heading = document.createElement('h3');
          heading.textContent = group;
          const grid = document.createElement('div');
          grid.className = 'puzzle-row';
          for (const card of cards.filter((c) => c.group === group)) {
            const button = document.createElement('button');
            button.type = 'button';
            button.dataset.action = card.id;
            button.disabled = !card.open;
            button.classList.toggle('solved', card.solved);
            button.textContent = String(card.number);
            const state = card.solved ? ', solved' : card.open ? '' : ', locked';
            button.setAttribute('aria-label', `Puzzle ${card.number}: ${card.name}${state}`);
            button.title = card.name;
            grid.append(button);
          }
          return [heading, grid];
        }),
      );
    },

    /** The lead button of the title menu. */
    dailyButton(day: number, line: string) {
      setText('#daily-name', `Daily Tide #${day}`);
      setText('#daily-line', line);
    },

    daily({ title, date, line, play, share, stats, month }: DailyView) {
      find('#daily-share').hidden = !share;
      setText('#daily-title', title);
      setText('#daily-date', date);
      setText('#daily-state', line);
      setText('#daily-play', play);
      find('#daily-stats').replaceChildren(...statBoxes(stats));
      setText('#month-name', month.name);
      find<HTMLButtonElement>('[data-action="month-prev"]').disabled = !month.prev;
      find<HTMLButtonElement>('[data-action="month-next"]').disabled = !month.next;
      find('#days').replaceChildren(
        ...Array.from({ length: month.blanks }, () => document.createElement('span')),
        ...month.days.map((day) => {
          const button = document.createElement('button');
          button.type = 'button';
          button.dataset.action = `day-${day.day}`;
          button.dataset.state = day.state;
          button.textContent = String(day.date);
          button.disabled = day.state === 'off';
          button.setAttribute('aria-label', day.label);
          if (!button.disabled) button.setAttribute('aria-pressed', String(day.selected));
          if (day.today) button.setAttribute('aria-current', 'date');
          return button;
        }),
      );
    },

    pauseMenu(list: MenuItem[]) {
      buttons(find('#pause-menu'), list);
    },

    results({ title, mood, line, stats, items: list, announce: text }: Results) {
      setText('#over-title', title);
      find('#results').replaceChildren(...statBoxes(stats));
      buttons(find('#over-menu'), list);
      // Not through setText: the element is emptied here behind its back.
      find('#post-status').textContent = '';
      setPim(mood, line);
      announce.textContent = text;
    },

    /** Redraws the results menu if it has changed, leaving the focus where it was. */
    resultMenu(list: MenuItem[]) {
      const menu = find('#over-menu');
      const shown = [...menu.children] as HTMLElement[];
      const same = (b: HTMLElement, i: number) => b.dataset.action === list[i]?.action && b.textContent === list[i]?.label;
      if (shown.length === list.length && shown.every(same)) return;
      const held = shown.find((b) => b === document.activeElement)?.dataset.action;
      buttons(menu, list);
      if (held) menu.querySelector<HTMLElement>(`[data-action="${held}"]`)?.focus({ preventScroll: true });
    },

    /** What became of posting the run; a live region, so changes are announced. */
    postStatus(text: string) {
      const element = find('#post-status');
      if (element.textContent !== text) element.textContent = text;
    },

    /** The question before anything is posted: about the run just finished, or about all to come. */
    discordQuestion(run: boolean, name: string) {
      setText('#discord-title', run ? 'Post to Discord?' : 'Post daily scores to Discord?');
      setText(
        '#discord-what',
        `${run ? 'Your score' : 'After each day’s first run, played on time, your score'}, best hand and best chain ${
          run ? 'will be' : 'are'
        } shown publicly in the Poker Crash Discord channel, under this name:`,
      );
      setText(
        '#discord-terms',
        run
          ? 'The moves of your run are sent along so the score can be checked. Later daily scores will post by themselves until you turn this off in Settings.'
          : 'The moves of each run are sent along so the score can be checked. Scores post by themselves until you turn this off here.',
      );
      discordName(run, name);
    },

    discordName,

    clearAnnouncement() {
      announce.textContent = '';
    },
  };
}
