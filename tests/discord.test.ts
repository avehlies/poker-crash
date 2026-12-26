import { describe, expect, it } from 'vitest';
import { dailyConfig, dailySeed } from '../src/app/daily';
import { replayDaily } from '../src/app/dailyReplay';
import { canPost, dealNickname, resultItems, scoresUrl, statusText, submitScore, type Outcome } from '../src/app/discord';
import { NICKNAME_COUNT, nickname } from '../src/app/nickname';
import { defaultSettings, loadRun, migrate, saveRun } from '../src/app/save';
import { scoreSubmission } from '../src/app/scoreMessage';
import { createSession, type Session } from '../src/app/session';
import { hashState } from '../src/core';

const memory = (entries: Record<string, string> = {}) => ({
  getItem: (key: string) => entries[key] ?? null,
  setItem: (key: string, value: string) => void (entries[key] = value),
});

describe('a resumed run', () => {
  const DAY = 3;
  const start = () => createSession({ seed: dailySeed(DAY), config: dailyConfig() });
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
    const { state, bestChain, bestHand, replay } = session;
    saveRun(DAY, { state, commands: replay.commands, ticks: replay.ticks, bestChain, bestHand, late: false }, store);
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
    const run = replayDaily(DAY, scoreSubmission(DAY, 0, session.replay))!;
    expect(hashState(run.state)).toBe(hashState(whole.state));
    expect([run.score, run.chain, run.hand]).toEqual([whole.state.score, whole.bestChain, whole.bestHand]);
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

describe('consent in the settings', () => {
  const settings = (stored: object) => migrate(JSON.stringify({ settings: stored })).settings;
  it('is not given until chosen, and needs a name', () => {
    expect(defaultSettings()).toMatchObject({ discord: 'ask', nickname: null });
    expect(settings({ music: 30 })).toMatchObject({ music: 30, discord: 'ask', nickname: null });
    expect(settings({ discord: 'on', nickname: 5 })).toMatchObject({ discord: 'on', nickname: 5 });
    expect(settings({ discord: 'off', nickname: 5 })).toMatchObject({ discord: 'off', nickname: 5 });
    expect(settings({ discord: 'on' })).toMatchObject({ discord: 'ask' });
    for (const bad of [-1, 1.5, NICKNAME_COUNT, '3']) {
      expect(settings({ discord: 'on', nickname: bad })).toMatchObject({ discord: 'ask', nickname: null });
    }
    expect(settings({ discord: true })).toMatchObject({ discord: 'ask' });
  });
});

describe('posting', () => {
  const submission = scoreSubmission(1, 0, { ticks: 1, commands: [] });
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

  it.each<[number, Outcome]>([
    [200, 'posted'],
    [202, 'posted'],
    [400, 'unchecked'],
    [409, 'unchecked'],
    [413, 'unchecked'],
    [422, 'unchecked'],
    [429, 'full'],
    [403, 'turnedAway'],
    [500, 'unreachable'],
    [502, 'unreachable'],
  ])('reads %i as %s', async (status, outcome) => {
    expect(await submitScore('https://example.test', submission, answer(status))).toBe(outcome);
  });

  it('may try again after no answer, a slow one or a strange one', async () => {
    const url = 'https://example.test';
    const offline = async () => {
      throw new TypeError('Failed to fetch');
    };
    expect(await submitScore(url, submission, offline)).toBe('unreachable');
    const never: typeof fetch = (_url, init) =>
      new Promise((_resolve, reject) => init!.signal!.addEventListener('abort', () => reject(init!.signal!.reason)));
    expect(await submitScore(url, submission, never, 10)).toBe('unreachable');
    for (const body of ['<html>', '{}', 'null']) {
      expect(await submitScore(url, submission, answer(200, body))).toBe('unreachable');
    }
  });

  it('says what happened', () => {
    expect(statusText(null, 0)).toBe('');
    expect(statusText('posted', 0)).toBe(`Posted to Discord as ${nickname(0)}.`);
    expect(statusText('full', 0)).toBe('Discord has had enough scores for today.');
  });

  it('is only for the counted run, played on time', () => {
    expect([canPost(true, false), canPost(true, true), canPost(false, false), canPost(false, true)]).toEqual([
      true, false, false, false,
    ]);
  });

  it('offers to post or retry, never as the first item', () => {
    const items = [{ action: 'share', label: 'Share' }, { action: 'quit', label: 'Title' }];
    const labels = (status: Parameters<typeof resultItems>[1], list = items) => resultItems(list, status).map((i) => i.label);
    expect(labels(null)).toEqual(['Share', 'Post to Discord', 'Title']);
    expect(labels('unreachable')).toEqual(['Share', 'Try again', 'Title']);
    expect(labels('unreachable', [{ action: 'restart', label: 'Try again' }])).toEqual(['Try again', 'Post again']);
    for (const status of ['posting', 'posted', 'full', 'unchecked', 'turnedAway'] as const) expect(resultItems(items, status)).toBe(items);
  });

  it('takes only a web address', () => {
    expect(scoresUrl('https://example.test/daily-scores')).toBe('https://example.test/daily-scores');
    expect(scoresUrl('http://localhost:8000/s')).toBe('http://localhost:8000/s');
    for (const bad of [undefined, '', '/daily-scores', 'example.test', 'javascript:alert(1)', 'ftp://x']) {
      expect(scoresUrl(bad)).toBe('');
    }
  });

  it('never deals the name just shown', () => {
    for (const random of [() => 0, () => 0.999999]) {
      for (const previous of [0, NICKNAME_COUNT - 1]) {
        const id = dealNickname(previous, random);
        expect(id).not.toBe(previous);
        expect(() => nickname(id)).not.toThrow();
      }
    }
    expect(dealNickname(null, () => 0.999999)).toBe(NICKNAME_COUNT - 1);
  });
});
