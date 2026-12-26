/** Share text and challenge links. No server: a challenge link carries everything. */
import { BEST_HAND_NAMES, type BestHand } from './bestHand';

/** Where the Daily Tide's shared text points: everyone gets the day's tiles there. */
export const SITE_URL = 'https://pokercrash.com';
/** The first part of a link: links made under other rules are not playable. */
const VERSION = 1;

export type Challenge = { mode: 'sprint' | 'endless'; seed: number; score: number };

/** A finished run, as it is shared. */
export type Shared = Challenge | { mode: 'daily'; day: number; score: number };

/** A link to `challenge` on the page at `base`, whose query and hash are dropped. */
export function challengeUrl(base: string, { mode, seed, score }: Challenge): string {
  return `${base.split(/[?#]/)[0]}?c=${VERSION}-${mode}-${seed}-${score}`;
}

/** Null without a challenge; 'unknown' for a malformed one or another version. */
export function readChallenge(search: string): Challenge | 'unknown' | null {
  const text = new URLSearchParams(search).get('c');
  if (text === null) return null;
  const match = /^(\d+)-(sprint|endless)-(\d{1,10})-(\d{1,9})$/.exec(text);
  if (!match || match[1] !== String(VERSION)) return 'unknown';
  const seed = Number(match[3]);
  return seed <= 0xffffffff ? { mode: match[2] as Challenge['mode'], seed, score: Number(match[4]) } : 'unknown';
}

export const formatScore = (score: number) => score.toLocaleString('en-US');

export const MODE_NAMES = { sprint: 'Sprint', endless: 'Endless' } as const;

/** A query string with the challenge taken out and the rest as it was. */
export function withoutChallenge(search: string): string {
  const rest = search.slice(1).split('&').filter((part) => part && !new URLSearchParams(part).has('c'));
  return rest.length > 0 ? `?${rest.join('&')}` : '';
}

/** A run is shown as this many equal stretches: half a minute each in a tide of three. */
export const STRETCHES = 6;

/** The creature for a stretch, by the least points that earn it, biggest first. */
const CREATURES = [
  [5000, '🐳'],
  [2500, '🐬'],
  [1000, '🐟'],
  [1, '🐚'],
  [0, '💧'],
] as const;

/** `stretches` holds the points of each one survived: fewer than all means the tide won in the next. */
export function stretchLine(stretches: readonly number[]): string {
  const line = stretches.map((points) => CREATURES.find(([least]) => points >= least)![1]).join('');
  return stretches.length < STRETCHES ? `${line}🏖️` : line;
}

export interface ShareDetails {
  hand: BestHand | null;
  chain: number;
  stretches?: readonly number[];
  /** Days in a row; only for today's tide. */
  streak?: number;
}

/** Plain text, for SMS and chat: no markdown, and the whole link on the last line. `base` is the page's address. */
export function shareText(run: Shared, { hand, chain, stretches, streak = 0 }: ShareDetails, base: string): string {
  const result = [`${formatScore(run.score)} points`];
  if (hand) result.push(BEST_HAND_NAMES[hand]);
  if (chain >= 2) result.push(`${chain}-chain`);
  if (streak >= 2) result.push(`${streak}-day streak`);
  return [
    `Poker Crash 🌊 ${run.mode === 'daily' ? `Daily Tide #${run.day}` : MODE_NAMES[run.mode]}`,
    ...(stretches && run.mode !== 'endless' ? [stretchLine(stretches)] : []),
    result.join(' · '),
    run.mode === 'daily' ? `Can you beat it? ${SITE_URL}` : `Same tiles, your turn. Can you beat it? ${challengeUrl(base, run)}`,
  ].join('\n');
}
