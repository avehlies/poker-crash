/**
 * The rooms, with two replicas and a player on each. In memory always; in Valkey
 * too when `VALKEY_URL` names one, as CI does.
 */
import { afterEach, describe, expect, it } from 'vitest';
import { createMemoryBackend, type Backend } from '../../services/server/backend';
import { createRooms, MAX_MISSES, parseMessage, type Connection, type Rooms } from '../../services/server/rooms';
import { createValkeyBackend } from '../../services/server/valkey';
import { AWAY_MS, COUNTDOWN_MS, IDLE_MS, PROTOCOL, type ServerMessage } from '../../src/versus/protocol';

const url = (globalThis as unknown as { process: { env: Record<string, string | undefined> } }).process.env.VALKEY_URL;
const kinds: [string, () => () => Backend][] = [
  ['memory', () => {
    const shared = createMemoryBackend();
    return () => shared;
  }],
  ...(url ? ([['Valkey', () => () => createValkeyBackend(url)]] as [string, () => () => Backend][]) : []),
];

describe.each(kinds)('versus rooms in %s', (_kind, store) => {
  const opened: Backend[] = [];
  let test = 0;
  afterEach(async () => {
    for (const backend of opened.splice(0)) {
      for (const code of await backend.codes()) await backend.remove(code);
      await backend.close();
    }
  });

  async function setup() {
    let time = 1_000_000;
    let n = test++ * 1000 + Math.floor(Math.random() * 1e6);
    const connect = store();
    const run = `${Date.now()}-${test}`;
    const replica = async (name: string) => {
      const backend = connect();
      opened.push(backend);
      return createRooms({ backend, replica: `${name}-${run}`, now: () => time, random: (bound) => n++ % bound, token: () => `token${n++}` });
    };
    const [one, two] = [await replica('one'), await replica('two')];
    /** Lets messages published to the other replica arrive. */
    const settle = () => new Promise((done) => setTimeout(done, url ? 40 : 0));

    const player = (rooms: Rooms, address = `${run}-a`) => {
      const got: ServerMessage[] = [];
      const connection: Connection = { address, send: (m) => got.push(m), close: () => {} };
      const last = <T extends ServerMessage['t']>(t: T) => got.filter((m): m is Extract<ServerMessage, { t: T }> => m.t === t).at(-1);
      const say = async (message: unknown) => {
        await rooms.message(connection, parseMessage(message)!);
        await settle();
      };
      const drop = async () => {
        await rooms.closed(connection);
        await settle();
      };
      return { got, last, say, drop };
    };
    const pair = async () => {
      const [a, b] = [player(one), player(two, `${run}-b`)];
      await a.say({ t: 'create', v: PROTOCOL });
      await b.say({ t: 'join', v: PROTOCOL, code: a.last('room')!.code });
      return [a, b] as const;
    };
    const wait = async (ms: number) => {
      time += ms;
      await one.sweep();
      await two.sweep();
      await settle();
    };
    return { one, two, player, pair, wait };
  }

  it('pairs players on two replicas, deals them one seed and passes things across', async () => {
    const { one, pair, player } = await setup();
    const [a, b] = await pair();
    expect(a.last('start')).toEqual(b.last('start'));
    await a.say({ t: 'attack', count: 4 });
    expect(b.last('attack')).toEqual({ t: 'attack', count: 4 });
    await b.say({ t: 'board', cells: '.'.repeat(72), incoming: 1, score: 2 });
    expect(a.last('board')!.score).toBe(2);
    const third = player(one);
    await third.say({ t: 'join', v: PROTOCOL, code: a.last('room')!.code });
    expect(third.last('error')!.code).toBe('full');
  });

  it('gives the win to whoever is left standing, and starts again when both ask', async () => {
    const { pair } = await setup();
    const [a, b] = await pair();
    await a.say({ t: 'lost' });
    await b.say({ t: 'lost' });
    expect(a.last('over')).toMatchObject({ won: false, wins: [0, 1] });
    expect(b.last('over')).toMatchObject({ won: true, reason: 'topped', wins: [1, 0] });
    await a.say({ t: 'ready' });
    expect(b.last('ready')).toBeDefined();
    expect(a.got.filter((m) => m.t === 'start')).toHaveLength(1);
    await b.say({ t: 'ready' });
    expect(a.got.filter((m) => m.t === 'start')).toHaveLength(2);
  });

  it('lets a dropped player come back on the other replica, with what was sent to them', async () => {
    const { one, pair, player, wait } = await setup();
    const [a, b] = await pair();
    const { code, token } = b.last('room')!;
    await b.drop();
    expect(a.last('peer')!.state).toBe('away');
    await a.say({ t: 'attack', count: 3 });
    await wait(5000);
    const back = player(one);
    await back.say({ t: 'resume', v: PROTOCOL, code, token });
    expect(back.last('attack')!.count).toBe(3);
    expect(a.last('peer')!.state).toBe('back');
    expect(a.last('over')).toBeUndefined();
  });

  it('ends the match when a player does not come back', async () => {
    const { pair, wait } = await setup();
    const [a, b] = await pair();
    await b.drop();
    await wait(AWAY_MS);
    expect(a.last('over')).toMatchObject({ won: true, reason: 'left' });
    expect(a.last('peer')!.state).toBe('gone');
  });

  it('ends the match against a game that has stopped sending', async () => {
    const { pair, wait } = await setup();
    const [a, b] = await pair();
    await wait(COUNTDOWN_MS + IDLE_MS - 1);
    await a.say({ t: 'board', cells: '.'.repeat(72), incoming: 0, score: 0 });
    expect(a.last('over')).toBeUndefined();
    await wait(1);
    expect(a.last('over')).toMatchObject({ won: true, reason: 'idle' });
    expect(b.last('over')).toMatchObject({ won: false });
  });

  it('turns away old games and people guessing codes', async () => {
    const { one, player } = await setup();
    const old = player(one, 'x');
    await old.say({ t: 'create', v: 0 });
    expect(old.last('error')!.code).toBe('version');
    const guesser = player(one, `guesser-${Date.now()}-${test}`);
    for (let i = 0; i <= MAX_MISSES; i++) await guesser.say({ t: 'join', v: PROTOCOL, code: 'ZZZZ' });
    expect(guesser.last('error')!.code).toBe('slow-down');
  });
});

describe('a message', () => {
  it('is checked field by field', () => {
    expect(parseMessage({ t: 'attack', count: -1 })).toBeNull();
    expect(parseMessage({ t: 'board', cells: 'x', incoming: 0, score: 0 })).toBeNull();
    expect(parseMessage({ t: 'start', seed: 1 })).toBeNull();
    expect(parseMessage({ t: 'join', v: 1, code: 'BCDF', extra: true })).toEqual({ t: 'join', v: 1, code: 'BCDF' });
  });
});
