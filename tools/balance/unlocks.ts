/**
 * What scores different players reach, to set the targets in src/app/looks.ts.
 * The players are crude: they differ only in how often they act and how often
 * they see a hand one swap away, and none of them plans a chain.
 *
 *   node --import ./tools/puzzles/register.mjs tools/balance/unlocks.ts
 */
import { createSession } from '../../src/app/session';
import { createConfig, findHands, randomInt, type GameState, type Position } from '../../src/core';
import { themeForLevel, THEMES } from '../../src/levels/themes';

const PLAYERS = [
  { name: 'new', every: 90, sees: 35 },
  { name: 'casual', every: 45, sees: 65 },
  { name: 'practiced', every: 24, sees: 85 },
  { name: 'sharp', every: 12, sees: 100 },
];
const RUNS = 60;
/** Half an hour: longer Endless runs are cut off. */
const MOST_TICKS = 30 * 60 * 60;

function handMove({ board, config: { columns, rows } }: GameState): { at: Position; dir: -1 | 1 } | null {
  const settled = board.map((tile) => (tile?.phase === 'settled' ? tile : null));
  for (let i = 0; i < settled.length; i++) {
    if (i % columns === columns - 1 || !settled[i]) continue;
    const swapped = [...settled];
    [swapped[i], swapped[i + 1]] = [swapped[i + 1] ?? null, swapped[i] ?? null];
    if (findHands(swapped, columns, rows).length > 0) return { at: { col: i % columns, row: Math.floor(i / columns) }, dir: 1 };
  }
  return null;
}

function play(mode: 'sprint' | 'endless', seed: number, { every, sees }: (typeof PLAYERS)[number]) {
  const twists = Array.from({ length: THEMES.at(-1)!.firstLevel }, (_, i) => themeForLevel(i + 1).twist);
  const config = createConfig({ sharedRows: true, ...(mode === 'endless' ? { twistByLevel: twists } : { mode }) });
  const session = createSession({ seed, config });
  const random = { rng: seed ^ 0x5eed };
  const { columns } = config;
  while (!session.state.over && session.state.tick < MOST_TICKS) {
    const { state } = session;
    if (state.tick % every === 0) {
      let top = state.board.length - 1;
      while (top > 0 && !state.board[top]) top--;
      const found = randomInt(random, 100) < sees ? handMove(state) : null;
      if (found) {
        session.select(found.at);
        session.slideSelected(found.dir);
      } else {
        // Knock the highest tile about, which levels the stack.
        session.select({ col: top % columns, row: Math.floor(top / columns) });
        session.slideSelected(randomInt(random, 2) ? 1 : -1);
      }
      if (state.swell >= config.crashCost) session.swell('crash');
      else if (state.danger !== null) {
        session.swell('slow');
        session.swell('break', { col: top % columns, row: Math.floor(top / columns) });
      }
    }
    session.tick(false);
  }
  return { score: session.state.score, chain: session.bestChain, hand: session.bestHand };
}

for (const mode of ['sprint', 'endless'] as const) {
  for (const player of PLAYERS) {
    const runs = Array.from({ length: RUNS }, (_, i) => play(mode, 1000 + i, player));
    const scores = runs.map((r) => r.score).sort((a, b) => a - b);
    const at = (q: number) => scores[Math.floor(q * (scores.length - 1))];
    const share = (test: (r: (typeof runs)[number]) => boolean) => `${Math.round((100 * runs.filter(test).length) / RUNS)}%`;
    console.log(
      mode.padEnd(8), player.name.padEnd(10), `median ${at(0.5)} 75th ${at(0.75)} 90th ${at(0.9)}`,
      `3-chain ${share((r) => r.chain >= 3)}`,
      `straight+ ${share((r) => ['straight', 'royalFlush'].includes(r.hand ?? ''))}`,
    );
  }
}
