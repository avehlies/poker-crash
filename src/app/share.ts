/** Share text and challenge links. No server: the link carries everything. */
import { BEST_HAND_NAMES, type BestHand } from './bestHand';

/** The first part of a link: links made under other rules are not playable. */
const VERSION = 1;

export type Challenge =
  | { mode: 'daily'; day: number; score: number }
  | { mode: 'sprint' | 'endless'; seed: number; score: number };

/** A link to `challenge` on the page at `base`, whose query and hash are dropped. */
export function challengeUrl(base: string, challenge: Challenge): string {
  const id = challenge.mode === 'daily' ? challenge.day : challenge.seed;
  return `${base.split(/[?#]/)[0]}?c=${VERSION}-${challenge.mode}-${id}-${challenge.score}`;
}

/** Null without a challenge; 'unknown' for a malformed one or another version. */
export function readChallenge(search: string): Challenge | 'unknown' | null {
  const text = new URLSearchParams(search).get('c');
  if (text === null) return null;
  const match = /^(\d+)-(daily|sprint|endless)-(\d{1,10})-(\d{1,9})$/.exec(text);
  if (!match || match[1] !== String(VERSION)) return 'unknown';
  const mode = match[2] as Challenge['mode'];
  const id = Number(match[3]);
  const score = Number(match[4]);
  if (mode === 'daily') return id >= 1 && id <= 100_000 ? { mode, day: id, score } : 'unknown';
  return id <= 0xffffffff ? { mode, seed: id, score } : 'unknown';
}

export const formatScore = (score: number) => score.toLocaleString('en-US');

const TITLES = { sprint: 'Sprint', endless: 'Endless' } as const;

export const challengeName = (challenge: Challenge) =>
  challenge.mode === 'daily' ? `Daily Tide #${challenge.day}` : TITLES[challenge.mode];

/** A query string with the challenge taken out and the rest as it was. */
export function withoutChallenge(search: string): string {
  const rest = search.slice(1).split('&').filter((part) => part && !new URLSearchParams(part).has('c'));
  return rest.length > 0 ? `?${rest.join('&')}` : '';
}

export function shareText(
  challenge: Challenge,
  { hand, chain, practice }: { hand: BestHand | null; chain: number; practice?: boolean },
  url: string,
): string {
  const daily = challenge.mode === 'daily';
  const result = [`🌊 ${formatScore(challenge.score)}${practice ? ' in practice' : ''}`];
  if (hand) result.push(`best hand: ${BEST_HAND_NAMES[hand]}`);
  if (chain >= 2) result.push(`${chain}-chain`);
  return [
    `Poker Crash · ${challengeName(challenge)}`,
    result.join(' · '),
    `${daily ? '' : 'Same tiles, your turn. '}Can you beat it? ${url}`,
  ].join('\n');
}
