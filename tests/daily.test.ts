import { afterEach, describe, expect, it, vi } from 'vitest';
import { bestHandOf } from '../src/app/bestHand';
import { currentDay, dailySeed, dailyTheme, dateOfDay, dayNumber, isLate, monthDays, recordDaily, stepMonth, streaks } from '../src/app/daily';
import type { DailyResult } from '../src/app/daily';
import { challengeUrl, readChallenge, shareText, SITE_URL, stretchLine, type Challenge } from '../src/app/share';
import { migrate } from '../src/app/save';
import { playDaily } from './dailyBot';
import type { MatchedHand } from '../src/core';

afterEach(() => void vi.unstubAllEnvs());

describe('day numbers', () => {
  it('follow the local calendar through DST, month and year ends', () => {
    for (const zone of ['America/New_York', 'Australia/Lord_Howe', 'America/Santiago', 'Pacific/Kiritimati']) {
      vi.stubEnv('TZ', zone);
      for (let i = 0; i < 800; i++) {
        for (const [hour, minute] of [[0, 0], [23, 59]] as const) {
          expect(dayNumber(new Date(2026, 11, 26 + i, hour, minute))).toBe(i + 1);
        }
        expect(dayNumber(dateOfDay(i + 1))).toBe(i + 1);
      }
    }
  });
  it('starts at 26 December 2026', () => {
    expect(dayNumber(new Date(2026, 11, 25))).toBe(0);
    expect(currentDay(new Date(2026, 0, 1))).toBe(1);
    expect(currentDay(new Date(2027, 0, 1))).toBe(7);
    expect([isLate(1, 2), isLate(2, 2), isLate(3, 2)]).toEqual([true, false, false]);
  });
  it('gives every day its own seed and rotates the themes', () => {
    const seeds = Array.from({ length: 3000 }, (_, i) => dailySeed(i + 1));
    expect(new Set(seeds).size).toBe(seeds.length);
    // No day's random stream is another's, a few draws along.
    const all = new Set(seeds);
    // Collected and checked once: 600,000 expect() calls are too slow for a CI runner.
    const overlaps = seeds.filter((seed) => {
      for (let k = 1; k <= 200; k++) if (all.has((seed + Math.imul(k, 0x6d2b79f5)) >>> 0)) return true;
      return false;
    });
    expect(overlaps).toEqual([]);
    expect([1, 2, 3, 4, 5].map(dailyTheme)).toEqual(['lowTide', 'kelpMarket', 'stormDrain', 'iceShelf', 'lowTide']);
  });
});

const result = (late = false): DailyResult => ({ score: 1, best: 1, chain: 1, hand: null, late });
const played = (days: number[], late: number[] = []) =>
  Object.fromEntries([...days.map((d) => [d, result()]), ...late.map((d) => [d, result(true)])]);

describe('results', () => {
  it('counts the first run and keeps the best', () => {
    const results: Record<string, DailyResult> = {};
    expect(recordDaily(results, 3, { score: 500, chain: 2, hand: 'flush' }, false)).toBe('counted');
    expect(recordDaily(results, 3, { score: 900, chain: 5, hand: 'straight' }, true)).toBe('practice');
    recordDaily(results, 3, { score: 100, chain: 1, hand: null }, false);
    expect(results[3]).toEqual({ score: 500, best: 900, chain: 2, hand: 'flush', late: false });
  });
  it.each([
    ['nothing', [], [], 0, 0],
    ['today included', [8, 9, 10], [], 3, 3],
    ['today still open', [8, 9], [], 2, 2],
    ['broken', [6, 7, 8], [], 0, 3],
    ['tomorrow too', [9, 10, 11], [], 3, 3],
    ['tomorrow, today open', [7, 8, 9, 11], [], 3, 3],
    ['only tomorrow', [11], [], 1, 1],
    ['late days leave a gap', [6, 7, 10], [8, 9], 1, 2],
  ])('streaks: %s', (_, days, late, current, longest) => {
    expect(streaks(played(days, late), 10)).toEqual({ current, longest, played: days.length + late.length });
  });
  it('lays out months from Monday, within bounds', () => {
    const december = monthDays(2026, 11);
    expect([december.blanks, december.days.length, december.days[25]]).toEqual([1, 31, 1]);
    expect(monthDays(2027, 1)).toMatchObject({ blanks: 0, days: { length: 28, 0: 38 } });
    expect(stepMonth({ year: 2026, month: 11 }, -1, 40)).toBeNull();
    expect(stepMonth({ year: 2026, month: 11 }, 1, 40)).toEqual({ year: 2027, month: 0 });
    expect(stepMonth({ year: 2027, month: 1 }, 1, 40)).toBeNull();
    expect(stepMonth({ year: 2027, month: 0 }, -1, 40)).toEqual({ year: 2026, month: 11 });
  });
  it('ranks the best hand', () => {
    const hand = (type: MatchedHand['type'], length: number) =>
      ({ type, cells: new Array(length).fill({ col: 0, row: 0 }) }) as MatchedHand;
    expect(bestHandOf(null, hand('kind', 3))).toBe('three');
    expect(bestHandOf('three', hand('flush', 4))).toBe('flush');
    expect(bestHandOf('fullHouse', hand('kind', 4))).toBe('fullHouse');
    expect(bestHandOf('fullHouse', hand('kind', 6))).toBe('five');
  });
});

describe('sharing', () => {
  const base = 'https://example.test/poker-crash/?seed=4#x';
  it('round-trips links', () => {
    const challenges: Challenge[] = [
      { mode: 'sprint', seed: 0xffffffff, score: 0 },
      { mode: 'endless', seed: 0, score: 999999999 },
    ];
    for (const challenge of challenges) {
      const url = challengeUrl(base, challenge);
      expect(url).toMatch(/^https:\/\/example\.test\/poker-crash\/\?c=1-[a-z]+-\d+-\d+$/);
      expect(readChallenge(new URL(url).search)).toEqual(challenge);
    }
  });
  it('rejects the rest', () => {
    expect(readChallenge('')).toBeNull();
    expect(readChallenge('?seed=1')).toBeNull();
    const bad = ['', 'x', '2-sprint-1-5', '1-puzzle-1-5', '1-daily-1-5', '1-sprint-1', '1-sprint-1-5-6', '1-sprint--1-5',
      '1-sprint-1-1e3', '1-sprint-1-1000000000', '1-sprint-4294967296-5', '1-sprint-1-5%20', 'a1-sprint-1-5'];
    for (const c of bad) expect(readChallenge(`?c=${c}`), c).toBe('unknown');
  });
  it('writes the text exactly', () => {
    const stretches = [0, 1000, 2500, 5000, 999, 2499];
    // The daily text names the site, whatever address served the game.
    expect(SITE_URL).toBe('https://pokercrash.com');
    expect(shareText({ mode: 'daily', day: 12, score: 4200 }, { hand: 'fullHouse', chain: 3, stretches, streak: 5 }, base)).toBe(
      'Poker Crash 🌊 Daily Tide #12\n💧🐟🐬🐳🐚🐟\n4,200 points · full house · 3-chain · 5-day streak\nCan you beat it? https://pokercrash.com',
    );
    // No emoji line for a result without stretches, no streak of one.
    expect(shareText({ mode: 'daily', day: 1, score: 900 }, { hand: null, chain: 1, streak: 1 }, base)).toBe(
      'Poker Crash 🌊 Daily Tide #1\n900 points\nCan you beat it? https://pokercrash.com',
    );
    const link = 'Same tiles, your turn. Can you beat it? https://example.test/poker-crash/?c=1';
    expect(shareText({ mode: 'sprint', seed: 1, score: 0 }, { hand: null, chain: 1, stretches: [0, 0] }, base)).toBe(
      `Poker Crash 🌊 Sprint\n💧💧🏖️\n0 points\n${link}-sprint-1-0`,
    );
    expect(shareText({ mode: 'endless', seed: 1, score: 7 }, { hand: 'three', chain: 2, stretches }, base)).toBe(
      `Poker Crash 🌊 Endless\n7 points · three of a kind · 2-chain\n${link}-endless-1-7`,
    );
  });
  it('shows each stretch by its points, and where the tide won', () => {
    expect(stretchLine([1, 999, 1000, 4999, 5000, 0])).toBe('🐚🐚🐟🐬🐳💧');
    expect(stretchLine([])).toBe('🏖️');
    expect(stretchLine([0, 0, 0, 0, 0])).toBe('💧💧💧💧💧🏖️');
  });
});

describe('stretches', () => {
  it('add up to the score of a run that lasts', () => {
    const { stretches, survived, state } = playDaily(2, 15);
    expect(state.finished).toBe('time');
    expect(survived).toEqual(stretches);
    expect(stretches).toHaveLength(6);
    expect(stretches.reduce((a, b) => a + b)).toBe(state.score);
  });
  it('stop where the tide won', () => {
    const { survived, state } = playDaily(3, 5, () => true);
    expect(state.finished).toBe('tide');
    expect(survived).toHaveLength(Math.floor((state.tick - 1) / 1800));
    expect(stretchLine(survived).endsWith('🏖️')).toBe(true);
  });
  it('are kept with the counted result only, and checked when loaded', () => {
    const results: Record<string, DailyResult> = {};
    recordDaily(results, 3, { score: 5, chain: 1, hand: null, stretches: [5] }, false);
    recordDaily(results, 3, { score: 9, chain: 1, hand: null, stretches: [9, 0] }, false);
    expect(results[3]!.stretches).toEqual([5]);
    const load = (stretches: unknown) =>
      migrate(JSON.stringify({ progress: { daily: { 3: { ...results[3], stretches } } } })).progress.daily[3]!;
    expect(load([1, 2, 3, 4, 5, 6]).stretches).toEqual([1, 2, 3, 4, 5, 6]);
    expect(load([]).stretches).toEqual([]);
    for (const bad of [undefined, 7, 'x', [1.5], [-1], ['1'], [1, 2, 3, 4, 5, 6, 7]]) {
      expect(load(bad)).toEqual({ score: 5, best: 9, chain: 1, hand: null, late: false });
    }
  });
});
