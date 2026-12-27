# Poker Crash

Poker Crash is an original browser puzzle game: a tide of sea-glass card tiles
rises from below, and you slide tiles sideways to form poker hands and clear
them before the tide reaches the top.

Its name, art, characters, puzzles and music are all made for it. It plays on
desktop and phone browsers with mouse, touch, keyboard or a controller, works
offline after the first visit and can be installed.

## Modes

| Mode | What it is |
| --- | --- |
| Endless | Play until the tide wins. Levels 1-3 Low Tide, 4-6 Kelp Market (kelp), 7-9 Storm Drain (surges), 10 on Ice Shelf (ice) |
| Sprint | Three minutes in Low Tide |
| Daily Tide | Three minutes on tiles everyone gets that day, numbered from #1 on 26 December 2026. The first finished run counts; later ones are practice. An unfinished run is kept and resumed. A calendar shows past days; a missed one can be played late, which does not mend a streak. From #5 (30 December) the tide is gentler, and after six seconds without a hand a swap that makes one lights up |
| Puzzles | 42 boards in five groups (Shore, Reef, Deep, Trench, and Harbor in its own night setting) with a move limit, undo, reset and hint. Solved puzzles, the first of each group and the next three unsolved are open. Moves are taken one at a time from a resting board |
| Daily Puzzle | One small board a day, at the head of the puzzles, with a par of three or four moves. Every move counts until it is solved, resets included, and the result shares as a square per move |
| Versus | Two players, each on their own screen, joined by a four-letter room code or an invite link. Big hands, combos and chains drop frozen tiles on the other board; yours cancel theirs first. Both are dealt the same rising rows, nobody can pause, and the last one above the tide wins |
| Learn | Eight short lessons with Pim, with skip and back. A first visit starts with the focus here |

The day changes at local midnight. Sprint and Endless also deal rows that depend
only on the seed.

Settings hold music and effects volume, mute, reduced motion, high-contrast
tiles, left- or right-handed buttons, vibration, graphics, fullscreen and reset
progress. Graphics on auto holds the scenery still, then lowers the resolution,
if play cannot keep up with the display; full never does; battery saver does
both at once and draws 30 frames a second.
They are kept with best scores, daily results and progress in `localStorage`.

## Ghost race

A Sprint or Endless challenge link also carries how the friend's score grew, as
`&p=`. During the run the Best box shows what they had at the same moment: ▲ when
they are ahead, ▼ when you are. Without a challenge, the ghost is your own best run.

## Looks

Five colors of tile glass and five outfits for Pim, chosen under **Looks** on the
title screen. One of each is free; the rest are earned by playing, and each card
says how. They change nothing but how the game looks, and high-contrast tiles keep
their own colors.

## Sharing

Daily results, any played day on the Daily Tide screen, and Sprint and Endless
results can be shared as a few lines of plain text ending in a link, to paste into
a text message or Slack. Phones and tablets with a share sheet have **Share**,
which opens it, and **Copy text**; elsewhere **Share** copies.

```
Poker Crash 🌊 Daily Tide #12
💧🐟🐬🐳🐟🐬
4,200 points · full house · 3-chain · 5-day streak
Can you beat it? https://pokercrash.com
```

The creatures are the run in six half-minute stretches, by the points scored in
each: 💧 none, 🐚 under 1,000, 🐟 from 1,000, 🐬 from 2,500, 🐳 from 5,000. If the
tide won, the line ends in 🏖️ at the stretch where it did. Endless has no such
line, and the streak (two days or more) is only given for today's tide.

A Daily Tide text always ends in `https://pokercrash.com`: everyone there gets
the day's tiles. A Sprint or Endless text ends in a challenge link, the address
the game is served from plus `?c=1-<mode>-<seed>-<score>`, such as
`?c=1-sprint-4242-18450`. Opening it offers the same tiles and the score to beat.

It is all on the honor system: nothing is verified, and the score to beat is
whatever the link says.

## Versus

Each player's board runs on their own device. The game's server
(`services/server`) pairs two players by room code over a websocket, passes
attacks and board pictures between them and says who won; it trusts what the
games tell it. With `VALKEY_URL` set, rooms are kept in Valkey, so any copy of
the server can serve either player and a restart of one loses no match; without
it they are held in memory. A dropped connection has 15 seconds to come back,
and a game that sends nothing for 12 seconds (a hidden tab) loses.

A match sends frozen tiles: two for four of a kind, four for five, one for a
four-card flush and three for five, three for a full house, five for a straight,
twelve for a royal flush, two for each extra hand at once and two more for each
link of a chain, at most 18. A lone three of a kind sends nothing. They drop
after two and a half seconds and thaw when a hand clears beside them.

## Posting to Discord

A build given `VITE_SCORES_URL` (the address of the score service in
`services/intake`) posts the counted, on-time run of each Daily Tide to a Discord
channel in the background, with no name. Nothing in the game mentions it.
Without the variable nothing is sent.

## Run

Needs Node 22.12 or newer.

```sh
npm ci
npm run dev        # development server
npm run build:server && PORT=8081 npm start   # for versus, beside it
npm test           # Vitest, including fast-check property tests
npm run typecheck
npm run build      # typecheck, then a production build in dist/
npm run e2e        # Playwright, against a production build on port 4173
```

The browser tests use `/opt/pw-browsers/chromium` when it exists; otherwise run
`npx playwright install chromium` once. Add `?seed=123` to the URL for a
repeatable game (a challenge link's seed wins over it). In development, or with `?debug`, `window.__pokerCrash` exposes
the state, tick stepping and a pause for the loop.

## Controls

| Action | Mouse / touch | Keyboard | Controller |
| --- | --- | --- | --- |
| Move the cursor | press a tile | arrows | left stick or D-pad |
| Slide a tile | drag it sideways | A / D | right stick, or X / B |
| Raise the tide | hold Raise | hold Shift or Space | hold RT or RB |
| Break a tile | Break, then the tile (Break again cancels) | Q | Y |
| Slow | Slow | W | LB |
| Crash | Crash | E | LT |
| Puzzle undo / hint / reset | buttons | U or Z / H / R | Y / LB / View |
| Tutorial skip, back | buttons | pause menu | View, pause menu |
| Pause, resume | Pause button | Esc or P | Start |
| Menus: choose, confirm, back | tap or click | arrows, Enter, Esc | stick or D-pad, A, B |

In menus left and right also turn a focused slider. On-screen prompts follow
whichever device was used last. The game pauses when the tab or window loses
focus, or when the controller in use is unplugged. Controllers with the
browser's `standard` mapping are supported; others are read on a best-effort
basis. Some browsers only reveal a controller after a button on it is pressed,
and only start sound after a key press or click.

## Static hosting

`npm run build` writes a self-contained site to `dist/`. Copy it to any static
host, at the root or in a folder such as `/poker-crash/`: all paths are
relative. Offline play and installing need HTTPS (or `localhost`). The build
Versus needs the server in `services/server` answering websockets at `ws`
beside the page; everything else works without it. The build
writes `sw.js`, which keeps the built files; a new version is downloaded in the
background and takes over once every tab of the old one has been closed. Serve
`sw.js` and `index.html` without long-lived HTTP caching.

## Hosting with Docker

`compose.yaml` builds one image holding the game and its server, and runs it on
port 8080 with a Valkey beside it:

```sh
docker compose up -d --build
```

Set `POKER_CRASH_PORT` to use another port. To update, `git pull` and run the
same command again.

To put it on the internet with HTTPS, see
[Deploying behind Nginx Proxy Manager](docs/deploy-nginx-proxy-manager.md), or
[Deploying to Amazon EC2](docs/deploy-ec2.md) with Terraform and k3s.

## Layout

| Path | Contents |
| --- | --- |
| `src/core/` | Pure, deterministic rules (no DOM, clock or `Math.random`) |
| `src/input/` | Pure cursor, slide, drag, stick and controller logic, plus pointer events |
| `src/levels/` | Level themes, puzzles and tutorial steps as data |
| `src/audio/` | Synthesised music and effects |
| `src/render/` | PixiJS board: tile art, layout, tweening between ticks |
| `src/ui/` | HTML overlay: menus, HUD, styles |
| `src/app/` | Fixed 60 Hz loop, sessions and replays, saves, unlocks, tutorial judging, offline and wake lock, wiring |
| `services/` | The server for the site and versus matches, and the Daily Tide score intake |
| `tools/` | Puzzle generator and the service worker build plugin |
| `terraform/bootstrap/` | One-time Terraform for the state bucket |
| `terraform/aws/` | Terraform for the EC2 server, ECR and Cloudflare |
| `deploy/k3s/` | Kubernetes manifests and the script that applies them on the server |
| `tests/` | Vitest unit and property tests |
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

**Tide.** A new row, previewed below the board, rises every 6 seconds at level 1,
20% faster each level (down to a tenth of a second). A level is 30 tiles cleared
by hands. New rows are dealt without ready-made hands, and the previewed tiles
never change. The tide waits while tiles are locked. Hold raise to hurry it. It
can be switched off (`tide: false`): no rows, preview, raising or danger.

**Losing.** A resting tile in the top row starts a 2 second countdown, paused
while tiles are locked. Empty the top row before it ends, or the game is over.

**Swell.** A meter from 0 to 1000 gains 8 per tile cleared by a hand, plus
15 × (chain − 1) when a chain advances. It pays for three actions; a command
that cannot be paid for, or has no valid target, does nothing.

| Action | Cost | Effect |
| --- | --- | --- |
| Break | 200 | Removes one resting or hanging tile. Those above fall with a chain mark, so it can start a chain |
| Slow | 350 | For 8 seconds the tide and surges rise at quarter speed and tiles hang and fall at half speed. Raise, sliding and the cursor are unaffected. Does not stack |
| Crash | 1000 | The bottom two rows wash away and the stack moves down. Not while any tile is locked |

Broken and washed tiles score nothing and do not count toward levels.

**Modes** (`config.mode`).

- `endless`: play until the tide reaches the top.
- `sprint`: 3 minutes. At zero, commands are refused, the tide and danger
  countdown stop, tiles in motion and chains finish, then the game ends.
- `puzzle`: a given board, no tide and no swell, an optional move limit
  (`moveLimit`, each accepted move counts). Solved when the board is empty;
  stuck when the moves are gone, everything rests and tiles remain.

`state.finished` says why a game ended: `time`, `solved`, `stuck` or `tide`.

**Twists** (`config.twist`, one per level theme).

| Twist | Level | Rule |
| --- | --- | --- |
| `none` | Low Tide | No twist |
| `kelp` | Kelp Market | Each arriving row has a tangled tile. It cannot be moved, but falls and matches. A hand clearing directly beside, above or below frees it |
| `surge` | Storm Drain | Every 20 seconds, after a 2 second warning, the next two rows rise at raise speed |
| `ice` | Ice Shelf | Each arriving row has a frozen tile. It can be moved but takes no part in hands until a hand clears directly beside, above or below |

`config.sharedRows` (off by default) makes the arriving rows depend only on the
seed, never on play or level, so everyone with that seed gets the same tiles.
Each new row is then checked against the rows dealt before it rather than the
board, so a hand can be ready-made on a board that play has changed.

`config.twistByLevel` (a list, level 1 first, the last entry kept) changes the
twist as the level rises; Endless uses it, so replays stay exact.

Coated tiles per row are set by `kelpPerRow` and `icePerRow` (0 to 2). The rows a
game starts with are never coated.

```ts
const layout = parseLayout(['.. .. .. .. .. ..', 'Ts Th .. Td .. ..']); // top to bottom
const puzzle = createGame(seed, createConfig({ mode: 'puzzle', moveLimit: 1 }), layout);
```
