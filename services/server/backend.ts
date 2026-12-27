/**
 * What the rooms need kept and passed around. `valkey.ts` shares it between
 * replicas; the one here keeps it in memory, for a single process.
 */
import type { ServerMessage } from '../../src/versus/protocol';

export interface Seat {
  token: string;
  /** The connection sitting here, as `replica/number`, or null while away. */
  connection: string | null;
  awaySince: number;
  ready: boolean;
  wins: number;
  /** Attacks that came while this player was away. */
  owed: number[];
  /** A result that came while this player was away. */
  missed?: ServerMessage;
}

export interface Room {
  code: string;
  seats: [Seat, Seat | null];
  playing: boolean;
  /** When the countdown of the game in play ends. */
  startsAt: number;
  touchedAt: number;
}

/** For one connection: a message, or word that another has taken its seat. */
export type Delivery = ServerMessage | 'close';

export interface Backend {
  /** False if the code is taken. */
  create(room: Room): Promise<boolean>;
  load(code: string): Promise<Room | null>;
  save(room: Room): Promise<void>;
  remove(code: string): Promise<void>;
  codes(): Promise<string[]>;
  /** Runs `change` while no other replica changes this room. */
  locked<T>(code: string, change: () => Promise<T>): Promise<T>;
  /** When each side's game was last heard from. Kept apart, as it is written many times a second. */
  hear(code: string, side: 0 | 1, at: number): Promise<void>;
  heard(code: string): Promise<[number, number]>;
  /** Wrong codes from an address in the last minute, this one included if `add`. */
  misses(address: string, now: number, add: boolean): Promise<number>;
  /** Sends to a connection held by any replica. */
  deliver(connection: string, delivery: Delivery): void;
  /** Says this replica is still here. */
  beat(replica: string): Promise<void>;
  isAlive(replica: string): Promise<boolean>;
  /** Starts handing this replica's deliveries to `receive`. */
  listen(replica: string, receive: (connection: string, delivery: Delivery) => void): Promise<void>;
  close(): Promise<void>;
}

export const replicaOf = (connection: string) => connection.slice(0, connection.lastIndexOf('/'));

/** Rooms in this process only. Several "replicas" may share one, as tests do. */
export function createMemoryBackend(): Backend {
  const rooms = new Map<string, string>();
  const heard = new Map<string, [number, number]>();
  const missed = new Map<string, number[]>();
  const replicas = new Map<string, (connection: string, delivery: Delivery) => void>();
  const locks = new Map<string, Promise<unknown>>();

  return {
    async create(room) {
      if (rooms.has(room.code)) return false;
      rooms.set(room.code, JSON.stringify(room));
      return true;
    },
    async load(code) {
      const text = rooms.get(code);
      return text === undefined ? null : (JSON.parse(text) as Room);
    },
    async save(room) {
      rooms.set(room.code, JSON.stringify(room));
    },
    async remove(code) {
      rooms.delete(code);
      heard.delete(code);
    },
    async codes() {
      return [...rooms.keys()];
    },
    locked(code, change) {
      const next = (locks.get(code) ?? Promise.resolve()).then(change, change);
      locks.set(code, next.catch(() => {}));
      return next;
    },
    async hear(code, side, at) {
      const times = heard.get(code) ?? [0, 0];
      times[side] = at;
      heard.set(code, times);
    },
    async heard(code) {
      return heard.get(code) ?? [0, 0];
    },
    async misses(address, now, add) {
      const recent = (missed.get(address) ?? []).filter((at) => now - at < 60_000);
      if (add) recent.push(now);
      if (recent.length) missed.set(address, recent);
      else missed.delete(address);
      return recent.length;
    },
    deliver(connection, delivery) {
      replicas.get(replicaOf(connection))?.(connection, delivery);
    },
    async beat() {},
    async isAlive(replica) {
      return replicas.has(replica);
    },
    async listen(replica, receive) {
      replicas.set(replica, receive);
    },
    async close() {},
  };
}
