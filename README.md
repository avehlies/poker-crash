# Poker Crash

Poker Crash is an original browser puzzle game: a tide of sea-glass card tiles
rises from below, and you slide tiles sideways to form poker hands and clear
them before the tide reaches the top.

Status: an Endless game is playable on desktop and phone browsers, with mouse,
touch, keyboard or a controller. The art is simple placeholder shapes in a sea
palette, and there is no sound yet.

## Run

Needs Node 22.12 or newer.

```sh
npm ci
npm run dev        # development server
npm test           # Vitest, including fast-check property tests
npm run typecheck
npm run build      # typecheck, then a production build in dist/
npm run e2e        # Playwright, against a production build on port 4173
```

The browser tests use `/opt/pw-browsers/chromium` when it exists; otherwise run
`npx playwright install chromium` once. Add `?seed=123` to the URL for a
repeatable game. In development, or with `?debug`, `window.__pokerCrash` exposes
the state, tick stepping and a pause for the loop.

## Controls

| Action | Mouse / touch | Keyboard | Controller |
| --- | --- | --- | --- |
| Move the cursor | press a tile | arrows | left stick or D-pad |
| Slide a tile | drag it sideways | A / D | right stick, or X / B |
| Raise the tide | hold Raise | hold Shift or Space | hold RT or RB |
| Pause, resume | Pause button | Esc or P | Start |
| Menus: choose, confirm, back | tap or click | arrows, Enter, Esc | stick or D-pad, A, B |

On-screen prompts follow whichever device was used last. The game pauses when
the tab or window loses focus, or when the controller in use is unplugged.
Controllers with the browser's `standard` mapping are supported; others are read
on a best-effort basis. Some browsers only reveal a controller after a button
on it is pressed.

## Layout

| Path | Contents |
| --- | --- |
| `src/core/` | Pure, deterministic rules (no DOM, clock or `Math.random`) |
| `src/input/` | Pure cursor, slide, drag, stick and controller logic, plus pointer events |
| `src/render/` | PixiJS board: tile art, layout, tweening between ticks |
| `src/ui/` | HTML overlay: menus, HUD, styles |
| `src/app/` | Fixed 60 Hz loop, one game session with its replay, best score, wiring |
| `tests/core/`, `tests/input/` | Vitest unit and property tests |
| `tests/e2e/` | Playwright browser tests |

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
