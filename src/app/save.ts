/** Settings and progress in one versioned record. Storage may be missing or throw. */

export const SAVE_KEY = 'pokerCrash.save';
export const SAVE_VERSION = 1;
/** The best score as the first release kept it. */
const LEGACY_BEST_KEY = 'pokerCrash.best';

export type MotionSetting = 'system' | 'on' | 'off';

export interface Settings {
  /** 0..100 */
  music: number;
  effects: number;
  muted: boolean;
  /** 'on' means motion is reduced. */
  reducedMotion: MotionSetting;
  highContrast: boolean;
  /** Which hand the on-screen buttons favour. */
  hand: 'right' | 'left';
  vibration: boolean;
}

export interface Progress {
  bestEndless: number;
  bestSprint: number;
  /** Puzzle ids. */
  solved: string[];
  tutorialDone: boolean;
  /** The "turn your phone" note has been closed. */
  rotateDismissed: boolean;
}

export interface Save {
  version: number;
  settings: Settings;
  progress: Progress;
}

export const defaultSettings = (): Settings => ({
  music: 80,
  effects: 90,
  muted: false,
  reducedMotion: 'system',
  highContrast: false,
  hand: 'right',
  vibration: true,
});

export const defaultProgress = (): Progress => ({
  bestEndless: 0,
  bestSprint: 0,
  solved: [],
  tutorialDone: false,
  rotateDismissed: false,
});

const record = (value: unknown): Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
const flag = (value: unknown, fallback: boolean) => (typeof value === 'boolean' ? value : fallback);
const oneOf = <T extends string>(value: unknown, choices: readonly T[], fallback: T) =>
  choices.includes(value as T) ? (value as T) : fallback;
const percent = (value: unknown, fallback: number) =>
  typeof value === 'number' && Number.isFinite(value) ? Math.round(Math.max(0, Math.min(100, value))) : fallback;
const score = (value: unknown) => (typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : 0);

/**
 * Reads whatever was stored, field by field, so that damage to one value costs
 * only that value. `legacyBest` is used when there is no record yet.
 */
export function migrate(stored: string | null, legacyBest: string | null = null): Save {
  let data: Record<string, unknown> = {};
  try {
    data = record(JSON.parse(stored ?? 'null'));
  } catch {
    // Not JSON: start again.
  }
  const s = record(data.settings);
  const p = record(data.progress);
  const d = defaultSettings();
  return {
    version: SAVE_VERSION,
    settings: {
      music: percent(s.music, d.music),
      effects: percent(s.effects, d.effects),
      muted: flag(s.muted, d.muted),
      reducedMotion: oneOf(s.reducedMotion, ['system', 'on', 'off'], d.reducedMotion),
      highContrast: flag(s.highContrast, d.highContrast),
      hand: oneOf(s.hand, ['right', 'left'], d.hand),
      vibration: flag(s.vibration, d.vibration),
    },
    progress: {
      bestEndless: score(p.bestEndless) || (stored === null ? score(Number(legacyBest)) : 0),
      bestSprint: score(p.bestSprint),
      solved: Array.isArray(p.solved) ? [...new Set(p.solved.filter((id): id is string => typeof id === 'string'))] : [],
      tutorialDone: flag(p.tutorialDone, false),
      rotateDismissed: flag(p.rotateDismissed, false),
    },
  };
}

type Store = Pick<Storage, 'getItem' | 'setItem'>;

const browserStore = (): Store | null => {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
};

/** `first` is true when nothing has ever been saved here. */
export function loadSave(store: Store | null = browserStore()): { save: Save; first: boolean } {
  try {
    const stored = store?.getItem(SAVE_KEY) ?? null;
    const legacy = store?.getItem(LEGACY_BEST_KEY) ?? null;
    return { save: migrate(stored, legacy), first: stored === null && legacy === null };
  } catch {
    return { save: migrate(null), first: true };
  }
}

export function writeSave(save: Save, store: Store | null = browserStore()): void {
  try {
    store?.setItem(SAVE_KEY, JSON.stringify(save));
  } catch {
    // Kept for this visit only.
  }
}
