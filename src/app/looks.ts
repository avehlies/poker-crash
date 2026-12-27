/** Looks earned by playing: glass for the tiles and outfits for Pim. Pure. */
import type { GlassId } from '../render/palette';
import type { OutfitId } from '../ui/pim';
import { BEST_HANDS, type BestHand } from './bestHand';
import { streaks } from './daily';
import type { Progress } from './save';

interface Look<Id extends string> {
  id: Id;
  name: string;
  /** How it is earned, as the player reads it. */
  rule: string;
  /** How far along a counted rule is. */
  soFar?: (progress: Progress) => string;
  earned: (progress: Progress) => boolean;
}

// Set from tools/balance/unlocks.ts: about what a newcomer's better Sprint and a
// casual player's middling Endless reach there.
const SPRINT_GOAL = 8000;
const ENDLESS_GOAL = 15000;
const PUZZLE_GOAL = 10;

const chainOf = (p: Progress) => Math.max(p.bestChain, 1, ...Object.values(p.daily).map((r) => r.chain));
const handAtLeast = (p: Progress, hand: BestHand) =>
  [p.bestHand, ...Object.values(p.daily).map((r) => r.hand)].some(
    (h) => !!h && BEST_HANDS.indexOf(h) >= BEST_HANDS.indexOf(hand),
  );
/** The longest streak ever does not depend on which day it is. */
const longestStreak = (p: Progress) => streaks(p.daily, 0).longest;

export const GLASS_LOOKS: readonly Look<GlassId>[] = [
  { id: 'shore', name: 'Shore glass', rule: 'Yours from the start', earned: () => true },
  { id: 'sunset', name: 'Sunset', rule: 'Finish a Daily Tide', earned: (p) => Object.keys(p.daily).length > 0 },
  { id: 'coralReef', name: 'Coral reef', rule: `Solve ${PUZZLE_GOAL} puzzles`, earned: (p) => p.solved.length >= PUZZLE_GOAL, soFar: (p) => `${p.solved.length} so far` },
  { id: 'deepWater', name: 'Deep water', rule: 'Score 8,000 in Sprint', earned: (p) => p.bestSprint >= SPRINT_GOAL, soFar: (p) => `best ${p.bestSprint.toLocaleString('en-US')}` },
  { id: 'moonstone', name: 'Moonstone', rule: 'Score 15,000 in Endless', earned: (p) => p.bestEndless >= ENDLESS_GOAL, soFar: (p) => `best ${p.bestEndless.toLocaleString('en-US')}` },
];

export const OUTFIT_LOOKS: readonly Look<OutfitId>[] = [
  { id: 'oilskin', name: 'Oilskin', rule: 'Yours from the start', earned: () => true },
  { id: 'harbor', name: 'Harbor scarf', rule: 'Finish Learn', earned: (p) => p.tutorialDone },
  { id: 'diver', name: 'Diver', rule: 'Make a 3-chain', earned: (p) => chainOf(p) >= 3 },
  { id: 'frost', name: 'Snow cap', rule: 'Make a straight', earned: (p) => handAtLeast(p, 'straight') },
  { id: 'captain', name: 'Captain', rule: '3-day Daily Tide streak', earned: (p) => longestStreak(p) >= 3, soFar: (p) => `best ${longestStreak(p)}` },
];

/** The names of everything earned, to tell what a game has just added. */
export const earnedLooks = (progress: Progress): string[] =>
  [...GLASS_LOOKS, ...OUTFIT_LOOKS].filter((look) => look.earned(progress)).map((look) => look.name);

/** What a locked card says: the rule, and how close a counted one is. */
export const ruleText = <Id extends string>({ rule, soFar }: Look<Id>, progress: Progress) =>
  soFar ? `${rule} (${soFar(progress)})` : rule;

/** The chosen look if it has been earned, else the first. */
export const worn = <Id extends string>(looks: readonly Look<Id>[], chosen: Id, progress: Progress): Id =>
  looks.find((look) => look.id === chosen && look.earned(progress))?.id ?? looks[0]!.id;
