/** The words of a friend's challenge. Pure. */
import type { PimMood } from '../ui/pim';
import type { ChallengeView } from '../ui/ui';
import { challengeName, formatScore, type Challenge } from './share';

/** A day ahead is a friend further east; more than that is not a real link. */
export const tooFarAhead = (challenge: Challenge, today: number) => challenge.mode === 'daily' && challenge.day > today + 1;

/** `played`, `waiting` and `notice` (about posting) are about the challenge's Daily Tide. */
export function challengeView(challenge: Challenge, played: boolean, waiting: boolean, notice = ''): ChallengeView {
  return {
    what: challengeName(challenge),
    target: formatScore(challenge.score),
    rule: challenge.mode === 'endless' ? 'Same tiles, same tide.' : 'Same tiles, same tide. Three minutes.',
    note: played ? 'You’ve played this one, so this run is practice.' : '',
    notice: played ? '' : notice,
    play: waiting && !played ? 'Resume your run' : 'Take it on',
  };
}

export interface Outcome {
  beaten: boolean;
  title: string;
  mood: PimMood;
  line: string;
}

/** Who won; `title` is the run's usual one, kept after a clear loss. */
export function outcome(score: number, target: number, title: string): Outcome {
  if (score > target) {
    const line = `${formatScore(score - target)} ahead. Let your friend know.`;
    return { beaten: true, title: 'You beat it!', mood: 'amazed', line };
  }
  if (score === target) {
    return { beaten: false, title: 'Dead level.', mood: 'pleased', line: 'Point for point. One more go settles it.' };
  }
  const gap = target - score;
  return {
    beaten: false,
    title: gap * 10 <= target ? 'So close' : title,
    mood: 'defeated',
    line: `${formatScore(gap)} short. The tide will be back.`,
  };
}
