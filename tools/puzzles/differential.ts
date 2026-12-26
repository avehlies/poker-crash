import { randomInt } from '../../src/core/rng';
import { playMove, puzzleState } from '../../tests/levels/puzzleHarness';
import { formatLayout, H, hasReadyHand, movesOf, play, W, type Board } from './sim';

/** Plays random moves on random dense boards in both engines; throws on any difference. */
export function differential(seed: number, moves: number): number {
  const rng = { rng: seed };
  let done = 0;
  while (done < moves) {
    let board: Board = new Uint8Array(W * H);
    // Few ranks and suits so that hands and chains happen often.
    for (let col = 0; col < W; col++) {
      const height = randomInt(rng, 7);
      for (let row = 0; row < height; row++) board[row * W + col] = randomInt(rng, 3) * 4 + randomInt(rng, 2) + 1;
    }
    if (hasReadyHand(board)) continue; // rest positions never hold one
    const state = puzzleState(formatLayout(board));
    for (let n = 0; n < 6 && done < moves; n++) {
      const options = movesOf(board);
      if (options.length === 0) break;
      const move = options[randomInt(rng, options.length)]!;
      const before = board;
      board = play(board, move).board;
      playMove(state, move);
      const real = state.board.slice(0, W * H).map((t) => (t ? t.rank * 4 + t.suit + 1 : 0));
      if (real.join() !== board.join()) throw new Error(`engines differ, seed ${seed}, move ${done} ${JSON.stringify(move)}\n${formatLayout(before).join("\n")}\nfast\n${formatLayout(board).join("\n")}\ncore\n${formatLayout(Uint8Array.from(real)).join("\n")}`);
      done++;
    }
  }
  return done;
}

