/**
 * The rooms, apart from the network: two seats each, kept in a backend that
 * every replica shares. A replica knows only the connections it holds itself.
 */
import {
  AWAY_MS,
  CODE_LENGTH,
  CODE_LETTERS,
  COUNTDOWN_MS,
  IDLE_MS,
  isRoomCode,
  PROTOCOL,
  type ClientMessage,
  type ErrorCode,
  type OverReason,
  type ServerMessage,
} from '../../src/versus/protocol';
import { replicaOf, type Backend, type Delivery, type Room, type Seat } from './backend';

export interface Connection {
  /** Who is asking, for slowing down guessed codes. */
  readonly address: string;
  send(message: ServerMessage): void;
  close(): void;
}

export const MAX_ROOMS = 500;
/** A room nobody has joined, or whose game is over, is closed after this long. */
export const ROOM_IDLE_MS = 15 * 60_000;
/** Wrong codes allowed from one address in a minute. */
export const MAX_MISSES = 12;
const BOARD_CELLS = 72;

const whole = (value: unknown, max: number) => Number.isInteger(value) && (value as number) >= 0 && (value as number) <= max;

/** The message, checked field by field, or null. */
export function parseMessage(value: unknown): ClientMessage | null {
  if (value === null || typeof value !== 'object') return null;
  const m = value as Record<string, unknown>;
  const version = whole(m.v, 1000) ? (m.v as number) : -1;
  if (m.t === 'create') return { t: 'create', v: version };
  if (m.t === 'join') return typeof m.code === 'string' ? { t: 'join', v: version, code: m.code } : null;
  if (m.t === 'resume') {
    return typeof m.code === 'string' && typeof m.token === 'string'
      ? { t: 'resume', v: version, code: m.code, token: m.token }
      : null;
  }
  if (m.t === 'ready' || m.t === 'lost' || m.t === 'leave') return { t: m.t };
  if (m.t === 'attack') return whole(m.count, 100) ? { t: 'attack', count: m.count as number } : null;
  if (m.t === 'board') {
    const { cells, incoming, score } = m;
    return typeof cells === 'string' && cells.length === BOARD_CELLS && whole(incoming, 100) && whole(score, 1e9)
      ? { t: 'board', cells, incoming: incoming as number, score: score as number }
      : null;
  }
  return null;
}

interface Options {
  backend: Backend;
  /** This process's name among the replicas. */
  replica: string;
  /** 0 <= n < bound. */
  random: (bound: number) => number;
  token: () => string;
  now?: () => number;
}

interface Held {
  id: string;
  connection: Connection;
  seat: { code: string; side: 0 | 1 } | null;
  /** Messages from one connection are dealt with in the order they came. */
  queue: Promise<unknown>;
}

export async function createRooms({ backend, replica, random, token, now = Date.now }: Options) {
  const held = new Map<Connection, Held>();
  const byId = new Map<string, Held>();
  let count = 0;

  await backend.listen(replica, (id, delivery: Delivery) => {
    const to = byId.get(id);
    if (!to) return;
    if (delivery === 'close') {
      to.seat = null;
      to.connection.close();
      return;
    }
    if (delivery.t === 'peer' && delivery.state === 'gone') to.seat = null;
    to.connection.send(delivery);
  });
  // The sweep tries again each second.
  void backend.beat(replica).catch(() => {});

  const tell = (seat: Seat | null, message: ServerMessage) => {
    if (seat?.connection) backend.deliver(seat.connection, message);
  };
  const otherSide = (side: 0 | 1) => (side === 0 ? 1 : 0);
  const refuse = (at: Held, code: ErrorCode) => at.connection.send({ t: 'error', code });

  const seat = (at: Held): Seat => ({ token: token(), connection: at.id, awaySince: 0, ready: false, wins: 0, owed: [] });
  const newCode = () => Array.from({ length: CODE_LENGTH }, () => CODE_LETTERS[random(CODE_LETTERS.length)]).join('');

  async function start(room: Room) {
    room.playing = true;
    room.touchedAt = now();
    room.startsAt = now() + COUNTDOWN_MS;
    const seed = random(0x7fffffff);
    for (const s of room.seats) {
      s!.ready = false;
      s!.owed = [];
      delete s!.missed;
    }
    await backend.save(room);
    for (const s of room.seats) tell(s, { t: 'start', seed, countdownMs: COUNTDOWN_MS });
  }

  /** Changes the room; the caller saves it. */
  function finish(room: Room, loser: 0 | 1, reason: OverReason) {
    if (!room.playing) return;
    room.playing = false;
    room.touchedAt = now();
    const [a, b] = room.seats as [Seat, Seat];
    (loser === 0 ? b : a).wins++;
    for (const [side, mine, theirs] of [[0, a, b], [1, b, a]] as const) {
      const over: ServerMessage = { t: 'over', won: loser !== side, reason, wins: [mine.wins, theirs.wins] };
      if (mine.connection) tell(mine, over);
      else mine.missed = over;
    }
  }

  /** A player has gone for good: the other wins any game in play and the room closes. */
  async function drop(room: Room, side: 0 | 1) {
    finish(room, side, 'left');
    await backend.remove(room.code);
    tell(room.seats[otherSide(side)], { t: 'peer', state: 'gone' });
  }

  async function enter(at: Held, message: Extract<ClientMessage, { t: 'create' | 'join' | 'resume' }>) {
    if (at.seat) return refuse(at, 'bad-message');
    if (message.v !== PROTOCOL) return refuse(at, 'version');
    if (message.t === 'create') {
      if ((await backend.codes()).length >= MAX_ROOMS) return refuse(at, 'busy');
      const mine = seat(at);
      for (let tries = 0; tries < 20; tries++) {
        const room: Room = { code: newCode(), seats: [mine, null], playing: false, startsAt: 0, touchedAt: now() };
        if (!(await backend.create(room))) continue;
        at.seat = { code: room.code, side: 0 };
        return at.connection.send({ t: 'room', code: room.code, token: mine.token });
      }
      return refuse(at, 'busy');
    }
    const { address } = at.connection;
    if ((await backend.misses(address, now(), false)) >= MAX_MISSES) return refuse(at, 'slow-down');
    const miss = async () => {
      await backend.misses(address, now(), true);
      refuse(at, 'no-room');
    };
    if (!isRoomCode(message.code)) return miss();
    const { code } = message;
    await backend.locked(code, async () => {
      const room = await backend.load(code);
      if (!room) return miss();
      if (message.t === 'join') {
        if (room.seats[1]) return refuse(at, 'full');
        room.seats[1] = seat(at);
        at.seat = { code, side: 1 };
        await backend.hear(code, 0, now());
        await backend.hear(code, 1, now());
        at.connection.send({ t: 'room', code, token: room.seats[1].token });
        return start(room);
      }
      const side = room.seats.findIndex((s) => s?.token === message.token) as -1 | 0 | 1;
      if (side === -1) return miss();
      const mine = room.seats[side]!;
      if (mine.connection) backend.deliver(mine.connection, 'close');
      mine.connection = at.id;
      at.seat = { code, side };
      const { owed, missed } = mine;
      mine.owed = [];
      delete mine.missed;
      await backend.hear(code, side, now());
      await backend.save(room);
      tell(room.seats[otherSide(side)], { t: 'peer', state: 'back' });
      for (const count of owed) at.connection.send({ t: 'attack', count });
      if (missed) at.connection.send(missed);
    });
  }

  async function handle(at: Held, message: ClientMessage): Promise<void> {
    if (message.t === 'create' || message.t === 'join' || message.t === 'resume') return enter(at, message);
    if (!at.seat) return;
    const { code, side } = at.seat;
    const room = await backend.load(code);
    // Valkey has lost the room, say by restarting.
    if (!room) {
      at.seat = null;
      return refuse(at, 'no-room');
    }
    await backend.hear(code, side, now());
    const theirs = room.seats[otherSide(side)];
    // Passing things across changes nothing, so it takes no lock.
    if (message.t === 'board' || (message.t === 'attack' && theirs?.connection)) {
      if (room.playing) tell(theirs, message);
      return;
    }
    await backend.locked(code, async () => {
      const fresh = await backend.load(code);
      if (!fresh) return;
      const mine = fresh.seats[side]!;
      const other = fresh.seats[otherSide(side)];
      if (message.t === 'leave') {
        at.seat = null;
        return drop(fresh, side);
      }
      if (message.t === 'ready') {
        if (fresh.playing || !other) return;
        mine.ready = true;
        tell(other, { t: 'ready' });
        if (other.ready && other.connection) return start(fresh);
      } else if (!fresh.playing || !other) return;
      else if (message.t === 'lost') finish(fresh, side, 'topped');
      else if (other.connection) return tell(other, message);
      else if (other.owed.length < 20) other.owed.push(message.count);
      await backend.save(fresh);
    });
  }

  /** The seat has no connection now; its player has AWAY_MS to come back. */
  async function vacate(room: Room, side: 0 | 1) {
    const mine = room.seats[side]!;
    mine.connection = null;
    mine.awaySince = now();
    mine.ready = false;
    await backend.save(room);
    tell(room.seats[otherSide(side)], { t: 'peer', state: 'away' });
  }

  function heldFor(connection: Connection): Held {
    let at = held.get(connection);
    if (!at) {
      at = { id: `${replica}/${++count}`, connection, seat: null, queue: Promise.resolve() };
      held.set(connection, at);
      byId.set(at.id, at);
    }
    return at;
  }

  const queued = (at: Held, work: () => Promise<unknown>) =>
    (at.queue = at.queue.then(work).catch((error) => {
      console.error(error);
      refuse(at, 'busy');
    }));

  return {
    message(connection: Connection, message: ClientMessage): Promise<unknown> {
      const at = heldFor(connection);
      return queued(at, () => handle(at, message));
    },

    closed(connection: Connection): Promise<unknown> {
      const at = held.get(connection);
      if (!at) return Promise.resolve();
      return queued(at, async () => {
        held.delete(connection);
        byId.delete(at.id);
        if (!at.seat) return;
        const { code, side } = at.seat;
        await backend.locked(code, async () => {
          const room = await backend.load(code);
          // Not if another connection has already taken the seat back.
          if (room && room.seats[side]?.connection === at.id) await vacate(room, side);
        });
      });
    },

    /** Call every second or so, on every replica. */
    async sweep() {
      await backend.beat(replica);
      for (const code of await backend.codes()) {
        await backend.locked(code, async () => {
          const room = await backend.load(code);
          if (!room) return backend.remove(code);
          // A replica that died could not say that its players had gone.
          for (const side of [0, 1] as const) {
            const connection = room.seats[side]?.connection;
            if (connection && !(await backend.isAlive(replicaOf(connection)))) await vacate(room, side);
          }
          const gone = room.seats.findIndex((s) => s && !s.connection && now() - s.awaySince >= AWAY_MS);
          if (gone >= 0) return drop(room, gone as 0 | 1);
          if (room.playing) {
            const heard = await backend.heard(code);
            const idle = ([0, 1] as const).find(
              (side) => room.seats[side]!.connection && now() - Math.max(heard[side], room.startsAt) >= IDLE_MS,
            );
            if (idle === undefined) return;
            finish(room, idle, 'idle');
            return backend.save(room);
          }
          if (now() - room.touchedAt >= ROOM_IDLE_MS) return drop(room, 0);
        });
      }
    },
  };
}

export type Rooms = Awaited<ReturnType<typeof createRooms>>;
