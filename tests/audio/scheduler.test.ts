import { describe, expect, it } from 'vitest';
import { createStepClock } from '../../src/audio/scheduler';

const collect = (): { step: number; time: number; at: number }[] => [];

describe('step clock', () => {
  it('emits every step once, in order, ahead of time, with uneven timer ticks', () => {
    const clock = createStepClock(0.05, 124, 0.2);
    const out = collect();
    let now = 0;
    for (let i = 0; now < 20; i++) {
      clock.pump(now, 0.12, (step, time) => out.push({ step, time, at: now }));
      now += 0.015 + (i % 5) * 0.008;
    }
    out.forEach((e, i) => {
      expect(e.step).toBe(i);
      expect(e.time).toBeCloseTo(clock.timeOf(i), 12);
      expect(e.time).toBeGreaterThanOrEqual(e.at - 0.02);
      expect(e.time).toBeLessThan(e.at + 0.12);
    });
    expect(clock.timeOf(out.length)).toBeGreaterThanOrEqual(20);
  });

  it('does not drift', () => {
    const clock = createStepClock(0, 92, 0);
    expect(clock.timeOf(16 * 1000)).toBeCloseTo((1000 * 4 * 60) / 92, 9);
  });

  it('skips the backlog after a long stall', () => {
    const clock = createStepClock(0, 108, 0.1);
    const out: number[] = [];
    clock.pump(0, 0.12, (s) => out.push(s));
    const before = out.length;
    clock.pump(300, 0.12, (_, time) => {
      expect(time).toBeGreaterThanOrEqual(300);
      out.push(_);
    });
    expect(out.length - before).toBeLessThanOrEqual(2);
    expect(new Set(out).size).toBe(out.length);
  });

  it('finds bar lines', () => {
    const clock = createStepClock(1, 120, 0);
    expect(clock.barAfter(0)).toBe(1);
    expect(clock.barAfter(3)).toBeCloseTo(3);
    expect(clock.barAfter(3.01)).toBeCloseTo(5);
  });
});
