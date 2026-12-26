/** One colour per rank (10, J, Q, K, A), stepping in lightness as well as hue. */
export const RANK_STYLES = [
  { fill: '#2a3b8f', deep: '#1b2866', ink: '#ffffff' }, // 10: deep indigo
  { fill: '#932a62', ink: '#ffffff', deep: '#681844' }, // J: plum
  { fill: '#52c29e', ink: '#03201a', deep: '#2c9273' }, // Q: sea green
  { fill: '#ff9f62', ink: '#331300', deep: '#e3723a' }, // K: coral
  { fill: '#f8edb6', ink: '#2e2a08', deep: '#dccb80' }, // A: pale sand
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
