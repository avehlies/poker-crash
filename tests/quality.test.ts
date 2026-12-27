import { describe, expect, it } from 'vitest';
import { createQuality, SETTLE, WINDOW } from '../src/app/quality';

const run = (quality: ReturnType<typeof createQuality>, ms: number, frames: number) => {
  for (let i = 0; i < frames; i++) quality.drawn(ms);
};

describe('quality', () => {
  it('stays full while frames keep up', () => {
    const quality = createQuality();
    run(quality, 16.7, 2000);
    expect(quality.tier).toBe(0);
  });

  it('steps down one tier at a time, to 2 at most', () => {
    const quality = createQuality();
    run(quality, 40, SETTLE + WINDOW);
    expect(quality.tier).toBe(1);
    run(quality, 40, SETTLE + WINDOW);
    expect(quality.tier).toBe(2);
    run(quality, 40, 1000);
    expect(quality.tier).toBe(2);
  });

  it('ignores the odd hitch and long gaps', () => {
    const quality = createQuality();
    for (let i = 0; i < 1000; i++) quality.drawn(i % 10 === 0 ? 90 : i % 7 === 0 ? 2000 : 16.7);
    expect(quality.tier).toBe(0);
  });

  it('does not blame a display that only refreshes 30 times a second', () => {
    const quality = createQuality();
    for (let i = 0; i < 40; i++) quality.idle(33.3);
    run(quality, 33.4, 1000);
    expect(quality.tier).toBe(0);
  });

  it('obeys the setting', () => {
    const quality = createQuality();
    quality.choose('saver');
    expect(quality.tier).toBe(2);
    quality.choose('full');
    run(quality, 60, 1000);
    expect(quality.tier).toBe(0);
    quality.choose('auto');
    expect(quality.tier).toBe(0);
  });
});
