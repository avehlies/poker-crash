import { describe, expect, it } from 'vitest';
import { challengeView, outcome, tooFarAhead } from '../src/app/challengeView';
import { readChallenge, withoutChallenge } from '../src/app/share';

describe('a friend’s challenge', () => {
  it('leaves the rest of the address alone', () => {
    expect(withoutChallenge('?c=1-sprint-4-5')).toBe('');
    expect(withoutChallenge('?seed=1&c=1-sprint-4-5&debug&draw=60000')).toBe('?seed=1&debug&draw=60000');
    expect(withoutChallenge('?cat=1&c&debug=')).toBe('?cat=1&debug=');
    expect(withoutChallenge('')).toBe('');
    expect(readChallenge(withoutChallenge('?c=nonsense&c=1-sprint-4-5'))).toBe(null);
  });

  it('allows a tide one day ahead and no more', () => {
    expect(tooFarAhead({ mode: 'daily', day: 11, score: 1 }, 10)).toBe(false);
    expect(tooFarAhead({ mode: 'daily', day: 12, score: 1 }, 10)).toBe(true);
    expect(tooFarAhead({ mode: 'sprint', seed: 4000, score: 1 }, 10)).toBe(false);
  });

  it('says what it is', () => {
    const daily = { mode: 'daily', day: 12, score: 18450 } as const;
    expect(challengeView(daily, false, false)).toEqual({
      what: 'Daily Tide #12',
      target: '18,450',
      rule: 'Same tiles, same tide. Three minutes.',
      note: '',
      notice: '',
      play: 'Take it on',
    });
    expect(challengeView(daily, false, true).play).toBe('Resume your run');
    expect(challengeView(daily, false, false, 'Posts.').notice).toBe('Posts.');
    expect(challengeView(daily, true, false, 'Posts.').notice).toBe('');
    expect(challengeView(daily, true, false).note).toBe('You’ve played this one, so this run is practice.');
    expect(challengeView({ mode: 'endless', seed: 1, score: 5 }, false, false)).toMatchObject({
      what: 'Endless',
      rule: 'Same tiles, same tide.',
    });
  });

  it('says who won', () => {
    expect(outcome(5001, 5000, 'Time!')).toMatchObject({ beaten: true, title: 'You beat it!' });
    expect(outcome(5000, 5000, 'Time!')).toMatchObject({ beaten: false, title: 'Dead level.' });
    expect(outcome(4500, 5000, 'Time!')).toMatchObject({ title: 'So close', line: '500 short. The tide will be back.' });
    expect(outcome(4499, 5000, 'Time!').title).toBe('Time!');
    expect(outcome(1000, 2250, 'The tide won').line).toBe('1,250 short. The tide will be back.');
  });
});
