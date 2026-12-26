/** Small synthesis building blocks. Works on any BaseAudioContext, including offline ones. */
import { frequency } from './theory';
import type { Voice } from './songs';

export interface Envelope {
  attack: number;
  /** Time at full level after the attack. */
  hold?: number;
  /** Roughly the time to fade out. */
  release: number;
  peak: number;
}

export interface ToneSpec extends Envelope {
  type?: OscillatorType;
  freq: number;
  /** Glide to this frequency over `glide` seconds. */
  to?: number;
  glide?: number;
  detune?: number;
  lowpass?: number;
}

export interface NoiseSpec extends Envelope {
  filter: BiquadFilterType;
  freq: number;
  to?: number;
  glide?: number;
  q?: number;
}

export function createSynth(ctx: BaseAudioContext) {
  // One second of seeded white noise, shared by every noise voice.
  const noiseBuffer = ctx.createBuffer(1, Math.floor(ctx.sampleRate), ctx.sampleRate);
  const data = noiseBuffer.getChannelData(0);
  let seed = 0x5ea91a55;
  for (let i = 0; i < data.length; i++) {
    seed ^= seed << 13;
    seed ^= seed >>> 17;
    seed ^= seed << 5;
    data[i] = (seed >>> 0) / 0x80000000 - 1;
  }

  /** Shapes `source` with an envelope into `out` and cleans up when it ends. */
  function finish(source: AudioScheduledSourceNode, chain: AudioNode[], env: Envelope, out: AudioNode, at: number) {
    const gain = ctx.createGain();
    const top = at + env.attack + (env.hold ?? 0);
    gain.gain.setValueAtTime(0, at);
    gain.gain.linearRampToValueAtTime(env.peak, at + env.attack);
    gain.gain.setValueAtTime(env.peak, top);
    gain.gain.setTargetAtTime(0, top, env.release / 4);
    const nodes = [source, ...chain, gain];
    for (let i = 0; i < nodes.length - 1; i++) (nodes[i] as AudioNode).connect(nodes[i + 1] as AudioNode);
    gain.connect(out);
    source.start(at);
    source.stop(top + env.release * 1.5);
    source.onended = () => {
      for (const node of nodes) node.disconnect();
    };
  }

  function sweep(param: AudioParam, from: number, to: number | undefined, seconds: number, at: number) {
    param.setValueAtTime(from, at);
    if (to !== undefined) param.exponentialRampToValueAtTime(to, at + seconds);
  }

  function tone(out: AudioNode, at: number, spec: ToneSpec) {
    const osc = ctx.createOscillator();
    osc.type = spec.type ?? 'sine';
    sweep(osc.frequency, spec.freq, spec.to, spec.glide ?? spec.release, at);
    if (spec.detune) osc.detune.value = spec.detune;
    const chain: AudioNode[] = [];
    if (spec.lowpass) {
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = spec.lowpass;
      filter.Q.value = 0.5;
      chain.push(filter);
    }
    finish(osc, chain, spec, out, at);
  }

  function noise(out: AudioNode, at: number, spec: NoiseSpec) {
    const source = ctx.createBufferSource();
    source.buffer = noiseBuffer;
    source.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = spec.filter;
    filter.Q.value = spec.q ?? 0.7;
    sweep(filter.frequency, spec.freq, spec.to, spec.glide ?? spec.release, at);
    finish(source, [filter], spec, out, at);
  }

  /** One note or drum hit of the music. */
  function play(out: AudioNode, at: number, voice: Voice, midi: number | undefined, seconds: number, vel: number) {
    const f = frequency(midi ?? 60);
    switch (voice) {
      case 'pad':
        for (const detune of [-6, 6]) {
          tone(out, at, { type: 'triangle', freq: f, detune, lowpass: 1600, attack: 0.08, hold: seconds * 0.75, release: 0.35, peak: 0.07 * vel });
        }
        break;
      case 'bass':
        tone(out, at, { freq: f, attack: 0.012, hold: seconds * 0.5, release: 0.18, peak: 0.26 * vel });
        tone(out, at, { type: 'triangle', freq: f * 2, lowpass: 600, attack: 0.008, release: 0.16, peak: 0.09 * vel });
        break;
      case 'pluck':
        tone(out, at, { type: 'triangle', freq: f, lowpass: 2600, attack: 0.004, release: 0.22 + seconds * 0.3, peak: 0.11 * vel });
        tone(out, at, { type: 'sawtooth', freq: f, lowpass: 1300, attack: 0.004, release: 0.09, peak: 0.03 * vel });
        break;
      case 'marimba':
        tone(out, at, { freq: f, attack: 0.004, release: 0.3 + seconds * 0.5, peak: 0.24 * vel });
        tone(out, at, { freq: f * 3.93, attack: 0.002, release: 0.07, peak: 0.045 * vel });
        break;
      case 'lead':
        tone(out, at, { type: 'square', freq: f, lowpass: 1900, attack: 0.01, hold: seconds * 0.6, release: 0.14, peak: 0.07 * vel });
        tone(out, at, { type: 'triangle', freq: f, detune: 7, attack: 0.01, hold: seconds * 0.6, release: 0.14, peak: 0.08 * vel });
        break;
      case 'glass':
        tone(out, at, { freq: f, attack: 0.008, release: 0.6 + seconds * 0.7, peak: 0.15 * vel });
        tone(out, at, { freq: f * 2.76, attack: 0.004, release: 0.35, peak: 0.025 * vel });
        tone(out, at, { freq: f, detune: 9, attack: 0.03, release: 0.5 + seconds * 0.5, peak: 0.05 * vel });
        break;
      case 'kick':
        tone(out, at, { freq: 130, to: 48, glide: 0.09, attack: 0.002, release: 0.17, peak: 0.34 * vel });
        break;
      case 'snare':
        noise(out, at, { filter: 'bandpass', freq: 1900, attack: 0.002, release: 0.13, peak: 0.19 * vel });
        tone(out, at, { type: 'triangle', freq: 190, to: 140, attack: 0.002, release: 0.08, peak: 0.1 * vel });
        break;
      case 'rim':
        tone(out, at, { type: 'triangle', freq: 820, to: 700, attack: 0.001, release: 0.04, peak: 0.12 * vel });
        noise(out, at, { filter: 'bandpass', freq: 2400, q: 2, attack: 0.001, release: 0.03, peak: 0.08 * vel });
        break;
      case 'clap':
        for (const offset of [0, 0.012, 0.024]) {
          noise(out, at + offset, { filter: 'bandpass', freq: 1400, q: 1.2, attack: 0.001, release: 0.07, peak: 0.13 * vel });
        }
        break;
      case 'hat':
        noise(out, at, { filter: 'bandpass', freq: 6200, q: 1.4, attack: 0.001, release: 0.04, peak: 0.07 * vel });
        break;
      case 'shaker':
        noise(out, at, { filter: 'bandpass', freq: 4600, q: 1.2, attack: 0.015, release: 0.06, peak: 0.06 * vel });
        break;
    }
  }

  return { tone, noise, play };
}

export type Synth = ReturnType<typeof createSynth>;
