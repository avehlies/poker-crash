/** One colour per rank (10, J, Q, K, A), stepping in lightness as well as hue. */
export const RANK_STYLES = [
  { fill: '#2b3f99', ink: '#ffffff' }, // 10: deep indigo
  { fill: '#b03a78', ink: '#ffffff' }, // J: plum
  { fill: '#27a57c', ink: '#04211a' }, // Q: sea green
  { fill: '#ff9d4d', ink: '#361500' }, // K: coral
  { fill: '#f8efb4', ink: '#33300a' }, // A: pale sand
] as const;

export const RANK_NAMES = ['10', 'J', 'Q', 'K', 'A'] as const;
export const SUIT_NAMES = ['spades', 'hearts', 'diamonds', 'clubs'] as const;

export const SEA = {
  deep: 0x07222e,
  board: 0x0b3142,
  cell: 0x0e3a4d,
  foam: 0xd9f4ef,
  water: 0x0a5a70,
  danger: 0xe0523f,
} as const;
