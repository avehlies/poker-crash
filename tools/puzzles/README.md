# Puzzle tools

Run from the repository root (Node 22.18 or newer; no extra dependencies):

```sh
# Regenerate src/levels/puzzles.ts (about 2.5 minutes, deterministic).
node --import ./tools/puzzles/register.mjs tools/puzzles/generate.ts
# Print only some slots while tuning. Add STATS=1 for progress.
node --import ./tools/puzzles/register.mjs tools/puzzles/generate.ts --only 26,30
# Compare the fast simulator with the real core on 20,000 random moves.
node --import ./tools/puzzles/register.mjs tools/puzzles/check.ts
```

`--only` results can differ from the full run, because each slot also avoids the
patterns and silhouettes of the slots before it.

| File | Contents |
| --- | --- |
| `sim.ts` | Fast at-rest simulator and exhaustive breadth-first solver |
| `generate.ts` | Slots, seeded generator, candidate scoring, file writer |
| `analyze.ts` | Hands, chains and tempting wrong moves, read from the real core |
| `differential.ts`, `check.ts` | Simulator versus core |
| `register.mjs` | Lets Node resolve the extensionless imports in `src/` |

The faked puzzle mode lives only in `tests/levels/puzzleHarness.ts`.

`moveLimit` is the true minimum for moves made while the board is at rest. The
solver does not try moves made while tiles are still falling or locked. If the
core's rules change, rerun `npm test` and regenerate if a solution fails.
