import type { Settings } from '../app/save';
import type { Device, Direction } from '../input/types';
import { GLASS, RANK_NAMES, SUIT_NAMES, type GlassId } from '../render/palette';
import { drawTile } from '../render/tileArt';
import { CODE_LENGTH } from '../versus/protocol';
import { decodeBoard } from '../versus/snapshot';
import { hintText, type PlayMode } from './hints';
import { gridFocus } from './menuNav';
import { PIM_LINES, pimSvg, type OutfitId, type PimMood } from './pim';
import { PAGE, SWELL_COSTS } from './templates';
import { formatTime } from './time';

export type Screen = 'title' | 'versus' | 'join' | 'room' | 'howto' | 'settings' | 'confirm' | 'records' | 'looks' | 'puzzles' | 'daily' | 'challenge' | 'playing' | 'paused' | 'over';

export interface Hud {
  score: number;
  level: number;
  chain: number;
  best: number;
  /** `best` is a friend's score. */
  target?: boolean;
  /** A ghost being raced; takes the place of `best`. */
  rival?: { who: string; score: number };
  /** Versus: frozen tiles on their way, and games won (yours first). */
  versus?: { incoming: number; wins: [number, number] };
}

/** A friend's challenge, before it is taken on. */
export interface ChallengeView {
  what: string;
  target: string;
  rule: string;
}

export interface MenuItem {
  action: string;
  label: string;
  disabled?: boolean;
}

/** The tile a lesson asks for: its cell in board pixels, and which way to slide it (0 to just mark it). */
export interface Guide {
  x: number;
  y: number;
  size: number;
  dir: -1 | 0 | 1;
}

export interface Results {
  title: string;
  mood: PimMood;
  line: string;
  stats: [string, string | number][];
  items: MenuItem[];
  /** Today's other daily, if it is still to be played. */
  next?: MenuItem;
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

export interface LookCard {
  id: string;
  name: string;
  rule: string;
  open: boolean;
  chosen: boolean;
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
  let pim: PimMood | '' = '';
  let outfit: OutfitId = 'oilskin';
  let swell = -1;
  let score = 0;
  let motion: Settings['reducedMotion'] = 'system';
  const calm = window.matchMedia('(prefers-reduced-motion: reduce)');

  /** Whether the interface may animate: the game's setting wins over the system's. */
  const liven = () => root.toggleAttribute('data-lively', motion === 'off' || (motion === 'system' && !calm.matches));
  calm.addEventListener('change', liven);

  /** Restarts the pop without forcing a layout. */
  const pop = (element: HTMLElement) => (element.dataset.pop = element.dataset.pop === 'a' ? 'b' : 'a');

  function dress() {
    const svg = pimSvg(pim || 'idle', outfit);
    for (const slot of slots) slot.innerHTML = svg;
  }

  function setPim(mood: PimMood, line: string = PIM_LINES[mood]) {
    if (pim !== mood) {
      pim = mood;
      dress();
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

  /** One choice on the Looks screen: a picture, the name and how it is earned. */
  function lookButton(kind: 'glass' | 'outfit', card: LookCard, picture: HTMLElement) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'look';
    button.dataset.action = `${kind}-${card.id}`;
    button.disabled = !card.open;
    button.setAttribute('aria-pressed', String(card.chosen));
    const name = document.createElement('b');
    name.textContent = card.name;
    const rule = document.createElement('small');
    rule.textContent = card.chosen ? 'In use' : card.open ? 'Use' : card.rule;
    picture.setAttribute('aria-hidden', 'true');
    button.append(picture, name, rule);
    return button;
  }

  // The puzzle under the finger, pointer or focus is named above the grid.
  for (const type of ['focusin', 'pointerover'] as const) {
    find('#puzzle-grid').addEventListener(type, (event) => {
      const name = (event.target as Element).closest<HTMLElement>('[data-name]')?.dataset.name;
      if (name) setText('#puzzle-name', name);
    });
  }

  setPim('idle');
  setSwell(0);

  return {
    board: find('#board'),
    raiseButton: find<HTMLButtonElement>('#raise'),

    setPim,
    setOutfit(next: OutfitId) {
      if (next === outfit) return;
      outfit = next;
      dress();
    },

    looks(glass: readonly LookCard[], outfits: readonly LookCard[]) {
      find('#glass-looks').replaceChildren(
        ...glass.map((card) => {
          const picture = document.createElement('span');
          picture.className = 'look-glass';
          for (let rank = 0; rank < RANK_NAMES.length; rank++) {
            const canvas = document.createElement('canvas');
            drawTile(canvas, rank, rank % SUIT_NAMES.length, 64, null, false, card.id as GlassId);
            picture.append(canvas);
          }
          return lookButton('glass', card, picture);
        }),
      );
      find('#outfit-looks').replaceChildren(
        ...outfits.map((card) => {
          const picture = document.createElement('span');
          picture.className = 'look-pim';
          picture.innerHTML = pimSvg('pleased', card.id as OutfitId);
          return lookButton('outfit', card, picture);
        }),
      );
    },

    /** Looks a game has just earned, on its results. */
    unlocked(names: readonly string[]) {
      const note = find('#unlocked');
      note.hidden = names.length === 0;
      note.textContent = names.length ? `New in Looks: ${names.join(', ')}` : '';
      if (names.length) announce.textContent += ` ${note.textContent}.`;
    },
    /** The Swell meter, 0..1000. Also enables the powers that can be afforded. */
    setSwell,

    /** Which game the board and controls are set up for. */
    setMode(next: PlayMode, withSwell: boolean) {
      mode = next;
      root.dataset.mode = next;
      root.toggleAttribute('data-swell', withSwell);
      timer.hidden = next !== 'sprint' && next !== 'daily';
      if (next !== 'versus') find('.stat.level dt').textContent = 'Level';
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

    /** Marks the tile to move in a lesson. Cheap to call every frame. */
    guide(at: Guide | null) {
      const key = at ? `${at.x},${at.y},${at.size},${at.dir}` : '';
      if (texts.get('#guide') === key) return;
      texts.set('#guide', key);
      const element = find('#guide');
      element.hidden = !at;
      if (!at) return;
      element.style.translate = `${at.x}px ${at.y}px`;
      element.style.setProperty('--cell', `${at.size}px`);
      element.dataset.dir = String(at.dir);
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
      const message = 'Copied! Paste it in a text or Slack.';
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

    challenge({ what, target, rule }: ChallengeView) {
      setText('#challenge-what', what);
      setText('#challenge-target', target);
      setText('#challenge-rule', rule);
    },

    hud({ score: points, level, chain, best, target, rival, versus }: Hud) {
      setText('.stat.level dt', versus ? 'Coming' : 'Level');
      find('.stat.level').classList.toggle('lit', !!versus?.incoming);
      setText('.stat.best dt', versus ? 'Wins' : rival ? rival.who : target ? 'To beat' : 'Best');
      const box = find('.stat.best');
      if (rival) box.dataset.race = points > rival.score ? 'ahead' : points < rival.score ? 'behind' : 'level';
      else delete box.dataset.race;
      setText('#score', points);
      if (points > score) pop(find('#score'));
      score = points;
      find('.stat.chain').classList.toggle('lit', chain > 1);
      setText('#level', versus ? versus.incoming : level);
      setText('#chain', chain > 1 ? `×${chain}` : '–');
      const gap = rival ? points - rival.score : 0;
      setText('#best', versus ? versus.wins.join('–') : rival ? `${rival.score}${gap ? (gap > 0 ? ' ▼' : ' ▲') : ''}` : best);
    },

    /** The other player's board, as last heard. */
    rivalBoard(cells: string, glass: GlassId) {
      const canvas = find<HTMLCanvasElement>('#rival canvas');
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      const size = canvas.width / 6;
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      decodeBoard(cells).forEach((cell, i) => {
        if (!cell) return;
        const x = (i % 6) * size;
        const y = canvas.height - (Math.floor(i / 6) + 1) * size;
        ctx.fillStyle = cell.coat === 'ice' ? '#d6f1ff' : cell.coat === 'kelp' ? '#4f8a3c' : (GLASS[glass][cell.rank]?.fill ?? '#fff');
        ctx.beginPath();
        ctx.roundRect(x + 1, y + 1, size - 2, size - 2, 3);
        ctx.fill();
      });
    },

    /** The code being typed, and what went wrong with it. */
    joinCode(code: string, error = '') {
      find('#join-slots').querySelectorAll('span').forEach((slot, i) => (slot.textContent = code[i] ?? ''));
      find<HTMLButtonElement>('[data-action="versus-enter"]').disabled = code.length < CODE_LENGTH;
      const note = find('#join-error');
      note.hidden = !error;
      setText('#join-error', error);
    },

    versusError(error: string) {
      find('#versus-error').hidden = !error;
      setText('#versus-error', error);
    },

    /** Your own room while it waits; an empty code is still on its way. */
    room(code: string, state: string) {
      setText('#room-code', code);
      setText('#room-state', state);
      find<HTMLButtonElement>('[data-action="versus-invite"]').disabled = !code;
    },

    /** The result's line, when the rival does something after the game. */
    resultLine(line: string, rematch: { label: string; disabled: boolean } | null) {
      setPim(pim || 'idle', line);
      announce.textContent = line;
      const button = find('#over-menu').querySelector<HTMLButtonElement>('[data-action="versus-rematch"]');
      if (!button) return;
      if (!rematch) return button.remove();
      button.textContent = rematch.label;
      button.disabled = rematch.disabled;
    },

    /** Bests and totals, under a heading for each group. */
    records(groups: [string, [string, string | number][]][]) {
      find('#records').replaceChildren(
        ...groups.flatMap(([name, stats]) => {
          const heading = document.createElement('h3');
          heading.textContent = name;
          const list = document.createElement('dl');
          list.className = 'results';
          list.append(...statBoxes(stats));
          return [heading, list];
        }),
      );
    },

    bestLine(endless: number, sprint: number, solved: number, total: number) {
      const parts = [];
      if (endless > 0) parts.push(`Endless best: ${endless}`);
      if (sprint > 0) parts.push(`Sprint best: ${sprint}`);
      if (solved > 0) parts.push(`Puzzles: ${solved} / ${total}`);
      setText('.best-line', parts.join(' · '));
    },

    lastHand(text: string) {
      const pill = find('#last-hand');
      // The first hand surfaces; the ones after it pop.
      if (!text) delete pill.dataset.pop;
      else if (pill.textContent && pill.textContent !== text) pop(pill);
      setText('#last-hand', text);
    },

    settings(settings: Settings, fullscreen: boolean) {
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
      label('graphics', `Graphics: ${settings.graphics === 'saver' ? 'battery saver' : settings.graphics}`);
      find('[data-action="fullscreen"]').hidden = !fullscreen;
      root.dataset.hand = settings.hand;
      root.toggleAttribute('data-still', settings.reducedMotion === 'on');
      root.toggleAttribute('data-contrast', settings.highContrast);
      motion = settings.reducedMotion;
      liven();
    },

    puzzles(cards: readonly PuzzleCard[]) {
      const groups = [...new Set(cards.map((c) => c.group))];
      const solved = (list: readonly PuzzleCard[]) => list.filter((c) => c.solved).length;
      setText('#puzzle-count', `${solved(cards)} of ${cards.length} solved`);
      find('#puzzle-grid').replaceChildren(
        ...groups.flatMap((group) => {
          const heading = document.createElement('h3');
          const inGroup = cards.filter((c) => c.group === group);
          const count = document.createElement('small');
          count.textContent = `${solved(inGroup)} / ${inGroup.length}`;
          heading.append(group, ' ', count);
          const grid = document.createElement('div');
          grid.className = 'puzzle-row';
          for (const card of inGroup) {
            const button = document.createElement('button');
            button.type = 'button';
            button.dataset.action = card.id;
            button.disabled = !card.open;
            button.classList.toggle('solved', card.solved);
            button.textContent = String(card.number);
            const state = card.solved ? ', solved' : card.open ? '' : ', locked';
            button.setAttribute('aria-label', `Puzzle ${card.number}: ${card.name}${state}`);
            button.title = card.name;
            button.dataset.name = `${card.number}. ${card.name}`;
            grid.append(button);
          }
          return [heading, grid];
        }),
      );
    },

    /** For someone who has never played, the lesson leads the title menu instead of the Daily Tide. */
    newcomer(first: boolean, step: number, steps: number) {
      const learn = find('#learn');
      const daily = find('.menu [data-action="daily"]');
      learn.classList.toggle('lead', first);
      daily.classList.toggle('lead', !first);
      find('#learn-line').hidden = !first;
      setText('#learn-name', !first ? 'Learn' : step ? 'Continue the lesson' : 'Learn to play');
      setText('#learn-line', step ? `You’re on step ${step + 1} of ${steps}` : 'Eight short steps, no timer');
      if (first) daily.before(learn);
      else find('.menu [data-action="puzzles"]').after(learn);
    },

    /** Today's puzzle, at the head of the puzzles; `fresh` also says so on the title. */
    dailyPuzzle(day: number, line: string, fresh: boolean) {
      setText('#puzzle-day-name', `Daily Puzzle #${day}`);
      setText('#puzzle-day-line', line);
      find('#puzzles-line').hidden = !fresh;
    },

    /** Today's button on the title menu. */
    dailyButton(day: number, line: string) {
      setText('#daily-name', `Daily Tide #${day}`);
      setText('#daily-line', line);
    },

    /** `sheet` adds a copy button beside Share, which then opens the share sheet. */
    daily({ title, date, line, play, share, stats, month }: DailyView, sheet: boolean) {
      find('#daily-share').hidden = !share;
      find('#daily-copy').hidden = !share || !sheet;
      setText('#daily-title', title);
      setText('#daily-date', date);
      setText('#daily-state', line);
      setText('#daily-play', play);
      find('#daily-stats').replaceChildren(...statBoxes(stats));
      // A row of noughts says nothing to someone who has not played one.
      find('#daily-stats').hidden = stats.every(([, value]) => !value);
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

    pauseMenu(list: MenuItem[], live = false) {
      setText('#paused-title', live ? 'Menu' : 'Paused');
      find('#paused-note').hidden = !live;
      buttons(find('#pause-menu'), list);
    },

    results({ title, mood, line, stats, items: list, next, announce: text }: Results) {
      setText('#over-title', title);
      find('#results').replaceChildren(...statBoxes(stats));
      buttons(find('#over-menu'), list);
      buttons(find('#over-next'), next ? [next] : []);
      find('#over-next').firstElementChild?.classList.add('lead');
      setPim(mood, line);
      announce.textContent = text;
    },

    /** Spoken by screen readers only. */
    say(text: string) {
      announce.textContent = text;
    },

    clearAnnouncement() {
      announce.textContent = '';
    },
  };
}
