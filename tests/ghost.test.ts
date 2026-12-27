import { describe, expect, it } from 'vitest';
import { decodePace, encodePace, ghostScore, recordPace } from '../src/app/ghost';
import { challengeUrl, readChallenge, withoutChallenge } from '../src/app/share';

describe('ghost', () => {
  it('samples a sprint every five seconds, to the end of it', () => {
    const pace: number[] = [];
    for (let tick = 1; tick <= 12000; tick++) recordPace(pace, 'sprint', tick, tick >= 600 ? 300 : 0);
    expect(pace).toHaveLength(36);
    expect(pace.slice(0, 3)).toEqual([0, 300, 300]);
  });

  it('shows what the ghost had by now, then its final score', () => {
    const pace = [100, 400];
    expect([0, 299, 300, 600, 900].map((t) => ghostScore(pace, 'sprint', t, 900))).toEqual([0, 0, 100, 400, 900]);
  });

  it('travels in a challenge link and back', () => {
    const pace = [0, 100, 100, 10100];
    expect(decodePace(encodePace(pace), 'sprint')).toEqual(pace);
    const url = challengeUrl('https://pokercrash.com/', { mode: 'sprint', seed: 7, score: 10100, pace });
    expect(url).toBe('https://pokercrash.com/?c=1-sprint-7-10100&p=0.1.0.2s');
    expect(readChallenge(new URL(url).search)).toEqual({ mode: 'sprint', seed: 7, score: 10100, pace });
    expect(withoutChallenge(`${new URL(url).search}&debug`)).toBe('?debug');
  });

  it('drops a damaged ghost and keeps the challenge', () => {
    for (const p of ['', 'x!', '1..2', Array(37).fill('1').join('.')]) {
      expect(readChallenge(`?c=1-sprint-7-100&p=${p}`)).toEqual({ mode: 'sprint', seed: 7, score: 100 });
    }
  });
});
