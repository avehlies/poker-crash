/** What the client posts to the score intake. It sends no score: the server replays the inputs. */
import type { Replay } from '../core';
import { dailyConfig } from './daily';
import type { DailyInputs } from './dailyReplay';

export const SCORE_VERSION = 1;

export interface ScoreSubmission extends DailyInputs {
  v: typeof SCORE_VERSION;
  day: number;
}

/** `replay` is that of a whole session begun with dailySeed(day) and dailyConfig(day). */
export function scoreSubmission(day: number, { ticks, commands }: Pick<Replay, 'ticks' | 'commands'>) {
  const { timeLimit } = dailyConfig(day);
  // The game ignores commands once time is up.
  const counted = commands.filter((entry) => entry.tick < timeLimit);
  return { v: SCORE_VERSION, day, ticks, commands: counted } satisfies ScoreSubmission;
}
