/**
 * The rooms, apart from the network: two seats each, held in memory. A restart
 * ends every match.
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

interface Seat {
  token: string;
  connection: Connection | null;
  awaySince: number;
  heardAt: number;
  ready: boolean;
  wins: number;
  /** Attacks that came while this player was away. */
  owed: number[];
  /** A result that came while this player was away. */
  missed?: ServerMessage;
}

interface Room {
  code: string;
  seats: [Seat, Seat?];
  playing: boolean;
  touchedAt: number;
}

interface Options {
  now?: () => number;
  /** 0 <= n < bound. */
  random?: (bound: number) => number;
  token?: () => string;
}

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

export function createRooms({ now = Date.now, random, token }: Required<Pick<Options, 'random' | 'token'>> & Options) {
  const rooms = new Map<string, Room>();
  const seated = new Map<Connection, { room: Room; side: 0 | 1 }>();
  const misses = new Map<string, number[]>();

  const seat = (connection: Connection): Seat => ({
    token: token(),
    connection,
    awaySince: 0,
    heardAt: now(),
    ready: false,
    wins: 0,
    owed: [],
  });

  const refuse = (connection: Connection, code: ErrorCode) => connection.send({ t: 'error', code });

  function newCode(): string {
    for (;;) {
      const code = Array.from({ length: CODE_LENGTH }, () => CODE_LETTERS[random(CODE_LETTERS.length)]).join('');
      if (!rooms.has(code)) return code;
    }
  }

  function start(room: Room) {
    room.playing = true;
    room.touchedAt = now();
    const seed = random(0x7fffffff);
    for (const s of room.seats) {
      s!.ready = false;
      s!.owed = [];
      delete s!.missed;
      s!.heardAt = now() + COUNTDOWN_MS;
      s!.connection?.send({ t: 'start', seed, countdownMs: COUNTDOWN_MS });
    }
  }

  function finish(room: Room, loser: 0 | 1, reason: OverReason) {
    if (!room.playing) return;
    room.playing = false;
    room.touchedAt = now();
    const [a, b] = room.seats as [Seat, Seat];
    (loser === 0 ? b : a).wins++;
    for (const [side, mine, theirs] of [[0, a, b], [1, b, a]] as const) {
      const over: ServerMessage = { t: 'over', won: loser !== side, reason, wins: [mine.wins, theirs.wins] };
      if (mine.connection) mine.connection.send(over);
      else mine.missed = over;
    }
  }

  /** A player has gone for good: the other wins any game in play and the room closes. */
  function drop(room: Room, side: 0 | 1) {
    finish(room, side, 'left');
    rooms.delete(room.code);
    room.seats.forEach((s, i) => {
      if (!s?.connection) return;
      seated.delete(s.connection);
      if (i !== side) s.connection.send({ t: 'peer', state: 'gone' });
    });
  }

  const peer = (room: Room, side: 0 | 1) => room.seats[side === 0 ? 1 : 0];

  function missed(address: string): boolean {
    const recent = (misses.get(address) ?? []).filter((at) => now() - at < 60_000);
    misses.set(address, recent);
    return recent.length >= MAX_MISSES;
  }

  function enter(connection: Connection, message: Extract<ClientMessage, { t: 'create' | 'join' | 'resume' }>) {
    if (seated.has(connection)) return refuse(connection, 'bad-message');
    if (message.v !== PROTOCOL) return refuse(connection, 'version');
    if (message.t === 'create') {
      if (rooms.size >= MAX_ROOMS) return refuse(connection, 'busy');
      const room: Room = { code: newCode(), seats: [seat(connection)], playing: false, touchedAt: now() };
      rooms.set(room.code, room);
      seated.set(connection, { room, side: 0 });
      return connection.send({ t: 'room', code: room.code, token: room.seats[0].token });
    }
    if (missed(connection.address)) return refuse(connection, 'slow-down');
    const room = isRoomCode(message.code) ? rooms.get(message.code) : undefined;
    const side = message.t === 'resume' ? room?.seats.findIndex((s) => s?.token === message.token) : undefined;
    if (!room || side === -1) {
      misses.get(connection.address)!.push(now());
      return refuse(connection, 'no-room');
    }
    if (message.t === 'join') {
      if (room.seats[1]) return refuse(connection, 'full');
      room.seats[1] = seat(connection);
      seated.set(connection, { room, side: 1 });
      connection.send({ t: 'room', code: room.code, token: room.seats[1].token });
      return start(room);
    }
    const mine = room.seats[side as 0 | 1]!;
    if (mine.connection) {
      seated.delete(mine.connection);
      mine.connection.close();
    }
    mine.connection = connection;
    mine.heardAt = now();
    seated.set(connection, { room, side: side as 0 | 1 });
    peer(room, side as 0 | 1)?.connection?.send({ t: 'peer', state: 'back' });
    for (const count of mine.owed.splice(0)) connection.send({ t: 'attack', count });
    if (mine.missed) connection.send(mine.missed);
    delete mine.missed;
  }

  return {
    get size() {
      return rooms.size;
    },

    message(connection: Connection, message: ClientMessage) {
      if (message.t === 'create' || message.t === 'join' || message.t === 'resume') return enter(connection, message);
      const at = seated.get(connection);
      if (!at) return;
      const { room, side } = at;
      const mine = room.seats[side]!;
      const other = peer(room, side);
      mine.heardAt = Math.max(mine.heardAt, now());
      if (message.t === 'leave') {
        seated.delete(connection);
        mine.connection = null;
        drop(room, side);
      } else if (message.t === 'ready') {
        if (room.playing || !other) return;
        mine.ready = true;
        other.connection?.send({ t: 'ready' });
        if (other.ready && other.connection) start(room);
      } else if (!room.playing || !other) return;
      else if (message.t === 'lost') finish(room, side, 'topped');
      else if (message.t === 'board') other.connection?.send(message);
      else if (other.connection) other.connection.send(message);
      else if (other.owed.length < 20) other.owed.push(message.count);
    },

    closed(connection: Connection) {
      const at = seated.get(connection);
      if (!at) return;
      seated.delete(connection);
      const { room, side } = at;
      const mine = room.seats[side]!;
      mine.connection = null;
      mine.awaySince = now();
      mine.ready = false;
      peer(room, side)?.connection?.send({ t: 'peer', state: 'away' });
    },

    /** Call every second or so. */
    sweep() {
      for (const [address, times] of misses) if (times.every((at) => now() - at >= 60_000)) misses.delete(address);
      for (const room of [...rooms.values()]) {
        const gone = room.seats.findIndex((s) => s && !s.connection && now() - s.awaySince >= AWAY_MS);
        if (gone >= 0) drop(room, gone as 0 | 1);
        else if (room.playing) {
          const idle = room.seats.findIndex((s) => s!.connection && now() - s!.heardAt >= IDLE_MS);
          if (idle >= 0) finish(room, idle as 0 | 1, 'idle');
        } else if (now() - room.touchedAt >= ROOM_IDLE_MS) drop(room, 0);
      }
    },
  };
}

export type Rooms = ReturnType<typeof createRooms>;
