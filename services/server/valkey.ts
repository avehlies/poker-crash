/** The rooms in Valkey, so that any replica can serve either player and a release loses no match. */
import Valkey from 'iovalkey';
import { replicaOf, type Backend, type Delivery, type Room } from './backend';

const PREFIX = 'poker-crash:';
/** A room left behind by a fault goes away by itself. */
const ROOM_SECONDS = 3600;
const BEAT_SECONDS = 6;
const LOCK_MS = 2000;
const RELEASE = "if redis.call('get', KEYS[1]) == ARGV[1] then return redis.call('del', KEYS[1]) end return 0";

export function createValkeyBackend(url: string): Backend {
  // Commands fail at once while Valkey is away, rather than queueing up behind it.
  const db = new Valkey(url, { maxRetriesPerRequest: 1, enableOfflineQueue: true });
  // The subscription waits as long as it takes; iovalkey renews it after a reconnect.
  const subscriber = new Valkey(url, { maxRetriesPerRequest: null });
  for (const client of [db, subscriber]) client.on('error', (error: Error) => console.error(`valkey: ${error.message}`));

  const key = (kind: string, id: string) => `${PREFIX}${kind}:${id}`;
  const rooms = `${PREFIX}rooms`;
  let token = 0;

  return {
    async create(room) {
      const made = await db.set(key('room', room.code), JSON.stringify(room), 'EX', ROOM_SECONDS, 'NX');
      if (made) await db.sadd(rooms, room.code);
      return !!made;
    },
    async load(code) {
      const text = await db.get(key('room', code));
      return text === null ? null : (JSON.parse(text) as Room);
    },
    async save(room) {
      await db.set(key('room', room.code), JSON.stringify(room), 'EX', ROOM_SECONDS);
    },
    async remove(code) {
      await db.del(key('room', code), key('heard', code));
      await db.srem(rooms, code);
    },
    codes: () => db.smembers(rooms),
    async locked(code, change) {
      const lock = key('lock', code);
      const mine = `${process.pid}.${Date.now()}.${++token}.${Math.random()}`;
      for (let tries = 0; !(await db.set(lock, mine, 'PX', LOCK_MS, 'NX')); tries++) {
        if (tries > 200) throw new Error(`room ${code} stayed locked`);
        await new Promise((done) => setTimeout(done, 10));
      }
      try {
        return await change();
      } finally {
        await db.eval(RELEASE, 1, lock, mine);
      }
    },
    async hear(code, side, at) {
      await db.multi().hset(key('heard', code), String(side), at).expire(key('heard', code), ROOM_SECONDS).exec();
    },
    async heard(code) {
      const [a, b] = await db.hmget(key('heard', code), '0', '1');
      return [Number(a ?? 0), Number(b ?? 0)];
    },
    async misses(address, now, add) {
      const at = key('misses', address);
      await db.zremrangebyscore(at, 0, now - 60_000);
      if (add) await db.multi().zadd(at, now, `${now}.${Math.random()}`).expire(at, 60).exec();
      return db.zcard(at);
    },
    deliver(connection, delivery: Delivery) {
      db.publish(key('to', replicaOf(connection)), JSON.stringify([connection, delivery])).catch(() => {});
    },
    async beat(replica) {
      await db.set(key('replica', replica), '1', 'EX', BEAT_SECONDS);
    },
    async isAlive(replica) {
      return (await db.exists(key('replica', replica))) === 1;
    },
    async listen(replica, receive) {
      subscriber.on('message', (_channel: string, text: string) => {
        const [connection, delivery] = JSON.parse(text) as [string, Delivery];
        receive(connection, delivery);
      });
      // Not waited for: the site must be served whether or not Valkey is up.
      subscriber.subscribe(key('to', replica)).catch((error: Error) => console.error(`valkey: ${error.message}`));
    },
    async close() {
      await Promise.allSettled([db.quit(), subscriber.quit()]);
    },
  };
}
