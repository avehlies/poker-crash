/** What the client posts to the score intake. It sends no score: the server replays the inputs. */
import type { Replay } from '../core';
import { dailyConfig } from './daily';
import type { DailyInputs } from './dailyReplay';

export const SCORE_VERSION = 1;

export interface ScoreSubmission extends DailyInputs {
  v: typeof SCORE_VERSION;
  day: number;
  /** A nickname id. */
  name: number;
}

/** `replay` is that of a whole session begun with dailySeed(day) and dailyConfig(). */
export function scoreSubmission(day: number, name: number, { ticks, commands }: Pick<Replay, 'ticks' | 'commands'>) {
  const { timeLimit } = dailyConfig();
  // The game ignores commands once time is up.
  const counted = commands.filter((entry) => entry.tick < timeLimit);
  return { v: SCORE_VERSION, day, name, ticks, commands: counted } satisfies ScoreSubmission;
}
