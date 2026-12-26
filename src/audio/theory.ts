/** Pitch helpers. Everything musical is written as scale degrees of a theme's key. */

export const SCALES = {
  major: [0, 2, 4, 5, 7, 9, 11],
  minor: [0, 2, 3, 5, 7, 8, 10],
  mixolydian: [0, 2, 4, 5, 7, 9, 10],
  lydian: [0, 2, 4, 6, 7, 9, 11],
} as const;

export type ScaleName = keyof typeof SCALES;

export interface Key {
  /** MIDI note of degree 1 in the melody's home octave. */
  tonic: number;
  scale: ScaleName;
}

/** MIDI note `steps` scale steps above the tonic (negative goes down). */
export function stepNote(key: Key, steps: number): number {
  const scale = SCALES[key.scale];
  const octave = Math.floor(steps / 7);
  return key.tonic + 12 * octave + (scale[steps - 7 * octave] as number);
}

export function frequency(midi: number): number {
  return 440 * 2 ** ((midi - 69) / 12);
}
