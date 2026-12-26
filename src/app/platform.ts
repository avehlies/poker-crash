/** A fresh random seed per game, unless the URL pins one with ?seed=N. */
export function newSeed(search: string = location.search): number {
  const fixed = new URLSearchParams(search).get('seed');
  if (fixed !== null && /^\d+$/.test(fixed)) return Number(fixed) >>> 0;
  return crypto.getRandomValues(new Uint32Array(1))[0] as number;
}
