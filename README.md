# Poker Crash

Poker Crash is an original browser puzzle game: a tide of sea-glass card tiles
rises from below, and you slide tiles sideways to form poker hands and clear
them before the tide reaches the top.

Status: the game rules (`src/core`) are implemented and tested. The page is a
placeholder; the playable UI comes next.

## Run

Needs Node 22.12 or newer.

```sh
npm ci
npm run dev        # development server
npm test           # Vitest, including fast-check property tests
npm run typecheck
npm run build      # typecheck, then a production build in dist/
```

## Layout

| Path | Contents |
| --- | --- |
| `src/core/` | Pure, deterministic rules (no DOM, clock or `Math.random`) |
| `src/main.ts`, `index.html` | Browser entry point |
| `tests/core/` | Unit and property tests |

Core files: `config` (all numbers), `types`, `rng`, `hands` (detection), `deal`
(incoming rows), `scoring`, `game` (`createGame`, `step`), `replay`.

```ts
const state = createGame(seed);
const events = step(state, [{ type: 'move', col: 2, row: 0, dir: 1 }]); // one tick
```

## Rules

The game runs at 60 ticks per second on a board 6 columns wide (configurable)
and 12 rows tall. Tiles have a rank (10, J, Q, K, A) and one of four suits.

**Moving.** Move a tile one cell left or right: it swaps with its neighbour or
slides into a gap (4 ticks). Sliding, falling and locked tiles cannot be moved.
An unsupported tile hangs for 6 ticks, and can still be moved then, before
falling a row every 2 ticks.

**Hands** are contiguous lines of resting tiles, across or up:

| Hand | Cells | Points |
| --- | --- | --- |
| Three / four / five or more of a rank | 3 / 4 / 5+ | 100 / 400 / 1000 |
| Flush (one suit) | 4+ | 200, plus 100 per extra tile |
| Full house (grouped, such as KKKQQ) | 5 | 500 |
| Straight (10 to A, in order, either way) | 5 | 1500 |
| Royal flush (straight in one suit) | 5 | 10000 |

A hand lying wholly inside a more valuable hand on the same line does not score.
A tile can count in a row hand and a column hand at once.

**Clearing and chains.** Matched tiles lock for 40 ticks, then vanish. If tiles
that fall because of a clear complete another hand, the chain number goes up and
those hands score times the chain number.

**Tide.** A new row, previewed below the board, rises every 8 seconds at level 1,
6% faster each level (at best every 1.5 seconds). A level is 30 cleared tiles.
New rows are dealt without ready-made hands, and the previewed tiles never change.
The tide waits while tiles are locked. Hold raise to hurry it.

**Losing.** A resting tile in the top row starts a 2 second countdown, paused
while tiles are locked. Empty the top row before it ends, or the game is over.
