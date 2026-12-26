import { describe, expect, it } from 'vitest';
import { dailyConfig } from '../src/app/daily';
import { MAX_DAILY_TICKS, parseInputs, replayDaily, SETTLE_TICKS } from '../src/app/dailyReplay';
import { isNicknameId, nickname, NICKNAME_COUNT } from '../src/app/nickname';
import { scoreSubmission } from '../src/app/scoreMessage';
import type { Command } from '../src/core';
import { playDaily } from './dailyBot';

const { timeLimit } = dailyConfig();
/** Raising now and then, and held as time runs out. */
const raise = (tick: number) => tick % 1500 < 60 || tick >= timeLimit - 100;

/** As it reaches the server. */
function sent(day: number, session: ReturnType<typeof playDaily>) {
  return parseInputs(JSON.parse(JSON.stringify(scoreSubmission(day, 0, session.replay))))!;
}

function expected({ state, bestChain, bestHand, replay }: ReturnType<typeof playDaily>) {
  const timeUp = state.finished === 'time';
  return { score: state.score, chain: bestChain, hand: bestHand, timeUp, ticks: replay.ticks, state };
}

describe('replaying a daily run', () => {
  it.each([1, 2, 37, 400])('agrees with the session over three minutes of day %i', (day) => {
    const session = playDaily(day, day * 7 + 1, raise);
    expect(session.state.finished).toBe('time');
    expect(session.replay.ticks).toBeGreaterThanOrEqual(timeLimit);
    expect(session.replay.ticks).toBeLessThan(timeLimit + SETTLE_TICKS);
    expect(session.state.score).toBeGreaterThan(5000);
    expect(replayDaily(day, sent(day, session))).toEqual(expected(session));
    // The commands after time up, which are not sent, change nothing either way.
    expect(replayDaily(day, parseInputs(session.replay)!)).toEqual(expected(session));
  });

  it('agrees when the tide wins', () => {
    const session = playDaily(3, 5, () => true);
    expect(session.state.finished).toBe('tide');
    expect(session.replay.ticks).toBeLessThan(timeLimit);
    expect(replayDaily(3, sent(3, session))).toEqual(expected(session));
  });

  it('rejects runs that do not end on their last tick, and does not credit changed ones', () => {
    const session = playDaily(2, 15);
    const inputs = sent(2, session);
    const real = replayDaily(2, inputs);
    expect(real).not.toBeNull();
    for (const ticks of [1, inputs.ticks - 1, inputs.ticks + 1, MAX_DAILY_TICKS]) {
      const commands = inputs.commands.filter((entry) => entry.tick < ticks);
      expect(replayDaily(2, { ticks, commands }), `${ticks}`).toBeNull();
    }
    const changed = { ...inputs, commands: inputs.commands.slice(20) };
    expect(replayDaily(2, changed)).not.toEqual(real);
    expect(replayDaily(3, inputs)).not.toEqual(real);
  });

  it('parses only well-formed inputs, rebuilding them', () => {
    const move: Command = { type: 'move', col: 0, row: 0, dir: 1 };
    const good = {
      ticks: 10,
      commands: [{ tick: 0, commands: [move, { type: 'raise', held: true }, { type: 'slow' }] }],
      extra: 'dropped',
    };
    const parsed = parseInputs(good)!;
    expect(parsed).toEqual({ ticks: 10, commands: good.commands });
    expect(parsed.commands[0]!.commands[0]).not.toBe(move);

    const entry = (command: unknown) => ({ ticks: 10, commands: [{ tick: 0, commands: [command] }] });
    const at = (...ticks: unknown[]) => ({ ticks: 10, commands: ticks.map((tick) => ({ tick, commands: [move] })) });
    const bad: unknown[] = [
      null, 1, 'x', [], {},
      { ticks: 0, commands: [] },
      { ticks: 1.5, commands: [] },
      { ticks: '10', commands: [] },
      { ticks: MAX_DAILY_TICKS + 1, commands: [] },
      { ticks: 10, commands: {} },
      { ticks: 10, commands: [null] },
      { ticks: 10, commands: [{ tick: 0, commands: [] }] },
      { ticks: 10, commands: [{ tick: 0, commands: new Array(17).fill(move) }] },
      { ticks: 10, commands: [{ tick: 0, commands: [move], more: 1 }] },
      { ticks: 4000, commands: Array.from({ length: 501 }, (_, tick) => ({ tick, commands: new Array(16).fill(move) })) },
      at(10), at(-1), at(0.5), at('1'), at(3, 3), at(4, 2),
      entry(null), entry([]), entry({}), entry({ type: 'fly' }), entry({ type: 'slow', now: true }),
      entry({ type: 'raise' }), entry({ type: 'raise', held: 1 }),
      entry({ type: 'break', col: 6, row: 0 }), entry({ type: 'break', col: 0, row: 12 }),
      entry({ type: 'move', col: 0, row: 0, dir: -1 }), entry({ type: 'move', col: 5, row: 0, dir: 1 }),
      entry({ type: 'move', col: 1, row: 0, dir: 2 }), entry({ type: 'move', col: 1.5, row: 0, dir: 1 }),
      entry({ type: 'move', col: 1, row: 0 }), entry(JSON.parse('{"type":"slow","__proto__":{}}')),
    ];
    for (const value of bad) expect(parseInputs(value), JSON.stringify(value)?.slice(0, 80)).toBeNull();
  });
});

describe('nicknames', () => {
  it('are all different, and only for whole ids in range', () => {
    const names = Array.from({ length: NICKNAME_COUNT }, (_, id) => nickname(id));
    expect(NICKNAME_COUNT).toBe(1024);
    expect(new Set(names).size).toBe(NICKNAME_COUNT);
    expect(names.every((name) => /^[A-Z][a-z]+ [A-Z][a-z]+$/.test(name))).toBe(true);
    for (const id of [-1, NICKNAME_COUNT, 1.5, '1', null]) expect(isNicknameId(id)).toBe(false);
    expect(() => nickname(NICKNAME_COUNT)).toThrow();
  });
});
