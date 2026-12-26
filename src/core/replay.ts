import type { GameConfig } from './config';
import { createGame, step } from './game';
import type { Command, GameState, Layout } from './types';

export const REPLAY_VERSION = 2;

export interface Replay {
  version: number;
  seed: number;
  config: GameConfig;
  /** The starting board, if the game was given one. */
  layout?: Layout;
  /** Only ticks that had commands. */
  commands: { tick: number; commands: Command[] }[];
  /** Total number of step calls. */
  ticks: number;
}

export function run(replay: Replay): GameState {
  if (replay.version !== REPLAY_VERSION) {
    throw new Error(`unsupported replay version ${replay.version}`);
  }
  const byTick = new Map(replay.commands.map((entry) => [entry.tick, entry.commands]));
  const state = createGame(replay.seed, replay.config, replay.layout);
  for (let tick = 0; tick < replay.ticks; tick++) step(state, byTick.get(tick));
  return state;
}

/** JSON with sorted object keys, so equal states serialise identically. */
function stableStringify(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(',')}]`;
  const record = value as Record<string, unknown>;
  const entries = Object.keys(record)
    .sort()
    .map((key) => `${JSON.stringify(key)}:${stableStringify(record[key])}`);
  return `{${entries.join(',')}}`;
}

/** 32-bit FNV-1a of the canonical JSON, as 8 hex digits. */
export function hashState(state: GameState): string {
  const text = stableStringify(state);
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    hash = Math.imul(hash ^ text.charCodeAt(i), 0x01000193) >>> 0;
  }
  return hash.toString(16).padStart(8, '0');
}
