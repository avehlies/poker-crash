/** Which puzzles are open. */

export interface PuzzleRef {
  id: string;
  group: string;
}

export const OPEN_UNSOLVED = 3;

/** Solved puzzles, the first of each group, and the next three unsolved in order. */
export function unlockedPuzzles(puzzles: readonly PuzzleRef[], solved: readonly string[]): Set<string> {
  const done = new Set(solved);
  const open = new Set<string>();
  const groups = new Set<string>();
  let ahead = OPEN_UNSOLVED;
  for (const { id, group } of puzzles) {
    const first = !groups.has(group);
    groups.add(group);
    if (done.has(id) || first) open.add(id);
    else if (ahead > 0) {
      open.add(id);
      ahead--;
    }
  }
  return open;
}

/** The next open, unsolved puzzle after `id`, wrapping round; null when all are solved. */
export function nextPuzzle(puzzles: readonly PuzzleRef[], solved: readonly string[], id: string): string | null {
  const open = unlockedPuzzles(puzzles, solved);
  const at = puzzles.findIndex((p) => p.id === id);
  for (let i = 1; i < puzzles.length; i++) {
    const candidate = puzzles[(at + i) % puzzles.length]!.id;
    if (open.has(candidate) && !solved.includes(candidate)) return candidate;
  }
  return null;
}
