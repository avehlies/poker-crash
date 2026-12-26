import { afterEach, describe, expect, it, vi } from 'vitest';
import { createHandler, ipGroup, LIMITS, MAX_BODY_BYTES, type DailyFinished, type Deps } from '../services/intake/handler';
import { replayDaily } from '../src/app/dailyReplay';
import { scoreSubmission } from '../src/app/scoreMessage';
import { playDaily } from './dailyBot';

afterEach(() => void vi.unstubAllEnvs());

/** A short run: the tide wins. */
const session = playDaily(1, 5, () => true);
const submission = (changes: object = {}) => ({ ...scoreSubmission(1, 0, session.replay), ...changes });
const score = session.state.score;

function setup(limits = LIMITS) {
  const counters = new Map<string, number>();
  const items = new Set<string>();
  const published: DailyFinished[] = [];
  const logs: string[] = [];
  const calls: string[] = [];
  const clock = { now: new Date('2026-12-26T12:00:00Z') };
  const state = { failPublish: false };
  const deps: Deps = {
    now: () => clock.now,
    limits,
    log: (message) => logs.push(message),
    publish: async (message) => {
      calls.push('publish');
      if (state.failPublish) throw new Error('secret detail');
      published.push(message);
    },
    store: {
      increment: async (key, limit) => {
        calls.push(key.split('#')[0]!);
        const count = counters.get(key) ?? 0;
        if (count >= limit) return false;
        counters.set(key, count + 1);
        return true;
      },
      putNew: async (key) => {
        calls.push('run');
        if (items.has(key)) return false;
        items.add(key);
        return true;
      },
      delete: async (key) => void items.delete(key),
    },
  };
  const handler = createHandler(deps);
  async function post(body: unknown, ip = '203.0.113.7', base64 = false) {
    const text = typeof body === 'string' ? body : JSON.stringify(body);
    const result = await handler({
      body: base64 ? Buffer.from(text).toString('base64') : text,
      isBase64Encoded: base64,
      requestContext: { http: { sourceIp: ip } },
    });
    return [result.statusCode, JSON.parse(result.body)] as const;
  }
  return { post, counters, items, published, logs, calls, clock, state, handler };
}

declare const Buffer: { from(text: string): { toString(encoding: 'base64'): string } };

const no = (error: string) => ({ ok: false, error });
const yes = { ok: true, score };

describe('score intake', () => {
  it('replays, publishes and answers with the score', async () => {
    const t = setup();
    expect(await t.post(submission())).toEqual([202, yes]);
    const run = replayDaily(1, session.replay)!;
    expect(t.published).toEqual([
      {
        event_type: 'daily.finished',
        occurred_at: '2026-12-26T12:00:00.000Z',
        day: 1,
        name: 'Salty Otter',
        score,
        ...(run.hand ? { hand: expect.any(String) } : {}),
        ...(run.chain > 1 ? { chain: run.chain } : {}),
        time_up: false,
        seconds: Math.floor(session.replay.ticks / 60),
      },
    ]);
    expect(t.calls).toEqual(['ip', 'run', 'total', 'publish']);
    expect(await setup().post(submission(), '203.0.113.7', true)).toEqual([202, yes]);
  });

  it('refuses bad requests before touching the store', async () => {
    const t = setup();
    expect(await t.post('x'.repeat(MAX_BODY_BYTES + 1))).toEqual([413, no('too_large')]);
    expect(await t.post('x'.repeat(MAX_BODY_BYTES + 1), '1.1.1.1', true)).toEqual([413, no('too_large')]);
    expect(await t.post('é'.repeat(MAX_BODY_BYTES / 2 + 1))).toEqual([413, no('too_large')]);
    expect(await t.post('{')).toEqual([400, no('bad_json')]);
    expect(await t.post('null')).toEqual([400, no('bad_version')]);
    expect(await t.post(submission({ v: 2 }))).toEqual([400, no('bad_version')]);
    expect(await t.post(submission({ day: 0 }))).toEqual([400, no('bad_day')]);
    expect(await t.post(submission({ day: '1' }))).toEqual([400, no('bad_day')]);
    expect(await t.post(submission({ name: 'me' }))).toEqual([400, no('bad_name')]);
    expect(await t.post(submission({ ticks: 0 }))).toEqual([400, no('bad_inputs')]);
    expect(await t.post(submission({ day: 9 }))).toEqual([409, no('wrong_day')]);
    expect(t.calls).toEqual([]);
  });

  it('counts attempts per caller before replaying, whatever day is asked for', async () => {
    const t = setup({ attemptsPerIp: 2, postsPerDay: 300 });
    t.clock.now = new Date('2026-12-27T01:00:00Z'); // days 1 and 2 are open
    expect(await t.post(submission({ ticks: 5, commands: [] }))).toEqual([422, no('bad_replay')]);
    t.clock.now = new Date('2026-12-27T11:00:00Z'); // and now 3
    expect(await t.post(submission({ day: 2 }))).toEqual([422, no('bad_replay')]);
    for (const day of [1, 2, 3]) expect(await t.post(submission({ day }))).toEqual([429, no('slow_down')]);
    expect(await t.post(submission(), '198.51.100.1')).toEqual([202, yes]);
    expect([...t.counters.keys()].join()).not.toContain('203.0.113.7');
    t.clock.now = new Date('2026-12-28T00:00:00Z');
    expect(await t.post(submission({ day: 3 }))).toEqual([422, no('bad_replay')]);
  });

  it('groups IPv6 callers by /64', async () => {
    expect(ipGroup('203.0.113.7')).toBe('203.0.113.7');
    expect(ipGroup('::ffff:203.0.113.7')).toBe('203.0.113.7');
    expect(ipGroup('2001:0DB8:0:1:aaaa:bbbb:cccc:dddd')).toBe('2001:db8:0:1');
    expect(ipGroup('2001:db8::1')).toBe('2001:db8:0:0');
    expect(ipGroup('2001:db8:0:1::')).toBe('2001:db8:0:1');
    expect(ipGroup('::1')).toBe('0:0:0:0');
    const t = setup({ attemptsPerIp: 1, postsPerDay: 300 });
    expect((await t.post(submission(), '2001:db8::1'))[0]).toBe(202);
    expect((await t.post(submission(), '2001:db8::2'))[0]).toBe(429);
    expect((await t.post(submission(), '2001:db8:0:1::2'))[0]).toBe(200);
  });

  it('posts a run once, under one name, however it is written', async () => {
    const t = setup();
    const full = playDaily(1, 8);
    const sent = scoreSubmission(1, 0, full.replay);
    const first = { ok: true, score: full.state.score };
    expect(await t.post(sent)).toEqual([202, first]);
    expect(await t.post({ ...sent, name: 5 })).toEqual([200, first]);
    const reordered = sent.commands.map(({ tick, commands }) => ({ commands, tick }));
    expect(await t.post({ ...sent, commands: reordered }, '198.51.100.1')).toEqual([200, first]);
    // Commands after time up do nothing, so they do not make it a new run.
    expect(sent.ticks - 1).toBeGreaterThanOrEqual(10800);
    const padded = [...sent.commands, { tick: sent.ticks - 1, commands: [{ type: 'slow' }] }];
    expect(await t.post({ ...sent, commands: padded })).toEqual([200, first]);
    // Neither does Slow without the Swell to pay for it.
    const idle = Array.from({ length: 60 }, (_, tick) => tick).find((n) => !sent.commands.some((c) => c.tick === n))!;
    const noop = [...sent.commands, { tick: idle, commands: [{ type: 'slow' }] }].sort((a, b) => a.tick - b.tick);
    expect(await t.post({ ...sent, commands: noop })).toEqual([200, first]);
    expect(t.published).toHaveLength(1);
  });

  it('caps the posts of a server day', async () => {
    const t = setup({ attemptsPerIp: 20, postsPerDay: 0 });
    expect(await t.post(submission())).toEqual([429, no('full')]);
    expect(t.items.size).toBe(0);
    expect(t.published).toEqual([]);
  });

  it('lets a failed publish be retried', async () => {
    const t = setup();
    t.state.failPublish = true;
    expect(await t.post(submission())).toEqual([502, no('publish_failed')]);
    t.state.failPublish = false;
    expect(await t.post(submission())).toEqual([202, yes]);
    expect(t.logs).toEqual(['publish failed: Error']);
  });

  it('answers 500 without quoting anything when the store fails', async () => {
    const logs: string[] = [];
    const handler = createHandler({
      now: () => new Date('2026-12-26T12:00:00Z'),
      limits: LIMITS,
      log: (message) => logs.push(message),
      publish: async () => {},
      store: {
        increment: () => Promise.reject(new Error('203.0.113.7')),
        putNew: async () => true,
        delete: async () => {},
      },
    });
    const event = { body: JSON.stringify(submission()), requestContext: { http: { sourceIp: '203.0.113.7' } } };
    expect((await handler(event)).statusCode).toBe(500);
    expect(logs).toEqual(['failed: Error']);
  });

  it.each(['UTC', 'Pacific/Kiritimati', 'America/Adak'])('takes any day that is today somewhere (TZ %s)', async (zone) => {
    vi.stubEnv('TZ', zone);
    const t = setup({ attemptsPerIp: 1000, postsPerDay: 300 });
    const open = async (now: string) => {
      t.clock.now = new Date(now);
      const days: number[] = [];
      for (let day = 1; day <= 6; day++) if ((await t.post(submission({ day })))[0] !== 409) days.push(day);
      return days;
    };
    // UTC+14 reaches the next date at 10:00 UTC, and UTC-12 leaves the last one at 12:00 UTC.
    expect(await open('2026-12-27T09:59:59Z')).toEqual([1, 2]);
    expect(await open('2026-12-27T10:00:00Z')).toEqual([1, 2, 3]);
    expect(await open('2026-12-27T11:59:59Z')).toEqual([1, 2, 3]);
    expect(await open('2026-12-27T12:00:00Z')).toEqual([2, 3]);
    // Before #1 the game offers #1.
    expect(await open('2026-12-20T12:00:00Z')).toEqual([1]);
  });
});
