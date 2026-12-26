const BEST_KEY = 'pokerCrash.best';

/** Storage can be missing or throw (privacy modes), so best score is best effort. */
export function loadBest(): number {
  try {
    const value = Number(localStorage.getItem(BEST_KEY));
    return Number.isFinite(value) && value > 0 ? value : 0;
  } catch {
    return 0;
  }
}

export function saveBest(score: number): void {
  try {
    localStorage.setItem(BEST_KEY, String(score));
  } catch {
    // The score simply is not kept.
  }
}

/** A fresh random seed per game, unless the URL pins one with ?seed=N. */
export function newSeed(search: string = location.search): number {
  const fixed = new URLSearchParams(search).get('seed');
  if (fixed !== null && /^\d+$/.test(fixed)) return Number(fixed) >>> 0;
  return crypto.getRandomValues(new Uint32Array(1))[0] as number;
}
