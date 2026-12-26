import type { GameEvent } from '../core';
import { createGamepadInput, type PadSnapshot } from '../input/gamepad';
import { isRaiseKey, keyAction } from '../input/keyboard';
import { listenPointer } from '../input/pointer';
import type { Action, Context, Device } from '../input/types';
import { createScene, handName } from '../render/scene';
import { createUi, type Screen } from '../ui/ui';
import { createAccumulator } from './loop';
import { loadBest, newSeed, saveBest } from './platform';
import { createSession, type Session } from './session';

export async function startApp(root: HTMLElement) {
  let screen: Screen = 'title';
  /** Where "Back" leaves the How to play screen for. */
  let howtoFrom: Screen = 'title';
  let session: Session;
  let best = loadBest();
  let loopPaused = false;
  const accumulator = createAccumulator();

  const ui = createUi(root, onUiAction);
  const scene = await createScene(ui.board, 6, 12);
  const context = (): Context => (screen === 'playing' ? 'game' : 'menu');

  // Held raise, per source.
  const raiseKeys = new Set<string>();
  let raisePointer: number | null = null;
  let raisePad = false;
  const raiseHeld = () => raiseKeys.size > 0 || raisePointer !== null || raisePad;

  function releaseHolds() {
    raiseKeys.clear();
    releaseRaiseButton();
    pointer.cancel();
  }

  function show(next: Screen) {
    screen = next;
    accumulator.reset();
    releaseHolds();
    ui.show(next);
  }

  function newGame() {
    session = createSession(newSeed());
    scene.reset(session.state);
    ui.lastHand('');
    ui.clearAnnouncement();
    updateHud();
  }

  function onUiAction(name: string) {
    if (name === 'play' || name === 'restart') {
      newGame();
      show('playing');
    } else if (name === 'pause') pause();
    else if (name === 'resume') show('playing');
    else if (name === 'quit') {
      newGame();
      show('title');
    } else if (name === 'howto') {
      howtoFrom = screen;
      show('howto');
    } else if (name === 'back') back();
  }

  function pause() {
    if (screen === 'playing') show('paused');
  }

  function back() {
    if (screen === 'howto') show(howtoFrom);
    else if (screen === 'paused') show('playing');
    else if (screen === 'over') onUiAction('quit');
  }

  function handle(action: Action) {
    if (action.type === 'pause') {
      if (screen === 'playing') pause();
      else if (screen === 'paused') show('playing');
    } else if (screen === 'playing') {
      if (action.type === 'cursor') session.moveCursor(action.dir);
      else if (action.type === 'slide') session.slideSelected(action.dir);
    } else if (action.type === 'nav') ui.navigate(action.dir);
    else if (action.type === 'confirm') ui.confirm();
    else if (action.type === 'back') back();
  }

  function updateHud() {
    const { score, level, chain } = session.state;
    ui.hud({ score, level, chain, best: Math.max(best, score) });
  }

  function afterTick(events: GameEvent[]) {
    scene.sync(session.state, events);
    for (const event of events) {
      if (event.type === 'matched') {
        const points = event.hands.reduce((sum, hand) => sum + hand.points, 0);
        const names = event.hands.map(handName).join(' + ');
        ui.lastHand(`${names} +${points}${event.chain > 1 ? ` (chain ×${event.chain})` : ''}`);
      }
      if (event.type === 'gameOver') {
        if (event.score > best) saveBest((best = event.score));
        ui.gameOver(event.score, session.bestChain, session.state.level, best);
        show('over');
      }
    }
  }

  function tick(): void {
    const events = session.tick(raiseHeld());
    afterTick(events);
    updateHud();
  }

  // Devices ------------------------------------------------------------------

  const setDevice = (device: Device) => ui.setDevice(device);

  window.addEventListener('keydown', (event) => {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    setDevice('keyboard');
    const where = context();
    if (where === 'game' && isRaiseKey(event.code)) {
      event.preventDefault();
      if (!event.repeat) raiseKeys.add(event.code);
      return;
    }
    // A key still held from the last screen must not press this screen's button.
    if ((event.code === 'Enter' || event.code === 'Space') && event.repeat) event.preventDefault();
    const action = keyAction(event.code, event.repeat, where);
    if (!action) return;
    event.preventDefault();
    handle(action);
  });
  window.addEventListener('keyup', (event) => raiseKeys.delete(event.code));

  window.addEventListener('pointerdown', (event) => setDevice(event.pointerType === 'mouse' ? 'mouse' : 'touch'), true);

  const pointer = listenPointer(ui.board, {
    state: () => (screen === 'playing' ? session.state : null),
    geometry: () => scene.geometry(accumulator.alpha),
    select: (col, row) => session.select({ col, row }),
    slideTo: (slide) => session.slideTo(slide),
  });

  const raiseButton = ui.raiseButton;
  function releaseRaiseButton() {
    raisePointer = null;
    raiseButton.classList.remove('held');
  }
  raiseButton.addEventListener('pointerdown', (event) => {
    if (screen !== 'playing' || event.button !== 0) return;
    event.preventDefault();
    raisePointer = event.pointerId;
    raiseButton.setPointerCapture(event.pointerId);
    raiseButton.classList.add('held');
  });
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) {
    raiseButton.addEventListener(type, (event) => {
      if (event.pointerId === raisePointer) releaseRaiseButton();
    });
  }
  raiseButton.addEventListener('contextmenu', (event) => event.preventDefault());

  const gamepads = createGamepadInput();
  function pollGamepads(now: number) {
    let pads: PadSnapshot[] = [];
    try {
      pads = [...(navigator.getGamepads?.() ?? [])].filter((p): p is Gamepad => !!p && p.connected);
    } catch {
      // Blocked by a permissions policy: play without a controller.
    }
    const frame = gamepads.poll(pads, now, context(), screen);
    raisePad = frame.raise;
    if (frame.activity) setDevice('gamepad');
    if (frame.lost) pause();
    for (const action of frame.actions) handle(action);
  }

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) pause();
  });
  window.addEventListener('blur', () => {
    releaseHolds();
    pause();
  });

  // Loop ---------------------------------------------------------------------

  let last = performance.now();
  function frame(now: number) {
    const elapsed = now - last;
    last = now;
    pollGamepads(now);
    if (screen === 'playing' && !loopPaused) {
      for (let n = accumulator.advance(elapsed); n > 0 && screen === 'playing'; n--) tick();
    }
    scene.resize();
    const playing = screen === 'playing';
    // Under a finger the cursor only marks the tile being dragged.
    const showCursor = playing && (root.dataset.device !== 'touch' || pointer.dragging);
    scene.draw(session.state, playing && !loopPaused ? accumulator.alpha : 1, showCursor ? session.cursor : null, now);
    requestAnimationFrame(frame);
  }

  newGame();
  setDevice(matchMedia('(pointer: coarse)').matches ? 'touch' : 'keyboard');
  show('title');
  requestAnimationFrame(frame);

  return {
    getState: () => session.state,
    getReplay: () => session.replay,
    getCursor: () => session.cursor,
    getScreen: () => screen,
    getGeometry: () => scene.geometry(1),
    pauseLoop: (paused: boolean) => {
      loopPaused = paused;
    },
    step: (ticks = 1) => {
      for (let i = 0; i < ticks && screen === 'playing'; i++) tick();
    },
  };
}

export type DebugApi = Awaited<ReturnType<typeof startApp>>;
