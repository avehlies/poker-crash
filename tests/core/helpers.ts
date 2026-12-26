import { createConfig, createGame, step } from '../../src/core';
import type { Command, GameConfig, GameEvent, GameState, Tile } from '../../src/core';

const RANKS = 'TJQKA';
const SUITS = 'shdc';

export function parseCard(token: string, id = 0) {
  const rank = RANKS.indexOf(token[0] as string);
  const suit = SUITS.indexOf(token[1] as string);
  if (rank < 0 || suit < 0) throw new Error(`bad card ${token}`);
  return { id, rank, suit, coat: null };
}

export const parseLine = (text: string) =>
  text.split(' ').map((token) => (token === '..' ? null : parseCard(token)));

/** Board drawn top to bottom, e.g. ['Ts .. ..', 'Jh Qd ..']. All tiles start settled. */
export function boardState(picture: string[], overrides: Partial<GameConfig> = {}): GameState {
  const columns = (picture[0] as string).split(' ').length;
  const state = createGame(1, createConfig({ columns, initialRows: 0, ...overrides }));
  [...picture].reverse().forEach((line, row) => {
    line.split(' ').forEach((token, col) => {
      if (token === '..') return;
      const tile: Tile = { ...parseCard(token, state.nextId++), phase: 'settled', timer: 0, chain: false };
      state.board[row * columns + col] = tile;
    });
  });
  return state;
}

export const at = (state: GameState, col: number, row: number) =>
  state.board[row * state.config.columns + col] ?? null;

export const tileCount = (state: GameState) => state.board.filter(Boolean).length;

export const move = (col: number, row: number, dir: -1 | 1): Command => ({ type: 'move', col, row, dir });

export function advance(state: GameState, ticks: number): GameEvent[] {
  const events: GameEvent[] = [];
  for (let i = 0; i < ticks; i++) events.push(...step(state));
  return events;
}

export const ofType = <T extends GameEvent['type']>(events: GameEvent[], type: T) =>
  events.filter((e): e is Extract<GameEvent, { type: T }> => e.type === type);

/** A full-height column with no hand in it, top to bottom. */
export const TALL = Array.from({ length: 12 }, (_, i) => (i % 2 ? 'Ts .. ..' : 'Jh .. ..'));
