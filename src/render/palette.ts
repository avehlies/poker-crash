/**
 * One color per rank (10, J, Q, K, A), stepping in lightness as well as hue.
 * `fill` is the body of the glass, `light` its top, `shade` its lower face, `deep`
 * its side wall and `glow` the light pooled inside. `flat` is for high contrast.
 */
export const RANK_STYLES = [
  // 10: cobalt indigo
  { fill: '#263cae', light: '#5572dd', shade: '#1f2f92', deep: '#111b5c', glow: '#62a8ffcc', ink: '#ffffff', flat: '#2a3b8f' },
  // J: magenta plum
  { fill: '#b82e80', light: '#e065a8', shade: '#9b1d6c', deep: '#5e0f45', glow: '#ff7cc8b0', ink: '#ffffff', flat: '#932a62' },
  // Q: sea green
  { fill: '#0fa083', light: '#4ccdac', shade: '#098a71', deep: '#055a4a', glow: '#a5ffd8cc', ink: '#02241c', flat: '#52c29e' },
  // K: coral orange
  { fill: '#ff9350', light: '#ffbc88', shade: '#f87838', deep: '#ad3d16', glow: '#ffd27acc', ink: '#3a1100', flat: '#ff9f62' },
  // A: golden sand
  { fill: '#ffd655', light: '#ffeb9e', shade: '#f4bf38', deep: '#a97a15', glow: '#fffbd0e0', ink: '#3b2600', flat: '#f8edb6' },
] as const;

export const RANK_NAMES = ['10', 'J', 'Q', 'K', 'A'] as const;
export const SUIT_NAMES = ['spades', 'hearts', 'diamonds', 'clubs'] as const;

export const SEA = {
  deep: 0x07222e,
  board: 0x0a2b3b,
  cell: 0x124054,
  foam: 0xe9fbf6,
  water: 0x0a5a70,
  slowWater: 0x3a62b8,
  danger: 0xe0523f,
} as const;
