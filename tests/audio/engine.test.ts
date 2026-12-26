import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createEngine, layerGains } from '../../src/audio/engine';
import { createAudio, LOOKAHEAD } from '../../src/audio';
import { createFakeContext } from './fake';

type Fake = ReturnType<typeof createFakeContext>;
const asContext = (fake: Fake) => fake as unknown as AudioContext;

function setup(fake = createFakeContext()) {
  const audio = createAudio({ createContext: () => asContext(fake), gestureTarget: null });
  return { fake, audio };
}

/** Advances timers and the audio clock together, only while the context runs. */
async function run(fake: Fake, seconds: number) {
  for (let ms = 0; ms < seconds * 1000; ms += LOOKAHEAD.timerMs) {
    if (fake.state === 'running') fake.currentTime += LOOKAHEAD.timerMs / 1000;
    await vi.advanceTimersByTimeAsync(LOOKAHEAD.timerMs);
  }
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe('createAudio', () => {
  it('is silent and harmless without Web Audio', () => {
    const audio = createAudio();
    expect(() => {
      audio.unlock();
      audio.setTheme('lowTide');
      audio.setIntensity(1);
      audio.setDanger(true);
      audio.play('crash');
      audio.handleEvents([{ type: 'gameOver' }]);
      audio.pause();
      audio.resume();
      audio.setVolumes({ music: 2 });
      audio.mute();
      audio.dispose();
    }).not.toThrow();
    expect(audio.status()).toBe('unavailable');
  });

  it('gives up quietly if the context cannot be made', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const audio = createAudio({
      createContext: () => {
        throw new Error('no device');
      },
      gestureTarget: null,
    });
    expect(() => audio.unlock()).not.toThrow();
    expect(audio.status()).toBe('unavailable');
    warn.mockRestore();
  });

  it('queues nothing while locked and starts cleanly on a later gesture', async () => {
    const fake = createFakeContext('suspended');
    fake.allowResume = false;
    const target = new EventTarget();
    const audio = createAudio({ createContext: () => asContext(fake), gestureTarget: target });
    audio.setTheme('stormDrain');
    audio.setIntensity(0.9);
    audio.unlock(); // e.g. a controller button, which the browser may not count
    for (let i = 0; i < 50; i++) audio.play('kind');
    await run(fake, 10);
    expect(audio.status()).toBe('locked');
    expect(fake.starts.length).toBe(1); // only the silent unlock buffer
    fake.allowResume = true;
    target.dispatchEvent(new Event('keydown'));
    await vi.advanceTimersByTimeAsync(0);
    expect(audio.status()).toBe('running');
    expect(fake.starts.filter((s) => s.at < 0.2).length).toBeLessThan(30);
    audio.dispose();
  });

  it('does not burst after a long suspension or a stalled timer', async () => {
    const { fake, audio } = setup();
    audio.setTheme('kelpMarket');
    audio.setIntensity(0.9);
    audio.unlock();
    await run(fake, 3);
    for (const jump of [0, 120]) {
      fake.state = 'suspended';
      await run(fake, 5);
      const before = fake.starts.length;
      fake.state = 'running';
      fake.currentTime += jump;
      await run(fake, 0.025);
      expect(fake.starts.length - before).toBeLessThan(30);
      for (const s of fake.starts.slice(before)) expect(s.at).toBeGreaterThanOrEqual(fake.currentTime - 0.03);
    }
    audio.dispose();
  });

  it('pauses by suspending, stays quiet, and lets menu sounds through', async () => {
    const { fake, audio } = setup();
    audio.setTheme('lowTide');
    audio.unlock();
    await run(fake, 1);
    audio.pause();
    await run(fake, 1);
    expect(fake.state).toBe('suspended');
    const before = fake.starts.length;
    audio.play('crash');
    await run(fake, 1);
    expect(fake.starts.length).toBe(before);
    audio.play('menuMove');
    await vi.advanceTimersByTimeAsync(0);
    expect(fake.starts.length).toBeGreaterThan(before);
    await run(fake, 1);
    expect(fake.state).toBe('suspended');
    audio.resume();
    await run(fake, 1);
    expect(audio.status()).toBe('running');
    audio.dispose();
    expect(fake.state).toBe('closed');
  });

  it('clamps volumes', () => {
    const { fake, audio } = setup();
    audio.unlock();
    audio.setVolumes({ music: 7, effects: -3 });
    audio.setVolumes({ music: Number.NaN });
    audio.setIntensity(50);
    for (const gain of fake.gains) {
      expect(gain.value).toBeGreaterThanOrEqual(0);
      expect(gain.value).toBeLessThanOrEqual(1.1);
    }
    audio.dispose();
  });
});

describe('engine', () => {
  it('fades layers in with intensity', () => {
    expect(layerGains(0)).toEqual({ bass: 0.75, chords: 0, melody: 0, perc: 0 });
    expect(layerGains(1)).toEqual({ bass: 1, chords: 1, melody: 1, perc: 1 });
    expect(layerGains(-4)).toEqual(layerGains(0));
  });

  it('limits voices', () => {
    const engine = createEngine(asContext(createFakeContext()));
    expect(engine.play('land', {}, 0)).toBe(true);
    expect(engine.play('land', {}, 0.01)).toBe(false); // too soon
    expect(engine.play('land', {}, 0.06)).toBe(true);
    expect(engine.play('royalFlush', {}, 0)).toBe(true);
    expect(engine.play('royalFlush', {}, 1)).toBe(false); // one at a time
    expect(engine.play('nonsense', {}, 0)).toBe(false);
  });

  it('raises the chain sound with each link', () => {
    const fake = createFakeContext();
    const engine = createEngine(asContext(fake));
    const first = [2, 3, 4, 5].map((chain, i) => {
      const before = fake.starts.length;
      engine.play('chain', { chain }, i);
      return fake.starts[before]!.freq;
    });
    expect([...first].sort((a, b) => a - b)).toEqual(first);
    expect(new Set(first).size).toBe(4);
  });

  it('changes theme on a bar line of the old one', () => {
    const fake = createFakeContext();
    const engine = createEngine(asContext(fake));
    engine.setIntensity(1);
    engine.setDanger(false);
    engine.setTheme('lowTide', 0.12);
    fake.currentTime = 1;
    engine.pump(0.12);
    engine.setTheme('iceShelf', 0.12);
    const bar = (16 * 60) / 92 / 4;
    const line = 0.05 + bar;
    const before = fake.starts.length;
    for (let t = 1; t < line + 2; t += 0.025) {
      fake.currentTime = t;
      engine.pump(0.12);
    }
    // iceShelf's first melody note (an F sharp, foreign to lowTide) falls half a
    // bar of its own tempo after the old theme's bar line.
    const fSharp = 440 * 2 ** ((78 - 69) / 12);
    const entry = fake.starts.slice(before).find((s) => Math.abs(s.freq - fSharp) < 0.01);
    expect(entry?.at).toBeCloseTo(line + (8 * 60) / 84 / 4, 9);
  });
});
