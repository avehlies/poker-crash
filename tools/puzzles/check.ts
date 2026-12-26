/**
 * Differential check of sim.ts against the real core on random boards and moves.
 * Run: node --import ./tools/puzzles/register.mjs tools/puzzles/check.ts
 */
import { differential } from './differential';

console.log(`agreed on ${differential(1, 20000)} moves`);
