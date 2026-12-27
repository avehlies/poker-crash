/** Endless level themes, in the order they appear. */

/** `nightHarbor` is a setting for puzzles only: no Endless level or Daily Tide uses it. */
export type ThemeId = 'lowTide' | 'kelpMarket' | 'stormDrain' | 'iceShelf' | 'nightHarbor';
export type Twist = 'none' | 'kelp' | 'surge' | 'ice';

export interface Theme {
  id: ThemeId;
  name: string;
  description: string;
  twist: Twist;
  firstLevel: number;
  /** Infinity for the last theme. */
  lastLevel: number;
}

export const THEMES: readonly Theme[] = [
  {
    id: 'lowTide',
    name: 'Low Tide',
    description: 'Calm shallows and warm sand, a gentle place to find your hands.',
    twist: 'none',
    firstLevel: 1,
    lastLevel: 3,
  },
  {
    id: 'kelpMarket',
    name: 'Kelp Market',
    description: 'Busy stalls under the waves, where kelp tangles around the tiles.',
    twist: 'kelp',
    firstLevel: 4,
    lastLevel: 6,
  },
  {
    id: 'stormDrain',
    name: 'Storm Drain',
    description: 'Rain thunders overhead and sudden surges push the tide up.',
    twist: 'surge',
    firstLevel: 7,
    lastLevel: 9,
  },
  {
    id: 'iceShelf',
    name: 'Ice Shelf',
    description: 'Still, cold water where tiles freeze over.',
    twist: 'ice',
    firstLevel: 10,
    lastLevel: Infinity,
  },
];

/** Levels below 1 count as level 1. */
export function themeForLevel(level: number): Theme {
  return THEMES.find((theme) => level <= theme.lastLevel) ?? THEMES[THEMES.length - 1]!;
}
