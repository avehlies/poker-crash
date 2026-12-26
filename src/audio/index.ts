/**
 * Poker Crash audio: synthesised music and effects on the Web Audio API.
 * Every method is safe to call at any time; without Web Audio they do nothing.
 */
import type { EffectName, PlayOptions } from './effects';
import { clamp01, createEngine, type Engine } from './engine';
import { playEvents, type AudioEvent } from './events';
import { THEMES, type ThemeName } from './songs';

export type { EffectName, PlayOptions } from './effects';
export type { AudioEvent } from './events';
export type { ThemeName } from './songs';

export const LOOKAHEAD = { timerMs: 25, horizon: 0.12 } as const;
/** Time for the pause fade before the context is suspended. */
const SUSPEND_AFTER_MS = 320;
/** How long a menu sound keeps the context awake while paused. */
const BLIP_MS = 600;
const GESTURES = ['pointerdown', 'pointerup', 'touchend', 'click', 'keydown'] as const;
const MENU_SOUNDS: ReadonlySet<string> = new Set(['menuMove', 'menuConfirm', 'menuBack']);

export type AudioStatus = 'unavailable' | 'locked' | 'running' | 'paused';

export interface AudioOptions {
  /** Defaults to the browser's AudioContext. */
  createContext?: () => AudioContext;
  /** Where to listen for unlocking gestures. Defaults to `window`; null for none. */
  gestureTarget?: EventTarget | null;
}

export interface GameAudio {
  unlock(): void;
  status(): AudioStatus;
  setTheme(name: ThemeName | null): void;
  setIntensity(value: number): void;
  setDanger(on: boolean): void;
  play(name: EffectName, options?: PlayOptions): void;
  handleEvents(events: readonly AudioEvent[]): void;
  pause(): void;
  resume(): void;
  setVolumes(volumes: { music?: number; effects?: number }): void;
  mute(muted?: boolean): void;
  dispose(): void;
}

function defaultContext(): (() => AudioContext) | null {
  const g = globalThis as { AudioContext?: typeof AudioContext; webkitAudioContext?: typeof AudioContext };
  const Context = g.AudioContext ?? g.webkitAudioContext;
  return Context ? () => new Context({ latencyHint: 'interactive' }) : null;
}

export function createAudio(options: AudioOptions = {}): GameAudio {
  let factory = options.createContext ?? defaultContext();
  const target =
    options.gestureTarget !== undefined
      ? options.gestureTarget
      : typeof window === 'undefined'
        ? null
        : window;

  let ctx: AudioContext | null = null;
  let engine: Engine | null = null;
  let timer: ReturnType<typeof setInterval> | undefined;
  let suspendTimer: ReturnType<typeof setTimeout> | undefined;
  let paused = false;
  let disposed = false;

  // Settings are kept here so they can be made before the context exists.
  let theme: ThemeName | null = null;
  let intensity = 0;
  let danger = false;
  let music = 0.8;
  let effects = 0.9;
  let muted = false;

  /** Audio must never break the game. */
  function safely(action: () => void) {
    try {
      action();
    } catch (error) {
      console.warn('audio:', error);
    }
  }

  // Read through a function: the state changes behind the type checker's back.
  const running = () => (ctx?.state as string | undefined) === 'running';

  /** Ask a suspended context to start; without a real gesture this just stays pending. */
  function wake() {
    if (!ctx || running() || (ctx.state as string) === 'closed') return;
    void ctx.resume()?.then(start, () => {});
  }

  function tick() {
    // Nothing is scheduled while suspended, so nothing can pile up.
    if (!engine || paused || !running()) return;
    safely(() => {
      engine!.setTheme(theme, LOOKAHEAD.horizon);
      engine!.pump(LOOKAHEAD.horizon);
    });
  }

  function start() {
    if (disposed || timer !== undefined) return;
    timer = setInterval(tick, LOOKAHEAD.timerMs);
    tick();
  }

  function suspendLater(ms: number) {
    clearTimeout(suspendTimer);
    suspendTimer = setTimeout(() => {
      if (paused && ctx && running()) void ctx.suspend()?.catch(() => {});
    }, ms);
  }

  function unlock() {
    if (disposed || !factory) return;
    safely(() => {
      if (!ctx) {
        try {
          ctx = factory!();
          engine = createEngine(ctx);
        } catch (error) {
          // No usable audio device: stay silent for good.
          factory = null;
          ctx = null;
          throw error;
        }
        engine.setIntensity(intensity);
        engine.setDanger(danger);
        engine.setVolumes(music, effects);
        engine.setMuted(muted);
        engine.setPaused(paused);
        // iOS starts output only once something is played from a gesture.
        const silent = ctx.createBufferSource();
        silent.buffer = ctx.createBuffer(1, 1, ctx.sampleRate);
        silent.connect(ctx.destination);
        silent.start();
      }
      if (paused) return;
      wake();
      start();
    });
  }

  function play(name: EffectName, opts?: PlayOptions) {
    if (!engine || disposed) return;
    safely(() => {
      if (paused) {
        if (!MENU_SOUNDS.has(name)) return;
        // Wake for the menu sound, then go back to sleep.
        const sound = () => {
          engine?.play(name, opts);
          suspendLater(BLIP_MS);
        };
        clearTimeout(suspendTimer);
        if (running()) sound();
        else void ctx!.resume()?.then(sound, () => {});
        return;
      }
      // Effects for a moment that has passed are dropped, never queued.
      if (running()) engine!.play(name, opts);
      else wake();
    });
  }

  function setDanger(on: boolean) {
    danger = !!on;
    safely(() => engine?.setDanger(danger));
  }

  const onGesture = () => unlock();
  for (const type of GESTURES) target?.addEventListener(type, onGesture, { capture: true, passive: true });

  return {
    unlock,
    play,
    setDanger,
    status() {
      if (!factory || disposed) return 'unavailable';
      if (paused) return 'paused';
      return running() ? 'running' : 'locked';
    },
    setTheme(name) {
      if (name !== null && !Object.prototype.hasOwnProperty.call(THEMES, name)) return;
      theme = name;
      tick();
    },
    setIntensity(value) {
      intensity = clamp01(value);
      safely(() => engine?.setIntensity(intensity));
    },
    handleEvents(events) {
      safely(() => playEvents(events, { play, setDanger }));
    },
    pause() {
      if (paused || disposed) return;
      paused = true;
      safely(() => engine?.setPaused(true));
      if (ctx) suspendLater(SUSPEND_AFTER_MS);
    },
    resume() {
      if (!paused || disposed) return;
      paused = false;
      clearTimeout(suspendTimer);
      safely(() => {
        engine?.setPaused(false);
        wake();
        if (ctx) start();
      });
    },
    setVolumes(volumes) {
      if (volumes.music !== undefined) music = clamp01(volumes.music);
      if (volumes.effects !== undefined) effects = clamp01(volumes.effects);
      safely(() => engine?.setVolumes(music, effects));
    },
    mute(value = true) {
      muted = value;
      safely(() => engine?.setMuted(muted));
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      clearInterval(timer);
      clearTimeout(suspendTimer);
      for (const type of GESTURES) target?.removeEventListener(type, onGesture, { capture: true });
      safely(() => {
        engine?.dispose();
        void ctx?.close()?.catch(() => {});
      });
    },
  };
}
