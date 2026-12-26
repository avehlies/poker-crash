import { describe, expect, it } from 'vitest';
import { barNotes, LAYERS, loopBars, parseBar, STEPS_PER_BAR, THEMES } from '../../src/audio/songs';
import { SCALES } from '../../src/audio/theory';

const total = (bar: string) => parseBar(bar).reduce((sum, t) => sum + t.len, 0);

describe.each(Object.entries(THEMES))('%s', (_name, theme) => {
  it('has two sections and at least 16 bars with every bar full', () => {
    expect(loopBars(theme)).toBeGreaterThanOrEqual(16);
    for (const section of theme.sections) {
      expect(section.melody).toHaveLength(section.chords.length);
      for (const bar of section.melody) expect(total(bar), bar).toBe(STEPS_PER_BAR);
      for (const chord of section.chords) expect([1, 2, 3, 4, 5, 6, 7]).toContain(chord);
    }
    expect(total(theme.bass)).toBe(STEPS_PER_BAR);
    for (const line of Object.values(theme.drums)) expect(line).toMatch(/^[xo.]{16}$/);
    expect(theme.sections[0]).not.toEqual(theme.sections[1]);
  });

  it('stays in key, in range and inside the bar on every layer', () => {
    const scale: readonly number[] = SCALES[theme.key.scale];
    const range = { bass: [36, 68], chords: [55, 77], melody: [50, 90], perc: [0, 0] };
    for (let bar = 0; bar < loopBars(theme) * 2; bar++) {
      const notes = barNotes(theme, bar);
      for (const layer of LAYERS) expect(notes.some((n) => n.layer === layer), `${layer} ${bar}`).toBe(true);
      for (const n of notes) {
        expect(n.step).toBeGreaterThanOrEqual(0);
        expect(n.step).toBeLessThan(STEPS_PER_BAR);
        expect(n.step + n.len).toBeLessThanOrEqual(STEPS_PER_BAR);
        if (n.layer === 'perc') continue;
        const [low, high] = range[n.layer];
        expect(n.midi).toBeGreaterThanOrEqual(low!);
        expect(n.midi).toBeLessThanOrEqual(high!);
        expect(scale).toContain((((n.midi! - theme.key.tonic) % 12) + 12) % 12);
      }
    }
  });

  it('loops every layer together and varies on the repeat', () => {
    const length = loopBars(theme);
    for (let bar = 0; bar < length; bar++) expect(barNotes(theme, bar + length * 2)).toEqual(barNotes(theme, bar));
    const pass = (from: number) => Array.from({ length }, (_, i) => barNotes(theme, from + i));
    expect(pass(length)).not.toEqual(pass(0));
  });
});
