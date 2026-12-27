/**
 * Generates src/levels/puzzles.ts. Seeded and deterministic (no clock, no
 * Math.random), so the same code gives the same file.
 *
 *   node --import ./tools/puzzles/register.mjs tools/puzzles/generate.ts [--only 1,2]
 *
 * Method, per puzzle:
 *  1. Build a finished arrangement from the slot's hand "pieces" by undoing
 *     clears: each piece is inserted into the columns, pushing tiles above up,
 *     so clearing it later drops them back (this is where chains come from).
 *  2. Scramble it with a few sideways swaps.
 *  3. Reject ready hands, floating tiles and unclearable boards.
 *  4. Solve by exhaustive breadth-first search (sim.ts); the first depth that
 *     empties the board is the proven minimum for moves made at rest.
 *  5. Keep the candidate with the best score: few minimal solutions, first
 *     moves that clear something but lead nowhere, several hands, a new shape.
 */
import { writeFileSync } from 'node:fs';
import { randomInt } from '../../src/core/rng';
import { replay, temptingWrongMoves, type Played } from './analyze';
import {
  formatLayout, H, hasFloating, hasReadyHand, play, solve, W,
  type Board, type Move,
} from './sim';

type Kind = 'kind3' | 'kind4' | 'flush4' | 'flush5' | 'full' | 'straight' | 'royal';
/** Piece: hand and direction ('h', 'v' or '?' for either). */
type Piece = `${Kind}${'h' | 'v' | '?'}`;

interface Slot {
  name: string;
  /** Pieces in the order they are meant to clear; one list is chosen per attempt. */
  recipes: Piece[][];
  min: number;
  max: number;
  chain: number;
  swaps: number;
  attempts: number;
  /** Hand-written hint; otherwise one is derived from the solution. */
  hint?: string;
}

const slot = (
  name: string, recipes: Piece[][], min: number, max: number, chain: number, attempts: number,
  hint?: string, swaps = max + 1,
): Slot => ({ name, recipes, min, max, chain, attempts, swaps, hint });

const SLOTS: Slot[] = [
  // Shore: one hand type each.
  slot('First Ripple', [['kind3h']], 1, 1, 1, 300, 'Three of one rank side by side will wash away.'),
  slot('Driftwood Post', [['kind3v', 'kind3h']], 1, 2, 1, 1500, 'Three of one rank stacked in a column count too.'),
  slot('Matching Shells', [['flush4h']], 1, 2, 1, 600, 'Four tiles of one suit in a line make a flush.'),
  slot('Crab and Company', [['fullh']], 2, 2, 1, 900, 'A full house is three of one rank right beside two of another.'),
  slot('Stepping Stones', [['straighth']], 2, 2, 1, 1200, 'Line up 10, J, Q, K, A in order, in either direction.'),
  slot('Four Gulls', [['kind4?', 'kind3h'], ['kind3h', 'kind4?']], 1, 2, 1, 2000, 'Gather all four of the matching rank into one line.'),
  // Reef: simple chains.
  slot('Low Coral', [['kind3h', 'kind3h']], 2, 2, 2, 1500),
  slot('Anemone', [['kind3v', 'kind3h']], 2, 2, 2, 1500),
  slot('Sea Fan', [['flush4h', 'kind3h']], 2, 2, 2, 1500),
  slot('Hermit Hollow', [['kind3h', 'kind3h', 'kind3?']], 2, 2, 2, 2000),
  slot('Urchin Ridge', [['kind3h', 'flush4?'], ['kind3v', 'flush4h']], 3, 3, 2, 1500),
  slot('Clownfish Lane', [['kind3?', 'fullh']], 3, 3, 2, 1500),
  slot('Brain Coral', [['kind3?', 'kind3?', 'kind3?']], 3, 3, 2, 1500),
  slot('Seahorse Bend', [['flush4?', 'kind4?'], ['kind4?', 'flush4?']], 3, 4, 2, 1200),
  slot('Turtle Gate', [['kind3?', 'straighth'], ['straighth', 'kind3h']], 3, 4, 2, 1200),
  // Deep: 3 to 5 moves.
  slot('Blue Drop', [['kind3?', 'kind3?', 'flush4?']], 3, 3, 2, 2000),
  slot('Lantern Fish', [['kind3?', 'fullv'], ['fullv', 'kind3?']], 3, 3, 2, 2000),
  slot('Kelp Ladder', [['kind3v', 'flush5h', 'kind3?']], 3, 3, 2, 1500),
  slot('Eight-Arm Tangle', [['flush4?', 'kind3?', 'kind3?']], 4, 4, 2, 700),
  slot('Sunken Bell', [['straighth', 'kind3?'], ['kind3?', 'straight?']], 4, 4, 2, 700),
  slot('Moray Den', [['fullh', 'flush4?']], 4, 4, 2, 700),
  slot('Old Anchor', [['kind4?', 'kind3?', 'kind3?']], 4, 4, 2, 700),
  slot('Glass Float', [['flush4?', 'fullh', 'kind3?']], 4, 5, 2, 300),
  slot('Whale Song', [['kind3?', 'kind3?', 'kind3?', 'kind3?']], 4, 5, 2, 300),
  // Trench: long chains and mixed hands.
  slot('Cold Current', [['kind3?', 'kind3?', 'kind3?']], 4, 4, 3, 1500, undefined, 5),
  slot('Black Smoker', [['kind3?', 'flush4?', 'kind3?']], 5, 5, 2, 250, undefined, 9),
  slot('Anglerlight', [['flush4?', 'kind3?', 'fullh'], ['kind3?', 'fullh', 'flush4?']], 5, 5, 2, 250, undefined, 9),
  slot('Pressure Drop', [['kind3?', 'kind3?', 'kind4?'], ['kind3?', 'flush4?', 'kind4?']], 5, 5, 2, 250, undefined, 9),
  slot('Midnight Zone', [['kind3?', 'straighth', 'kind3?'], ['flush4?', 'straighth'], ['kind3?', 'straighth', 'flush4?']], 6, 6, 2, 1500, undefined, 10),
  slot("Trench Queen's Crown", [['kind3?', 'royalh'], ['royalh', 'kind3h'], ['kind3?', 'royalh', 'kind3?']], 5, 6, 2, 1500, undefined, 9),
  // Harbor: after the Trench, from four moves up to six.
  slot('Mooring Line', [['kind3?', 'kind3?', 'flush4?']], 4, 4, 2, 700, undefined, 7),
  slot('Gull Perch', [['kind3?', 'fullh']], 4, 4, 2, 700, undefined, 7),
  slot('Lamp Oil', [['flush4?', 'kind3?', 'kind3?']], 4, 4, 3, 1500, undefined, 7),
  slot('Tar and Rope', [['kind3?', 'kind4?', 'kind3?']], 4, 4, 3, 1500, undefined, 7),
  slot('Net Menders', [['fullh', 'kind3?', 'flush4?']], 5, 5, 2, 300, undefined, 9),
  slot('Harbor Bell', [['straighth', 'kind3?', 'kind3?']], 5, 5, 2, 300, undefined, 9),
  slot('Cargo Stack', [['kind3?', 'kind3?', 'kind3?', 'kind3?']], 5, 5, 3, 300, undefined, 9),
  slot('Night Ferry', [['flush5h', 'kind3?', 'kind4?']], 5, 5, 2, 300, undefined, 9),
  slot('Signal Flags', [['flush4?', 'fullh', 'flush4?']], 5, 5, 2, 300, undefined, 9),
  slot('Breakwater', [['kind3?', 'straighth', 'flush4?']], 5, 6, 2, 600, undefined, 10),
  slot('Long Jetty', [['kind3?', 'flush4?', 'fullh']], 6, 6, 2, 600, undefined, 10),
  slot('Lighthouse Stairs', [['kind3?', 'kind3?', 'straighth', 'kind3?']], 6, 6, 2, 600, undefined, 10),
];

const MAX_TILES_HIGH = 7;
const MAX_STATES = 400_000;

type Rng = { rng: number };
const code = (rank: number, suit: number) => rank * 4 + suit + 1;

function cards(rng: Rng, kind: Kind): number[] {
  const rank = () => randomInt(rng, 5);
  const suit = () => randomInt(rng, 4);
  switch (kind) {
    case 'kind3': case 'kind4': {
      const r = rank();
      const first = suit();
      const n = kind === 'kind3' ? 3 : 4;
      return Array.from({ length: n }, (_, i) => code(r, (first + i) % 4));
    }
    case 'flush4': case 'flush5': {
      const s = suit();
      return Array.from({ length: kind === 'flush4' ? 4 : 5 }, () => code(rank(), s));
    }
    case 'full': {
      const a = rank(), b = (a + 1 + randomInt(rng, 4)) % 5;
      const triple = [code(a, suit()), code(a, suit()), code(a, suit())];
      const pair = [code(b, suit()), code(b, suit())];
      return randomInt(rng, 2) ? [...triple, ...pair] : [...pair, ...triple];
    }
    case 'straight': case 'royal': {
      const s = suit();
      const run = [0, 1, 2, 3, 4].map((r) => code(r, kind === 'royal' ? s : suit()));
      return randomInt(rng, 2) ? run : run.reverse();
    }
  }
}

/** Inserts the piece so that removing it restores the previous columns. */
function insert(rng: Rng, columns: number[][], piece: Piece): boolean {
  const kind = piece.slice(0, -1) as Kind;
  const tiles = cards(rng, kind);
  let dir = piece.slice(-1);
  if (dir === '?') dir = randomInt(rng, 2) ? 'h' : 'v';
  if (dir === 'h') {
    const start = randomInt(rng, W - tiles.length + 1);
    const span = columns.slice(start, start + tiles.length);
    const top = Math.min(...span.map((c) => c.length));
    if (span.some((c) => c.length >= MAX_TILES_HIGH)) return false;
    const row = randomInt(rng, top + 1);
    span.forEach((column, i) => column.splice(row, 0, tiles[i]!));
  } else {
    const column = columns[randomInt(rng, W)]!;
    if (column.length + tiles.length > MAX_TILES_HIGH) return false;
    column.splice(randomInt(rng, column.length + 1), 0, ...tiles);
  }
  return true;
}

function toBoard(columns: number[][]): Board {
  const board = new Uint8Array(W * H);
  columns.forEach((column, col) => column.forEach((c, row) => (board[row * W + col] = c)));
  return board;
}

/** Swaps sideways neighbours, never leaving a tile without support. */
function scramble(rng: Rng, board: Board, swaps: number): void {
  for (let done = 0, tries = 0; done < swaps && tries < 200; tries++) {
    const i = randomInt(rng, MAX_TILES_HIGH * W);
    if (i % W === W - 1 || board[i] === board[i + 1]) continue;
    const held = board[i]!;
    board[i] = board[i + 1]!;
    board[i + 1] = held;
    if (hasFloating(board)) {
      board[i + 1] = board[i]!;
      board[i] = held;
    } else done++;
  }
}

export function candidate(rng: Rng, s: Pick<Slot, 'recipes' | 'min' | 'swaps'>): Board | null {
  const recipe = s.recipes[randomInt(rng, s.recipes.length)]!;
  const columns: number[][] = Array.from({ length: W }, () => []);
  // Undo clears: the last hand to clear goes in first.
  for (let i = recipe.length - 1; i >= 0; i--) if (!insert(rng, columns, recipe[i]!)) return null;
  const board = toBoard(columns);
  scramble(rng, board, 1 + Math.max(s.min - 1, 0) + randomInt(rng, s.swaps - s.min + 1));
  return hasReadyHand(board) || hasFloating(board) ? null : board;
}

const heights = (board: Board) =>
  Array.from({ length: W }, (_, col) => {
    let h = 0;
    while (h < H && board[h * W + col]) h++;
    return h;
  });

/** Column heights, the same for a mirror image. */
const silhouette = (board: Board) => {
  const h = heights(board);
  const a = h.join(''), b = [...h].reverse().join('');
  return a < b ? a : b;
};

/** Board pattern up to renaming of ranks and suits, and mirroring. */
export function pattern(board: Board): string {
  const read = (mirror: boolean) => {
    const ranks = new Map<number, number>(), suits = new Map<number, number>();
    const id = (map: Map<number, number>, key: number) => map.get(key) ?? (map.set(key, map.size), map.size - 1);
    let text = '';
    for (let i = 0; i < W * H; i++) {
      const c = board[mirror ? i - (i % W) + W - 1 - (i % W) : i]!;
      text += c ? `${id(ranks, (c - 1) >> 2)}${id(suits, (c - 1) & 3)}` : '.';
    }
    return text;
  };
  const a = read(false), b = read(true);
  return a < b ? a : b;
}

interface Built {
  board: Board;
  moves: Move[];
  count: number;
  wrong: number;
  played: Played;
  score: number;
}

const usedShapes = new Set<string>();
const usedPatterns = new Set<string>();

function build(index: number): Built {
  const s = SLOTS[index]!;
  const rng: Rng = { rng: 0x5ea + index * 7919 };
  let best: Built | null = null;
  const stats: Record<string, number> = {};
  for (let attempt = 0, found = 0; found < (index < 18 ? 25 : 60) && (attempt < s.attempts * 6 || !best); attempt++) {
    if (attempt > s.attempts * 40) break;
    const board = candidate(rng, s);
    if (!board || usedPatterns.has(pattern(board))) continue;
    const solution = solve(board, s.max, MAX_STATES);
    if (process.env.STATS) {
      const key = !solution ? 'none' : solution === 'tooBig' ? 'big' : `d${solution.depth}`;
      stats[key] = (stats[key] ?? 0) + 1;
      if (attempt % 100 === 99) console.error(index + 1, attempt + 1, found, JSON.stringify(stats), process.uptime().toFixed(0));
    }
    if (!solution || solution === 'tooBig' || solution.depth < s.min) continue;
    const layout = formatLayout(board);
    const played = replay(layout, solution.moves);
    if (played.maxChain < s.chain) continue;
    // Intro puzzles must show only the hand they teach.
    if (index < 5 && index !== 1 && played.hands.length !== 1) continue;
    if (index === 1 && !(played.shapes.includes('kind3-v') && played.hands.every((h) => h === 'kind'))) continue;
    if (index === 5 && !played.shapes.some((shape) => shape.startsWith('kind4'))) continue;
    if (index === 29 && !played.hands.includes('royalFlush')) continue;
    found++;
    const tiles = board.filter(Boolean).length;
    const wrong = index < 4 || solution.depth > 5 ? 0 : temptingWrongMoves(board, solution.depth);
    const score =
      -3 * Math.log2(solution.count) + Math.min(wrong, 3) + new Set(played.shapes).size +
      2 * (played.maxChain - 1) + solution.depth * 2 - tiles * 0.05 - (usedShapes.has(silhouette(board)) ? 4 : 0);
    if (!best || score > best.score) {
      best = { board, moves: solution.moves, count: solution.count, wrong, played, score };
    }
  }
  if (!best) throw new Error(`no puzzle found for slot ${index + 1} (${s.name})`);
  // Too slow to score every 6-move candidate, so measured for the winner only.
  if (best.moves.length > 5) best.wrong = temptingWrongMoves(best.board, best.moves.length);
  usedShapes.add(silhouette(best.board));
  usedPatterns.add(pattern(best.board));
  return best;
}

const RANK_WORDS = ['10', 'Jack', 'Queen', 'King', 'Ace'];
const SUIT_WORDS = ['spades', 'hearts', 'diamonds', 'clubs'];

function hintFor(built: Built, move: Move): string {
  const at = move.row * W + move.col;
  const tile = built.board[at]!;
  const name = `${RANK_WORDS[(tile - 1) >> 2]} of ${SUIT_WORDS[(tile - 1) & 3]}`;
  const side = move.dir === 1 ? 'right' : 'left';
  const tail = play(built.board, move).matched ? 'and watch what falls' : 'to set things up';
  const where = move.row === 0 ? 'in the bottom row' : `in row ${move.row + 1} from the bottom`;
  return `Start by sliding the ${name} ${where} to the ${side} ${tail}.`;
}

/** Without --only, writes the file. With it, just prints those slots. */
function main(): void {
  const arg = process.argv.indexOf('--only');
  const only = arg < 0 ? null : process.argv[arg + 1]!.split(',').map(Number);
  const groups = (n: number) => (n <= 6 ? 'Shore' : n <= 15 ? 'Reef' : n <= 24 ? 'Deep' : n <= 30 ? 'Trench' : 'Harbor');
  const entries: string[] = [];
  SLOTS.forEach((s, index) => {
    const n = index + 1;
    if (only && !only.includes(n)) return;
    const start = performance.now();
    const built = build(index);
    const { played, moves } = built;
    console.log(
      `| ${n} | ${s.name} | ${moves.length} | ${played.hands.join(', ')} | ${played.maxChain} | ${built.count} | ${built.wrong} |` +
        ` <!-- ${built.board.filter(Boolean).length} tiles ${((performance.now() - start) / 1000).toFixed(1)}s -->`,
    );
    entries.push(
      `  {\n    id: 'puzzle-${String(n).padStart(2, '0')}',\n    name: ${JSON.stringify(s.name)},\n    group: '${groups(n)}',\n` +
        `    layout: [\n${formatLayout(built.board).map((l) => `      '${l}',`).join('\n')}\n    ],\n` +
        `    moveLimit: ${moves.length},\n` +
        `    solution: [${moves.map((m) => `{ col: ${m.col}, row: ${m.row}, dir: ${m.dir} }`).join(', ')}],\n` +
        `    hint: ${JSON.stringify(s.hint ?? hintFor(built, moves[0]!))},\n  },`,
    );
  });
  if (only) {
    console.log(entries.join('\n'));
    return;
  }
  writeFileSync(
    new URL('../../src/levels/puzzles.ts', import.meta.url),
    `// Generated by tools/puzzles/generate.ts. Do not edit by hand.

export type PuzzleGroup = 'Shore' | 'Reef' | 'Deep' | 'Trench' | 'Harbor';

export interface PuzzleMove {
  col: number;
  /** 0 is the bottom row. */
  row: number;
  dir: -1 | 1;
}

export interface Puzzle {
  id: string;
  name: string;
  group: PuzzleGroup;
  /** Rows top to bottom, 6 columns: rank TJQKA + suit shdc, '..' empty. */
  layout: string[];
  /** Proven minimum number of moves made with the board at rest. */
  moveLimit: number;
  /** One minimal solution; col and row are as at the time of each move. */
  solution: PuzzleMove[];
  hint: string;
}

export const PUZZLES: readonly Puzzle[] = [
${entries.join('\n')}
];
`,
  );
}

// The daily pool borrows the board maker, without writing the campaign.
if (process.argv[1]?.endsWith('generate.ts')) main();
