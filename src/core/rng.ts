/** Mulberry32. The whole generator state is one uint32 kept in the game state. */
export function nextRandom(holder: { rng: number }): number {
  holder.rng = (holder.rng + 0x6d2b79f5) >>> 0;
  let t = holder.rng;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return (t ^ (t >>> 14)) >>> 0;
}

/** Integer in [0, bound). The modulo bias is negligible for the small bounds used here. */
export function randomInt(holder: { rng: number }, bound: number): number {
  return nextRandom(holder) % bound;
}
