import { describe, expect, it } from 'vitest';
import { ATTACK_DELAY, attackFor, createConfig, createGame, incomingCount, MAX_ATTACK, parseLayout, step, type GameEvent, type GameState, type MatchedHand } from '../../src/core';
import { decodeBoard, encodeBoard } from '../../src/versus/snapshot';

const hand = (type: MatchedHand['type'], cards: number): MatchedHand => ({
  type, cells: Array.from({ length: cards }, (_, col) => ({ col, row: 0 })), ids: [], points: 0, multiplier: 1,
});

const config = createConfig({ versus: true, sharedRows: true });
const run = (state: GameState, ticks: number) => {
  const events: GameEvent[] = [];
  for (let i = 0; i < ticks; i++) events.push(...step(state));
  return events;
};
const frozen = (state: GameState) => state.board.filter((tile) => tile?.coat === 'ice').length;
/** Sliding the last heart left makes four hearts in a row. */
const FOUR_HEARTS = ['.. .. .. .. .. ..', 'Th Jh Qh .. Ah ..'];

describe('attack sizes', () => {
  it('sends nothing for a lone three of a kind, and more for bigger hands, combos and chains', () => {
    expect(attackFor([hand('kind', 3)], 1)).toBe(0);
    expect(attackFor([hand('kind', 4)], 1)).toBe(2);
    expect(attackFor([hand('kind', 3), hand('kind', 3)], 1)).toBe(2);
    expect(attackFor([hand('kind', 3)], 3)).toBe(4);
    expect(attackFor([hand('royalFlush', 5), hand('straight', 5)], 4)).toBe(MAX_ATTACK);
  });
});

describe('a versus board', () => {
  it('drops an attack as frozen tiles after the warning, and they fall to rest', () => {
    const state = createGame(1, config, parseLayout(FOUR_HEARTS));
    step(state, [{ type: 'receive', count: 8 }]);
    expect(incomingCount(state)).toBe(8);
    expect(run(state, ATTACK_DELAY - 2).some((e) => e.type === 'dropped')).toBe(false);
    run(state, 200);
    expect(incomingCount(state)).toBe(0);
    expect(frozen(state)).toBe(8);
    expect(state.board.every((tile) => !tile || tile.phase === 'settled')).toBe(true);
  });

  it('does not change the rows the two players share', () => {
    const [a, b] = [createGame(7, config), createGame(7, config)];
    step(a, [{ type: 'receive', count: 6 }]);
    step(b);
    run(a, 800);
    run(b, 800);
    const cards = (s: GameState) => s.dealt.map((row) => row.map(({ rank, suit }) => [rank, suit]));
    expect(cards(a)).toEqual(cards(b));
  });

  it('sends what a hand is worth, less what it cancels', () => {
    const still = createConfig({ versus: true, tide: false });
    const play = (incoming: number) => {
      const state = createGame(1, still, parseLayout(FOUR_HEARTS));
      const first = step(state, [{ type: 'receive', count: incoming }, { type: 'move', col: 4, row: 0, dir: -1 }]);
      const events = [...first, ...run(state, 10)];
      const sent = events.flatMap((e) => (e.type === 'attack' ? [e.count] : []));
      return { sent, left: incomingCount(state) };
    };
    expect(play(0)).toEqual({ sent: [1], left: 0 });
    expect(play(5)).toEqual({ sent: [], left: 4 });
  });

  it('ignores attacks outside versus', () => {
    const state = createGame(1, createConfig());
    step(state, [{ type: 'receive', count: 6 }]);
    expect(state.incoming).toBeUndefined();
    run(state, ATTACK_DELAY + 30);
    expect(frozen(state)).toBe(0);
  });

  it('is pictured for the rival, coats and all', () => {
    const state = createGame(3, config);
    step(state, [{ type: 'receive', count: 2 }]);
    run(state, 250);
    const cells = encodeBoard(state);
    expect(cells).toHaveLength(72);
    expect(decodeBoard(cells)).toEqual(
      state.board.map((tile) => (tile ? { rank: tile.rank, suit: tile.suit, coat: tile.coat } : null)),
    );
  });
});
