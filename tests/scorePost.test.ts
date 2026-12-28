import { describe, expect, it } from 'vitest';
import { dailyConfig, dailySeed, recordDaily } from '../src/app/daily';
import { replayDaily } from '../src/app/dailyReplay';
import { canPost, postDaily, postScore, scoresUrl, submitScore } from '../src/app/scorePost';
import { loadRun, saveRun } from '../src/app/save';
import { scoreSubmission } from '../src/app/scoreMessage';
import { createSession, type Session } from '../src/app/session';
import { hashState } from '../src/core';

const memory = (entries: Record<string, string> = {}) => ({
  getItem: (key: string) => entries[key] ?? null,
  setItem: (key: string, value: string) => void (entries[key] = value),
});

describe('a resumed run', () => {
  const DAY = 3;
  const start = () => createSession({ seed: dailySeed(DAY), config: dailyConfig(DAY) });
  /** Slides, raises and uses the Swell, until `to` or the end. */
  const play = (session: Session, to = Infinity) => {
    const { state } = session;
    while (!state.over && state.tick < to) {
      if (state.tick % 20 === 0) {
        session.select({ col: (state.tick / 20) % 5, row: (state.tick / 20) % 3 });
        session.slideSelected(1);
        session.swell('slow');
      }
      session.tick(state.tick % 200 < 60);
    }
  };
  /** Through storage and back, as a reload does. */
  const reload = (session: Session, store = memory()) => {
    const { state, bestChain, bestHand, stretches, replay } = session;
    saveRun(DAY, { state, commands: replay.commands, ticks: replay.ticks, bestChain, bestHand, stretches, late: false }, store);
    return createSession({ seed: dailySeed(DAY), ...loadRun(DAY, store)! });
  };

  it('replays as the whole game, like an uninterrupted one', () => {
    const whole = start();
    play(whole);
    let session = reload(start());
    for (const stop of [1, 250, 900]) {
      play(session, stop);
      session = reload(session);
    }
    play(session);
    expect(session.replay).toEqual(whole.replay);
    const run = replayDaily(DAY, scoreSubmission(DAY, session.replay))!;
    expect(hashState(run.state)).toBe(hashState(whole.state));
    expect([run.score, run.chain, run.hand]).toEqual([whole.state.score, whole.bestChain, whole.bestHand]);
    expect([session.stretches, session.survived]).toEqual([whole.stretches, whole.survived]);
  });

  it('shares no inputs with what it was made from', () => {
    const first = start();
    play(first, 100);
    const commands = first.replay.commands;
    const length = commands.length;
    const next = createSession({ seed: dailySeed(DAY), state: structuredClone(first.state), commands, ticks: 100 });
    play(next, 300);
    expect(commands).toHaveLength(length);
  });
});

describe('posting', () => {
  const submission = scoreSubmission(1, { ticks: 1, commands: [] });
  const answer =
    (status: number, body: string = '{"ok":true,"score":1}'): typeof fetch =>
    async () =>
      new Response(body, { status });

  it('sends the submission alone, with no credentials or referrer', async () => {
    let sent: [unknown, RequestInit | undefined] | undefined;
    await submitScore('https://example.test/s', submission, async (url, init) => {
      sent = [url, init];
      return new Response('{"ok":true}', { status: 202 });
    });
    expect(sent![0]).toBe('https://example.test/s');
    expect(sent![1]).toMatchObject({ method: 'POST', credentials: 'omit', referrerPolicy: 'no-referrer' });
    expect(sent![1]!.headers).toEqual({ 'content-type': 'application/json' });
    expect(JSON.parse(sent![1]!.body as string)).toEqual(submission);
  });

  it.each<[number, boolean]>([
    [200, true],
    [202, true],
    [400, true],
    [409, true],
    [413, true],
    [422, true],
    [429, true],
    [403, true],
    [500, false],
    [502, false],
  ])('is done after %i: %s', async (status, done) => {
    expect(await submitScore('https://example.test', submission, answer(status))).toBe(done);
  });

  it('may try again after no answer, a slow one or a strange one', async () => {
    const url = 'https://example.test';
    const offline = async () => {
      throw new TypeError('Failed to fetch');
    };
    expect(await submitScore(url, submission, offline)).toBe(false);
    const never: typeof fetch = (_url, init) =>
      new Promise((_resolve, reject) => init!.signal!.addEventListener('abort', () => reject(init!.signal!.reason)));
    expect(await submitScore(url, submission, never, 10)).toBe(false);
    for (const body of ['<html>', '{}', 'null']) {
      expect(await submitScore(url, submission, answer(200, body))).toBe(false);
    }
  });

  it('tries again until it is done, then stops', async () => {
    const answers = [503, 500, 202, 202];
    let asked = 0;
    const service: typeof fetch = async () => new Response('{"ok":true}', { status: answers[asked++]! });
    await postScore('https://example.test', submission, service, [1, 1, 1]);
    expect(asked).toBe(3);
    asked = 0;
    await postScore('https://example.test', submission, async () => new Response('', { status: (asked++, 503) }), [1, 1]);
    expect(asked).toBe(3);
  });

  it('is only for the counted run, played on time', () => {
    expect([canPost(true, false), canPost(true, true), canPost(false, false), canPost(false, true)]).toEqual([
      true, false, false, false,
    ]);
  });

  it('posts each day once, and nothing without an address', () => {
    const results = {};
    const sent: number[] = [];
    const finish = (url: string, day: number) => {
      const counted = recordDaily(results, day, { score: 100, chain: 1, hand: null, stretches: [] }, false) === 'counted';
      postDaily(url, counted, false, () => ({ ...submission, day }), async (_url, { day: posted }) => void sent.push(posted));
    };
    for (const day of [16, 16, 17]) finish('https://example.test', day);
    finish('', 18);
    expect(sent).toEqual([16, 17]);
  });

  it('takes only a web address', () => {
    expect(scoresUrl('https://example.test/daily-scores')).toBe('https://example.test/daily-scores');
    expect(scoresUrl('http://localhost:8000/s')).toBe('http://localhost:8000/s');
    for (const bad of [undefined, '', '/daily-scores', 'example.test', 'javascript:alert(1)', 'ftp://x']) {
      expect(scoresUrl(bad)).toBe('');
    }
  });
});
