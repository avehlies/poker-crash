import { describe, expect, it } from 'vitest';
import { createRooms, MAX_MISSES, parseMessage, type Connection } from '../../services/versus/rooms';
import { AWAY_MS, COUNTDOWN_MS, IDLE_MS, PROTOCOL, type ServerMessage } from '../../src/versus/protocol';

function setup() {
  let time = 0;
  let n = 0;
  const rooms = createRooms({ now: () => time, random: (bound) => n++ % bound, token: () => `token${n++}` });
  const player = (address = 'a') => {
    const got: ServerMessage[] = [];
    const connection: Connection = { address, send: (m) => got.push(m), close: () => {} };
    const last = <T extends ServerMessage['t']>(t: T) => got.filter((m): m is Extract<ServerMessage, { t: T }> => m.t === t).at(-1);
    return { connection, got, last };
  };
  const pair = () => {
    const [a, b] = [player('a'), player('b')];
    rooms.message(a.connection, { t: 'create', v: PROTOCOL });
    rooms.message(b.connection, { t: 'join', v: PROTOCOL, code: a.last('room')!.code });
    return [a, b] as const;
  };
  return { rooms, player, pair, wait: (ms: number) => { time += ms; rooms.sweep(); } };
}

describe('versus rooms', () => {
  it('pairs two players, deals them one seed and passes attacks across', () => {
    const { rooms, pair, player } = setup();
    const [a, b] = pair();
    expect(a.last('start')).toEqual(b.last('start'));
    rooms.message(a.connection, { t: 'attack', count: 4 });
    expect(b.last('attack')).toEqual({ t: 'attack', count: 4 });
    const third = player('c');
    rooms.message(third.connection, { t: 'join', v: PROTOCOL, code: a.last('room')!.code });
    expect(third.last('error')!.code).toBe('full');
  });

  it('gives the win to whoever is left standing, and starts again when both ask', () => {
    const { rooms, pair } = setup();
    const [a, b] = pair();
    rooms.message(a.connection, { t: 'lost' });
    rooms.message(b.connection, { t: 'lost' });
    expect(a.last('over')).toMatchObject({ won: false, wins: [0, 1] });
    expect(b.last('over')).toMatchObject({ won: true, reason: 'topped', wins: [1, 0] });
    rooms.message(a.connection, { t: 'ready' });
    expect(b.last('ready')).toBeDefined();
    expect(a.got.filter((m) => m.t === 'start')).toHaveLength(1);
    rooms.message(b.connection, { t: 'ready' });
    expect(a.got.filter((m) => m.t === 'start')).toHaveLength(2);
  });

  it('keeps a dropped seat for a while, with what was sent to it', () => {
    const { rooms, pair, player, wait } = setup();
    const [a, b] = pair();
    const { code, token } = b.last('room')!;
    rooms.closed(b.connection);
    expect(a.last('peer')!.state).toBe('away');
    rooms.message(a.connection, { t: 'attack', count: 3 });
    wait(5000);
    const back = player('b');
    rooms.message(back.connection, { t: 'resume', v: PROTOCOL, code, token });
    expect(back.last('attack')!.count).toBe(3);
    expect(a.last('peer')!.state).toBe('back');
    expect(a.last('over')).toBeUndefined();
  });

  it('ends the match when a player does not come back', () => {
    const { rooms, pair, wait } = setup();
    const [a, b] = pair();
    rooms.closed(b.connection);
    wait(AWAY_MS);
    expect(a.last('over')).toMatchObject({ won: true, reason: 'left' });
    expect(a.last('peer')!.state).toBe('gone');
    expect(rooms.size).toBe(0);
  });

  it('ends the match against a game that has stopped sending', () => {
    const { rooms, pair, wait } = setup();
    const [a, b] = pair();
    wait(COUNTDOWN_MS + IDLE_MS - 1);
    rooms.message(a.connection, { t: 'board', cells: '.'.repeat(72), incoming: 0, score: 0 });
    expect(a.last('over')).toBeUndefined();
    wait(1);
    expect(a.last('over')).toMatchObject({ won: true, reason: 'idle' });
    expect(b.last('over')).toMatchObject({ won: false });
  });

  it('turns away old games and people guessing codes', () => {
    const { rooms, player } = setup();
    const old = player('x');
    rooms.message(old.connection, { t: 'create', v: 0 });
    expect(old.last('error')!.code).toBe('version');
    const guesser = player('y');
    for (let i = 0; i <= MAX_MISSES; i++) rooms.message(guesser.connection, { t: 'join', v: PROTOCOL, code: 'ZZZZ' });
    expect(guesser.last('error')!.code).toBe('slow-down');
  });

  it('checks every field of a message', () => {
    expect(parseMessage({ t: 'attack', count: -1 })).toBeNull();
    expect(parseMessage({ t: 'board', cells: 'x', incoming: 0, score: 0 })).toBeNull();
    expect(parseMessage({ t: 'start', seed: 1 })).toBeNull();
    expect(parseMessage({ t: 'join', v: 1, code: 'BCDF', extra: true })).toEqual({ t: 'join', v: 1, code: 'BCDF' });
  });
});
