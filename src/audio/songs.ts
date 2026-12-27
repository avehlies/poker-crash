/**
 * Original music for Poker Crash, as compact note data.
 *
 * A melody bar is a string of `degree:length` tokens, lengths in sixteenths,
 * each bar summing to 16. Degrees are 1..7 of the theme's key, `'` raises an
 * octave, `-` is a rest. A chord is the degree of its root. Drum lines are 16
 * characters: `x` hit, `o` soft hit, `.` nothing. Bass tokens are chord tones
 * (1 root, 3 third, 5 fifth, 8 octave).
 */
import { stepNote, type Key } from './theory';

export const STEPS_PER_BAR = 16;

export type ThemeName = 'lowTide' | 'kelpMarket' | 'stormDrain' | 'iceShelf' | 'nightHarbor';
export type Layer = 'bass' | 'chords' | 'melody' | 'perc';
export const LAYERS: readonly Layer[] = ['bass', 'chords', 'melody', 'perc'];

export type Drum = 'kick' | 'snare' | 'rim' | 'clap' | 'hat' | 'shaker';
export type Voice = 'pad' | 'bass' | 'pluck' | 'marimba' | 'lead' | 'glass' | Drum;

export interface Note {
  /** Sixteenth within the bar. */
  step: number;
  /** Length in sixteenths. */
  len: number;
  layer: Layer;
  voice: Voice;
  /** Absent for drums. */
  midi?: number;
  vel: number;
}

export interface Section {
  chords: readonly number[];
  melody: readonly string[];
}

export interface Theme {
  bpm: number;
  /** Delay of every second sixteenth, as a fraction of a sixteenth. */
  swing: number;
  key: Key;
  /** Loudness trim so the themes sit at a similar level. */
  gain: number;
  echo: number;
  sections: readonly [Section, Section];
  bass: string;
  chordVoice: Voice;
  /** Chord stabs as [step, length] pairs; the second pattern is used on repeats. */
  comp: readonly [readonly (readonly [number, number])[], readonly (readonly [number, number])[]];
  melodyVoice: Voice;
  drums: Partial<Record<Drum, string>>;
}

export const THEMES: Record<ThemeName, Theme> = {
  lowTide: {
    bpm: 92,
    swing: 0.14,
    key: { tonic: 65, scale: 'major' },
    gain: 1,
    echo: 0.16,
    sections: [
      {
        chords: [1, 6, 4, 5, 1, 3, 4, 5],
        melody: [
          '3:3 5:3 6:2 5:4 -:4',
          "1':3 6:3 5:2 3:6 -:2",
          "4:3 6:3 1':2 6:4 4:2 -:2",
          "5:6 7:2 2':4 -:4",
          "3':3 1':3 5:2 6:4 -:4",
          '7:3 5:3 3:2 5:6 -:2',
          "6:2 -:1 6:3 4:2 1':4 6:4",
          '5:3 4:3 2:2 5:6 -:2',
        ],
      },
      {
        chords: [4, 4, 1, 6, 2, 2, 5, 5],
        melody: [
          "1':6 6:2 4:4 -:4",
          "6:2 1':2 3':4 2':2 1':2 -:4",
          '5:6 3:2 1:4 -:4',
          '3:2 5:2 6:6 -:6',
          "4:4 6:4 2':6 -:2",
          "1':3 6:3 4:2 2:4 -:4",
          '2:3 4:3 5:2 7:4 -:4',
          "2':4 7:4 5:6 -:2",
        ],
      },
    ],
    bass: '1:6 -:2 5:4 8:2 5:2',
    chordVoice: 'pluck',
    comp: [
      [[4, 3], [10, 2], [12, 3]],
      [[2, 2], [6, 3], [10, 2], [14, 2]],
    ],
    melodyVoice: 'marimba',
    drums: {
      kick: 'x.......x.......',
      rim: '....x.......x...',
      shaker: 'o.x.o.x.o.x.o.x.',
    },
  },
  kelpMarket: {
    bpm: 108,
    swing: 0.2,
    key: { tonic: 67, scale: 'mixolydian' },
    gain: 0.95,
    echo: 0.1,
    sections: [
      {
        chords: [1, 7, 4, 1, 1, 7, 4, 5],
        melody: [
          '-:2 5:2 3:2 5:2 6:3 5:1 3:4',
          "-:2 4:2 2':2 7:2 4:6 -:2",
          "1':3 1':1 6:2 4:2 -:2 6:2 1':4",
          '5:2 3:2 1:4 -:2 3:2 5:4',
          "-:2 5:2 1':2 3':2 2':3 1':1 5:4",
          "7:3 2':1 4':2 2':2 -:2 7:2 6:4",
          "6:2 -:2 4:2 6:2 1':3 6:1 4:4",
          "2':3 2':1 7:2 5:2 2:4 -:4",
        ],
      },
      {
        chords: [6, 4, 1, 5, 6, 4, 7, 5],
        melody: [
          "3':4 1':2 6:2 -:2 1':2 6:4",
          "4:2 6:2 1':4 3':2 1':2 -:4",
          "5:3 3:1 5:2 1':2 -:2 5:2 3:4",
          '2:2 4:2 5:4 7:2 5:2 -:4',
          "6:2 6:2 1':2 3':4 -:2 1':4",
          "1':3 6:1 4:2 1':2 6:4 -:4",
          "7:2 2':2 4':4 2':2 7:2 -:4",
          "5:2 -:2 2':2 7:2 5:6 -:2",
        ],
      },
    ],
    bass: '1:3 -:3 8:2 5:3 -:1 3:2 5:2',
    chordVoice: 'pluck',
    comp: [
      [[2, 1], [6, 1], [10, 1], [14, 1]],
      [[2, 1], [6, 1], [7, 1], [10, 1], [14, 2]],
    ],
    melodyVoice: 'marimba',
    drums: {
      kick: 'x.....x.x.......',
      clap: '....x.......x...',
      hat: '..x...x...x...x.',
      shaker: 'o.oo..oo..oo..oo',
    },
  },
  stormDrain: {
    bpm: 124,
    swing: 0,
    key: { tonic: 64, scale: 'minor' },
    gain: 0.92,
    echo: 0.12,
    sections: [
      {
        chords: [1, 1, 6, 7, 1, 1, 4, 5],
        melody: [
          '1:2 1:2 3:2 5:4 3:2 5:4',
          '7:2 5:2 3:4 -:2 1:2 3:4',
          "6:4 1':2 3':4 1':2 6:4",
          "7:2 -:2 7:2 2':4 4':2 2':4",
          "1':2 1':2 5:2 3':4 1':2 5:4",
          "3':2 2':2 1':4 -:2 5:2 1':4",
          "4:2 6:2 1':4 3':2 1':2 6:4",
          "5:4 7:4 2':6 -:2",
        ],
      },
      {
        chords: [3, 7, 4, 1, 3, 7, 6, 5],
        melody: [
          "5':6 3':2 7:4 -:4",
          "4':6 2':2 7:4 -:4",
          "3':4 1':4 6:4 1':4",
          '5:8 -:2 3:2 5:4',
          "7:2 3':2 5':4 3':2 7:2 -:4",
          "2':2 4':2 6':4 4':2 2':2 -:4",
          "3':3 3':3 1':2 6:4 -:4",
          "2':3 2':3 7:2 5:2 7:2 2':4",
        ],
      },
    ],
    bass: '1:2 1:2 8:2 1:2 1:2 5:2 8:2 5:2',
    chordVoice: 'pad',
    comp: [
      [[0, 6], [6, 6], [12, 4]],
      [[0, 3], [3, 3], [6, 6], [12, 4]],
    ],
    melodyVoice: 'lead',
    drums: {
      kick: 'x...x...x...x...',
      snare: '....x.......x..o',
      hat: 'o.x.o.x.o.x.o.x.',
    },
  },
  iceShelf: {
    bpm: 84,
    swing: 0,
    key: { tonic: 62, scale: 'lydian' },
    gain: 1.05,
    echo: 0.34,
    sections: [
      {
        chords: [1, 2, 1, 2, 6, 5, 1, 2],
        melody: [
          "5':6 -:2 3':8",
          "-:4 4':4 6':8",
          "7':6 -:2 5':4 -:4",
          "-:8 2':4 4':4",
          "3':6 1':2 6:8",
          "-:4 2':4 5':8",
          "1':4 3':4 5':8",
          "6':8 -:8",
        ],
      },
      {
        chords: [6, 3, 5, 2, 6, 3, 5, 1],
        melody: [
          "-:2 1':2 3':4 5':8",
          "7':8 -:4 3':4",
          "2':6 5':2 7':8",
          "-:4 4':4 2':8",
          "6':6 5':2 3':8",
          "5':4 3':4 -:8",
          "-:2 2':2 5':4 4':8",
          "3':12 -:4",
        ],
      },
    ],
    bass: '1:12 5:4',
    chordVoice: 'glass',
    comp: [
      [[4, 4], [12, 4]],
      [[2, 4], [8, 4], [14, 2]],
    ],
    melodyVoice: 'glass',
    drums: {
      kick: 'x...............',
      rim: '........o.......',
      shaker: '....o.......o...',
    },
  },
  nightHarbor: {
    bpm: 76,
    swing: 0.22,
    key: { tonic: 67, scale: 'minor' },
    gain: 1.05,
    echo: 0.28,
    sections: [
      {
        chords: [1, 6, 3, 7, 1, 6, 4, 5],
        melody: [
          '5:6 3:2 1:4 -:4',
          "6:4 1':4 3':6 -:2",
          '5:6 7:2 5:4 3:4',
          '4:4 2:4 -:8',
          "5:4 1':4 3':4 2':4",
          "1':6 6:2 3:8",
          "4:2 6:2 1':4 6:4 4:4",
          '5:8 -:8',
        ],
      },
      {
        chords: [4, 1, 6, 3, 4, 1, 5, 1],
        melody: [
          "1':6 2':2 1':4 6:4",
          '5:6 3:2 5:8',
          "-:4 6:4 1':4 3':4",
          "2':6 7:2 5:8",
          "4':6 3':2 1':4 -:4",
          "3':4 2':4 1':4 5:4",
          "7:6 2':2 5':4 2':4",
          "1':12 -:4",
        ],
      },
    ],
    bass: '1:6 5:2 8:4 5:4',
    chordVoice: 'pluck',
    comp: [
      [[4, 2], [8, 2], [12, 2]],
      [[2, 2], [6, 2], [10, 2], [14, 2]],
    ],
    melodyVoice: 'marimba',
    drums: {
      kick: 'x.........o.....',
      rim: '......o.......o.',
      shaker: '..o...o...o...o.',
    },
  },
};

export interface Token {
  step: number;
  len: number;
  /** Null for a rest. */
  value: string | null;
}

export function parseBar(bar: string): Token[] {
  let step = 0;
  return bar.split(' ').map((token) => {
    const [value = '-', length = ''] = token.split(':');
    const len = Number(length);
    if (!Number.isInteger(len) || len < 1) throw new Error(`bad token ${token}`);
    const out = { step, len, value: value === '-' ? null : value };
    step += len;
    return out;
  });
}

function degreeSteps(value: string): number {
  const match = /^([1-7])('*)$/.exec(value);
  if (!match) throw new Error(`bad degree ${value}`);
  return Number(match[1]) - 1 + 7 * (match[2] as string).length;
}

/** Bars in one pass through both sections. */
export function loopBars(theme: Theme): number {
  return theme.sections[0].chords.length + theme.sections[1].chords.length;
}

/** Every note of bar `bar` (counted from the start of the music, never wrapping). */
export function barNotes(theme: Theme, bar: number): Note[] {
  const length = loopBars(theme);
  const pass = Math.floor(bar / length);
  const inLoop = bar % length;
  const first = theme.sections[0].chords.length;
  const second = inLoop >= first;
  const section = theme.sections[second ? 1 : 0];
  const i = second ? inLoop - first : inLoop;
  const repeat = pass % 2 === 1;
  const degree = (section.chords[i] as number) - 1;
  const { key } = theme;
  const notes: Note[] = [];

  // Sustained chord bed and bass.
  for (const tone of [0, 4]) {
    let midi = stepNote(key, degree + tone) - 12;
    if (midi >= key.tonic) midi -= 12;
    notes.push({ step: 0, len: 16, layer: 'bass', voice: 'pad', midi, vel: 0.5 });
  }
  const bassTone: Record<string, number> = { '1': 0, '3': 2, '5': 4, '8': 7 };
  for (const t of parseBar(theme.bass)) {
    if (t.value === null) continue;
    const midi = stepNote(key, degree + (bassTone[t.value] as number)) - 24;
    notes.push({ step: t.step, len: t.len, layer: 'bass', voice: 'bass', midi, vel: t.step === 0 ? 1 : 0.8 });
  }

  // Chord stabs, voiced close to the middle so changes stay smooth.
  const voicing = [0, 2, 4].map((tone) => {
    const midi = stepNote(key, degree + tone);
    return midi > key.tonic + 7 ? midi - 12 : midi;
  });
  for (const [step, len] of theme.comp[repeat ? 1 : 0]) {
    for (const midi of voicing) {
      notes.push({ step, len, layer: 'chords', voice: theme.chordVoice, midi, vel: 0.6 });
    }
  }

  for (const t of parseBar(section.melody[i] as string)) {
    if (t.value === null) continue;
    const midi = stepNote(key, degreeSteps(t.value));
    const vel = t.step % 4 === 0 ? 0.9 : 0.72;
    notes.push({ step: t.step, len: t.len, layer: 'melody', voice: theme.melodyVoice, midi, vel });
    // On repeats the B section's long notes get a quiet answer an octave down.
    if (repeat && second && t.len >= 4 && t.step + 2 < STEPS_PER_BAR) {
      notes.push({ step: t.step + 2, len: 2, layer: 'melody', voice: theme.melodyVoice, midi: midi - 12, vel: 0.35 });
    }
  }

  for (const [drum, line] of Object.entries(theme.drums) as [Drum, string][]) {
    for (let step = 0; step < STEPS_PER_BAR; step++) {
      const hit = line[step];
      if (hit === 'x' || hit === 'o') {
        notes.push({ step, len: 1, layer: 'perc', voice: drum, vel: hit === 'x' ? 0.9 : 0.45 });
      }
    }
  }
  // A small fill at the end of each section.
  if (i === section.chords.length - 1) {
    for (const step of repeat ? [13, 14, 15] : [14, 15]) {
      notes.push({ step, len: 1, layer: 'perc', voice: 'rim', vel: 0.4 + (step - 13) * 0.12 });
    }
  }
  return notes;
}
