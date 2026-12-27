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

export interface RankStyle {
  fill: string;
  light: string;
  shade: string;
  deep: string;
  /** With alpha, as #rrggbbaa. */
  glow: string;
  ink: string;
  flat: string;
}

/** Glass to play with, one unlocked at a time. High contrast tiles keep the plain shore colors. */
export const GLASS = {
  shore: RANK_STYLES,
  sunset: [
    { fill: '#4b2591', light: '#7d55cc', shade: '#3b1b76', deep: '#22104a', glow: '#c09bffcc', ink: '#ffffff', flat: '#44247f' },
    { fill: '#bd2448', light: '#e65573', shade: '#a11637', deep: '#630a20', glow: '#ff8fa3b0', ink: '#ffffff', flat: '#99213c' },
    { fill: '#e06a10', light: '#ff9a47', shade: '#c85a08', deep: '#7c3502', glow: '#ffc266cc', ink: '#2e1200', flat: '#f08a2c' },
    { fill: '#ff86a8', light: '#ffb4c8', shade: '#f56b91', deep: '#a82d52', glow: '#ffd0ddcc', ink: '#43061b', flat: '#ff9ab4' },
    { fill: '#ffe58a', light: '#fff3c0', shade: '#f8d25e', deep: '#a8861f', glow: '#fffbe0e0', ink: '#3b2600', flat: '#fbeeb4' },
  ],
  deepWater: [
    { fill: '#123a68', light: '#2f68a6', shade: '#0d2c52', deep: '#061832', glow: '#4f9be8cc', ink: '#ffffff', flat: '#173a63' },
    { fill: '#6a3aa8', light: '#9668d2', shade: '#56298e', deep: '#321459', glow: '#c29cffb0', ink: '#ffffff', flat: '#593590' },
    { fill: '#1289b0', light: '#47b8d8', shade: '#0c7494', deep: '#054a61', glow: '#9fefffcc', ink: '#01202b', flat: '#43a9c6' },
    { fill: '#7ed7a2', light: '#b0ecc6', shade: '#63c48a', deep: '#2c7a4f', glow: '#d6ffe6cc', ink: '#06301a', flat: '#92dcb0' },
    { fill: '#d5efff', light: '#f2fbff', shade: '#b9e0f8', deep: '#5f93b5', glow: '#ffffffe0', ink: '#0c2c45', flat: '#e4f4ff' },
  ],
  coralReef: [
    { fill: '#0b5560', light: '#22858f', shade: '#06434c', deep: '#02272d', glow: '#58d8d8cc', ink: '#ffffff', flat: '#115660' },
    { fill: '#a81c86', light: '#d64fb4', shade: '#8e106f', deep: '#560642', glow: '#ff86dcb0', ink: '#ffffff', flat: '#8a2270' },
    { fill: '#72ac22', light: '#9ed450', shade: '#5e9316', deep: '#385a08', glow: '#e1ff9ecc', ink: '#152400', flat: '#8cbd47' },
    { fill: '#ff7a78', light: '#ffaaa4', shade: '#f55f60', deep: '#aa2a2f', glow: '#ffc3b0cc', ink: '#400507', flat: '#ff908c' },
    { fill: '#fff09a', light: '#fff8cc', shade: '#f9e06c', deep: '#a89228', glow: '#fffde8e0', ink: '#3a2e00', flat: '#fdf5c0' },
  ],
  moonstone: [
    { fill: '#333c6b', light: '#5b669c', shade: '#272e56', deep: '#141833', glow: '#9fb0ffb0', ink: '#ffffff', flat: '#343c66' },
    { fill: '#84456f', light: '#b26f9b', shade: '#6e355b', deep: '#421c36', glow: '#ffb6e2a0', ink: '#ffffff', flat: '#703f60' },
    { fill: '#5a9483', light: '#86bcab', shade: '#477d6d', deep: '#274b41', glow: '#cdfbe9b0', ink: '#03211a', flat: '#74a797' },
    { fill: '#dc9a86', light: '#f0bfae', shade: '#cb826e', deep: '#854a3a', glow: '#ffd9c8c0', ink: '#35120a', flat: '#e2ab9a' },
    { fill: '#ece6c6', light: '#fbf8e6', shade: '#dbd3ac', deep: '#8a8258', glow: '#ffffffe0', ink: '#332c10', flat: '#f1edd6' },
  ],
} satisfies Record<string, readonly RankStyle[]>;
export type GlassId = keyof typeof GLASS;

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
