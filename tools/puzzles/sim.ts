/**
 * Fast puzzle simulator and exhaustive solver.
 *
 * It mirrors the tick order of src/core/game.ts `step` (move timers, lock
 * timers, gravity, matching) with the tide off, for moves made while the board
 * is at rest. tests/levels and `check.ts` compare it with the real core.
 *
 * A rest board is a Uint8Array indexed row * 6 + col, row 0 at the bottom;
 * 0 is empty, otherwise rank * 4 + suit + 1.
 */
export const W = 6;
export const H = 10;
export const RANKS = 'TJQKA';
export const SUITS = 'shdc';

export type Board = Uint8Array;
export interface Move { col: number; row: number; dir: -1 | 1 }

const MOVE = 1, HANG = 2, FALL = 3, LOCK = 4;
const MOVE_TICKS = 4, HANG_TICKS = 6, FALL_TICKS = 2, LOCK_TICKS = 40;

/** Layout rows are top to bottom, e.g. ['.. .. ..', 'Ts Jh Qd']. */
export function parseLayout(layout: readonly string[]): Board {
  const board = new Uint8Array(W * H);
  [...layout].reverse().forEach((line, row) => {
    line.split(' ').forEach((token, col) => {
      if (token !== '..') board[row * W + col] = RANKS.indexOf(token[0]!) * 4 + SUITS.indexOf(token[1]!) + 1;
    });
  });
  return board;
}

export function cardName(code: number): string {
  return RANKS[(code - 1) >> 2]! + SUITS[(code - 1) & 3]!;
}

export function formatLayout(board: Board): string[] {
  const lines: string[] = [];
  for (let row = 0; row < H; row++) {
    const cells = Array.from(board.subarray(row * W, row * W + W), (c) => (c ? cardName(c) : '..'));
    if (cells.some((c) => c !== '..')) lines.unshift(cells.join(' '));
  }
  return lines;
}

/** Marks every cell of one line that belongs to a hand. */
function markLine(board: Board, ready: Uint8Array, base: number, stride: number, n: number, out: Uint8Array): boolean {
  let found = false;
  const at = (i: number) => (ready[base + i * stride] ? board[base + i * stride]! : 0);
  const mark = (from: number, to: number) => {
    for (let i = from; i < to; i++) out[base + i * stride] = 1;
    found = true;
  };
  let rankStart = 0, suitStart = 0;
  for (let i = 1; i <= n; i++) {
    const c = i < n ? at(i) : 0;
    const r = at(rankStart);
    if (!(r && c && (r - 1) >> 2 === (c - 1) >> 2)) {
      if (r && i - rankStart >= 3) mark(rankStart, i);
      rankStart = i;
    }
    const s = at(suitStart);
    if (!(s && c && ((s - 1) & 3) === ((c - 1) & 3))) {
      if (s && i - suitStart >= 4) mark(suitStart, i);
      suitStart = i;
    }
  }
  for (let i = 0; i + 5 <= n; i++) {
    const a = at(i), b = at(i + 1), c = at(i + 2), d = at(i + 3), e = at(i + 4);
    if (!a || !b || !c || !d || !e) continue;
    const ra = (a - 1) >> 2, rb = (b - 1) >> 2, rc = (c - 1) >> 2, rd = (d - 1) >> 2, re = (e - 1) >> 2;
    const full = ra === rb && rd === re && ra !== re && (rc === ra || rc === re);
    const up = ra === 0 && rb === 1 && rc === 2 && rd === 3 && re === 4;
    const down = ra === 4 && rb === 3 && rc === 2 && rd === 1 && re === 0;
    if (full || up || down) mark(i, i + 5);
  }
  return found;
}

function markHands(board: Board, ready: Uint8Array, height: number, out: Uint8Array): boolean {
  let found = false;
  for (let row = 0; row < height; row++) found = markLine(board, ready, row * W, 1, W, out) || found;
  for (let col = 0; col < W; col++) found = markLine(board, ready, col, W, height, out) || found;
  return found;
}

export function hasReadyHand(board: Board): boolean {
  return markHands(board, new Uint8Array(W * H).fill(1), H, new Uint8Array(W * H));
}

export function hasFloating(board: Board): boolean {
  return board.some((c, i) => c !== 0 && i >= W && board[i - W] === 0);
}

const phase = new Uint8Array(W * H);
const timer = new Uint8Array(W * H);
const ready = new Uint8Array(W * H);
const out = new Uint8Array(W * H);

/** Applies a move to a rest board and runs until it is at rest again. */
export function play(start: Board, move: Move): { board: Board; matched: boolean } {
  const board = start.slice();
  const a = move.row * W + move.col, b = a + move.dir;
  const held = board[a]!;
  board[a] = board[b]!;
  board[b] = held;
  phase.fill(0);
  let active = 0;
  for (const i of [a, b]) if (board[i]) { phase[i] = MOVE; timer[i] = MOVE_TICKS; active++; }
  let height = 0;
  for (let i = 0; i < W * H; i++) if (board[i]) height = ((i / W) | 0) + 1;
  const cells = height * W;
  let matched = false;
  while (active > 0) {
    let settled = false;
    for (let i = 0; i < cells; i++) {
      if (phase[i] === MOVE) {
        if (--timer[i]! === 0) { phase[i] = 0; active--; settled = true; }
      } else if (phase[i] === LOCK) {
        if (--timer[i]! === 0) { phase[i] = 0; board[i] = 0; active--; }
      }
    }
    for (let col = 0; col < W; col++) {
      for (let i = col; i < cells; i += W) {
        const p = phase[i]!;
        if (!board[i] || p === LOCK || p === MOVE) continue;
        const under = i - W;
        const supported = under < 0 || (board[under] !== 0 && phase[under] !== HANG && phase[under] !== FALL);
        if (supported) {
          if (p !== 0) { phase[i] = 0; active--; settled = true; }
          continue;
        }
        if (board[under]) {
          if (p === 0) active++;
          phase[i] = phase[under]!;
          timer[i] = timer[under]!;
        } else if (p === 0) {
          phase[i] = HANG;
          timer[i] = HANG_TICKS;
          active++;
        } else if (--timer[i]! === 0) {
          if (p === HANG) {
            phase[i] = FALL;
            timer[i] = FALL_TICKS;
          } else {
            board[under] = board[i]!;
            board[i] = 0;
            phase[i] = 0;
            const below = under - W;
            if (below < 0 || (board[below] !== 0 && phase[below] !== HANG && phase[below] !== FALL)) {
              phase[under] = 0;
              active--;
              settled = true;
            } else {
              phase[under] = FALL;
              timer[under] = FALL_TICKS;
            }
          }
        }
      }
    }
    if (!settled) continue;
    for (let i = 0; i < cells; i++) ready[i] = board[i] && phase[i] === 0 ? 1 : 0;
    out.fill(0);
    if (!markHands(board, ready, height, out)) continue;
    matched = true;
    for (let i = 0; i < cells; i++) {
      if (out[i]) { phase[i] = LOCK; timer[i] = LOCK_TICKS; active++; }
    }
  }
  return { board, matched };
}

/** One entry per distinct swap: a tile with its right neighbour, or a tile into a gap. */
export function movesOf(board: Board): Move[] {
  const moves: Move[] = [];
  for (let row = 0; row < H; row++) {
    for (let col = 0; col + 1 < W; col++) {
      const left = board[row * W + col]!, right = board[row * W + col + 1]!;
      if (left === right) continue; // both empty, or identical cards: no effect
      if (left) moves.push({ col, row, dir: 1 });
      else moves.push({ col: col + 1, row, dir: -1 });
    }
  }
  return moves;
}

/**
 * False only if some tile can never be cleared again. Counts only fall, so this
 * necessary condition is a sound prune.
 */
function clearable(board: Board): boolean {
  const ranks = [0, 0, 0, 0, 0], suits = [0, 0, 0, 0];
  for (const c of board) if (c) { ranks[(c - 1) >> 2]!++; suits[(c - 1) & 3]!++; }
  const straight = ranks.every((n) => n > 0);
  const triples = ranks.filter((n) => n >= 3).length;
  if (straight) return true;
  for (const c of board) {
    if (!c) continue;
    const n = ranks[(c - 1) >> 2]!;
    if (n >= 3 || suits[(c - 1) & 3]! >= 4 || (n === 2 && triples > 0)) continue;
    return false;
  }
  return true;
}

const keyOf = (board: Board) => String.fromCharCode(...board);

export interface Solution {
  /** Proven minimum number of moves made at rest. */
  depth: number;
  /** Number of distinct move sequences of that length. */
  count: number;
  moves: Move[];
}

interface Node { board: Board; count: number; path: Move[] }

/**
 * Breadth-first over every move from every rest position, so the first depth
 * that empties the board is the true minimum. Returns null if none exists
 * within maxDepth, or if a level grows past maxStates (result unknown).
 */
export function solve(start: Board, maxDepth: number, maxStates = Infinity): Solution | null | 'tooBig' {
  const seen = new Set<string>([keyOf(start)]);
  let frontier: Node[] = [{ board: start, count: 1, path: [] }];
  for (let depth = 1; depth <= maxDepth; depth++) {
    const next = new Map<string, Node>();
    let count = 0;
    let moves: Move[] | null = null;
    for (const node of frontier) {
      for (const move of movesOf(node.board)) {
        const { board } = play(node.board, move);
        if (board.every((c) => c === 0)) {
          count += node.count;
          moves ??= [...node.path, move];
          continue;
        }
        if (depth === maxDepth || moves || !clearable(board)) continue;
        const key = keyOf(board);
        if (seen.has(key)) continue;
        const known = next.get(key);
        if (known) known.count += node.count;
        else next.set(key, { board, count: node.count, path: [...node.path, move] });
      }
      if (next.size > maxStates) return 'tooBig';
    }
    if (moves) return { depth, count, moves };
    frontier = [...next.values()];
    for (const key of next.keys()) seen.add(key);
  }
  return null;
}
