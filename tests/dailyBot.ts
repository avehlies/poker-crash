/** Plays Daily Tide through a real session with seeded, half-sensible inputs. */
import { dailyConfig, dailySeed } from '../src/app/daily';
import { createSession } from '../src/app/session';
import { findHands, randomInt, type GameState, type Position } from '../src/core';

/** A swap of neighbors that would make a hand now. */
function handMove({ board, config: { columns, rows } }: GameState): { at: Position; dir: -1 | 1 } | null {
  const settled = board.map((tile) => (tile?.phase === 'settled' ? tile : null));
  for (let i = 0; i < settled.length; i++) {
    if (i % columns === columns - 1 || !settled[i]) continue;
    const swapped = [...settled];
    [swapped[i], swapped[i + 1]] = [swapped[i + 1] ?? null, swapped[i] ?? null];
    if (findHands(swapped, columns, rows).length > 0) {
      return { at: { col: i % columns, row: Math.floor(i / columns) }, dir: 1 };
    }
  }
  return null;
}

export function playDaily(day: number, noise: number, raise: (tick: number) => boolean = () => false) {
  const config = dailyConfig(day);
  const session = createSession({ seed: dailySeed(day), config });
  const random = { rng: noise };
  const { columns, rows } = config;
  while (!session.state.over) {
    const { state } = session;
    if (state.tick % 12 === 0) {
      const found = handMove(state);
      let top = state.board.length - 1;
      while (top > 0 && !state.board[top]) top--;
      if (found) {
        session.select(found.at);
        session.slideSelected(found.dir);
      } else if (randomInt(random, 3) === 0) {
        session.select({ col: randomInt(random, columns), row: randomInt(random, rows / 2) });
        session.slideSelected(randomInt(random, 2) ? 1 : -1);
      } else {
        // Knock the highest tile about, which levels the stack.
        session.select({ col: top % columns, row: Math.floor(top / columns) });
        session.slideSelected(randomInt(random, 2) ? 1 : -1);
      }
      if (state.swell >= config.crashCost || (state.danger !== null && state.swell >= config.crashCost)) {
        session.swell('crash');
      } else if (state.danger !== null) {
        session.swell('slow');
        session.swell('break', { col: top % columns, row: Math.floor(top / columns) });
      }
    }
    session.tick(raise(state.tick));
  }
  return session;
}
