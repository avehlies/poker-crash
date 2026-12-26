/**
 * The audio graph, the music sequencer and effect voices, on any
 * BaseAudioContext so that it can be rendered offline.
 *
 *   decks -> music volume -> duck -> pause fade -> lowpass -+
 *                                                          +-> limiter -> soft ceiling -> mute
 *   effects -----------------> effects volume -> lowpass ---+
 */
import { EFFECTS, isEffectName, type EffectName, type PlayOptions } from './effects';
import { createStepClock, type StepClock } from './scheduler';
import { barNotes, LAYERS, STEPS_PER_BAR, THEMES, type Layer, type Note, type ThemeName } from './songs';
import { createSynth } from './synth';

export const CEILING = 0.95;
const MAX_EFFECT_VOICES = 16;
const DEFAULT_KEY = THEMES.lowTide.key;
const DETUNE = [0, 6, -4, 9, -7, 3];
const LEVEL = [1, 0.92, 0.97, 0.88, 0.95];

export const clamp01 = (value: number) => (Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : 0);

function smooth(from: number, to: number, x: number): number {
  const t = clamp01((x - from) / (to - from));
  return t * t * (3 - 2 * t);
}

/** How loud each layer is for a stack height of `intensity`. */
export function layerGains(intensity: number): Record<Layer, number> {
  const x = clamp01(intensity);
  return {
    bass: 0.75 + 0.25 * x,
    chords: smooth(0.05, 0.3, x),
    melody: smooth(0.22, 0.5, x),
    perc: smooth(0.45, 0.75, x),
  };
}

interface Deck {
  name: ThemeName;
  clock: StepClock;
  output: GainNode;
  layers: Record<Layer, GainNode>;
  nodes: AudioNode[];
  notes: Note[];
  bar: number;
  /** No steps at or after this time. */
  end: number;
}

export function createEngine(ctx: BaseAudioContext, destination: AudioNode = ctx.destination) {
  const gainNode = (value: number, to: AudioNode) => {
    const node = ctx.createGain();
    node.gain.value = value;
    node.connect(to);
    return node;
  };
  const lowpass = (freq: number, to: AudioNode) => {
    const node = ctx.createBiquadFilter();
    node.type = 'lowpass';
    node.frequency.value = freq;
    node.Q.value = 0.5;
    node.connect(to);
    return node;
  };

  // Master: compressor as limiter, then a curve that cannot exceed CEILING.
  const mute = gainNode(1, destination);
  const shaper = ctx.createWaveShaper();
  const curve = new Float32Array(1025);
  const knee = 0.7;
  for (let i = 0; i < curve.length; i++) {
    const x = (i / (curve.length - 1)) * 2 - 1;
    const a = Math.abs(x);
    const y = a <= knee ? a : knee + (CEILING - knee) * Math.tanh((a - knee) / (CEILING - knee));
    curve[i] = Math.sign(x) * y;
  }
  shaper.curve = curve;
  shaper.connect(mute);
  const limiter = ctx.createDynamicsCompressor();
  limiter.threshold.value = -9;
  limiter.knee.value = 6;
  limiter.ratio.value = 12;
  limiter.attack.value = 0.003;
  limiter.release.value = 0.2;
  // The compressor adds its own make-up gain; take most of it back.
  limiter.connect(gainNode(0.75, shaper));

  const musicTone = lowpass(7500, limiter);
  const pauseFade = gainNode(1, musicTone);
  const duck = gainNode(1, pauseFade);
  const musicVolume = gainNode(1, duck);
  const effectsVolume = gainNode(1, lowpass(8500, limiter));
  const synth = createSynth(ctx);

  let intensity = 0;
  let theme: ThemeName | null = null;
  let danger = false;
  let decks: Deck[] = [];
  let duckUntil = 0;
  let dangerNext = 0;
  const playing = new Map<EffectName, { last: number; ends: number[]; count: number }>();

  function createDeck(name: ThemeName, start: number): Deck {
    const song = THEMES[name];
    const output = gainNode(1, musicVolume);
    // A short filtered echo gives the voices some room.
    const delay = ctx.createDelay(1);
    delay.delayTime.value = (60 / song.bpm) * 0.75;
    const damp = lowpass(2200, output);
    delay.connect(damp);
    const feedback = gainNode(0.32, delay);
    damp.connect(feedback);
    const send = gainNode(song.echo, delay);
    const gains = layerGains(intensity);
    const layers = {} as Record<Layer, GainNode>;
    for (const layer of LAYERS) {
      const node = gainNode(gains[layer] * song.gain, output);
      if (layer === 'chords' || layer === 'melody') node.connect(send);
      layers[layer] = node;
    }
    return {
      name,
      clock: createStepClock(start, song.bpm, song.swing, STEPS_PER_BAR),
      output,
      layers,
      nodes: [output, delay, damp, feedback, send, ...Object.values(layers)],
      notes: [],
      bar: -1,
      end: Infinity,
    };
  }

  function dropDeck(deck: Deck) {
    for (const node of deck.nodes) node.disconnect();
  }

  /** Brings in the deck for `theme`, crossfading from the last one over a bar. */
  function changeDeck(horizon: number) {
    const now = ctx.currentTime;
    let last = decks[decks.length - 1];
    // A deck that has not begun yet can simply be replaced.
    if (last && last.clock.next === 0 && last.clock.start > now) {
      const pending = last;
      decks.pop();
      dropDeck(pending);
      last = decks[decks.length - 1];
      if (last) {
        // Undo the fade-out that was waiting for the dropped deck.
        last.end = Infinity;
        last.output.gain.cancelScheduledValues(pending.clock.start);
      }
    }
    if (last && last.name === theme && last.end === Infinity) return;
    let start = now + 0.05;
    let fade = 0.8;
    if (last && theme) {
      start = last.clock.barAfter(now + horizon);
      fade = last.clock.stepSeconds * STEPS_PER_BAR;
    }
    for (const deck of decks) {
      if (deck.end !== Infinity) continue;
      deck.end = start + fade;
      deck.output.gain.setValueAtTime(1, start);
      deck.output.gain.linearRampToValueAtTime(0, start + fade);
    }
    if (!theme) return;
    const deck = createDeck(theme, start);
    if (last) {
      deck.output.gain.setValueAtTime(0, now);
      deck.output.gain.setValueAtTime(0, start);
      deck.output.gain.linearRampToValueAtTime(1, start + fade);
    }
    decks.push(deck);
  }

  /** Schedules music and the danger pulse up to `horizon` seconds ahead. */
  function pump(horizon: number) {
    const now = ctx.currentTime;
    decks = decks.filter((deck) => {
      if (now < deck.end + 2) return true;
      dropDeck(deck);
      return false;
    });
    for (const deck of decks) {
      const song = THEMES[deck.name];
      deck.clock.pump(now, horizon, (step, time) => {
        if (time >= deck.end) return;
        const bar = Math.floor(step / STEPS_PER_BAR);
        if (bar !== deck.bar) {
          deck.bar = bar;
          deck.notes = barNotes(song, bar);
        }
        const inBar = step % STEPS_PER_BAR;
        const gains = layerGains(intensity);
        for (const n of deck.notes) {
          // Silent layers cost nothing.
          if (n.step !== inBar || gains[n.layer] === 0) continue;
          synth.play(deck.layers[n.layer], time, n.voice, n.midi, n.len * deck.clock.stepSeconds, n.vel);
        }
      });
    }
    if (danger || intensity >= 1) {
      const beat = 60 / (theme ? THEMES[theme].bpm : 100);
      if (dangerNext < now) dangerNext = now + 0.02;
      while (dangerNext < now + horizon) {
        play('danger', {}, dangerNext);
        dangerNext += beat * 2;
      }
    }
  }

  function duckFor(seconds: number, at: number) {
    const until = Math.max(duckUntil, at + seconds);
    duckUntil = until;
    duck.gain.cancelScheduledValues(at);
    duck.gain.setTargetAtTime(0.55, at, 0.03);
    duck.gain.setTargetAtTime(1, until, 0.35);
  }

  /** Returns false if the effect is unknown or over its limits. */
  function play(name: string, options: PlayOptions = {}, at = ctx.currentTime): boolean {
    if (!isEffectName(name)) return false;
    const effect = EFFECTS[name];
    let state = playing.get(name);
    if (!state) playing.set(name, (state = { last: -Infinity, ends: [], count: 0 }));
    state.ends = state.ends.filter((end) => end > at);
    let total = 0;
    for (const other of playing.values()) total += other.ends.filter((end) => end > at).length;
    if (at - state.last < effect.gap || state.ends.length >= effect.voices || total >= MAX_EFFECT_VOICES) return false;
    const n = state.count++;
    state.last = at;
    state.ends.push(at + effect.seconds);
    const chain = Number.isFinite(options.chain) ? (options.chain as number) : 1;
    effect.render({
      synth,
      out: effectsVolume,
      at,
      key: theme ? THEMES[theme].key : DEFAULT_KEY,
      chain,
      detune: DETUNE[n % DETUNE.length] as number,
      level: LEVEL[n % LEVEL.length] as number,
    });
    if (effect.duck) duckFor(effect.duck, at);
    return true;
  }

  const ramp = (param: AudioParam, value: number, time: number) => {
    const now = ctx.currentTime;
    param.cancelScheduledValues(now);
    param.setTargetAtTime(value, now, time);
  };

  return {
    pump,
    play,
    /** Takes effect at the next bar line. `null` fades the music out. */
    setTheme(name: ThemeName | null, horizon: number) {
      if (name === theme) return;
      theme = name;
      changeDeck(horizon);
    },
    setIntensity(value: number) {
      const next = clamp01(value);
      if (next === intensity) return;
      intensity = next;
      const gains = layerGains(next);
      for (const deck of decks) {
        for (const layer of LAYERS) ramp(deck.layers[layer].gain, gains[layer] * THEMES[deck.name].gain, 0.4);
      }
    },
    setDanger(on: boolean) {
      danger = on;
    },
    setVolumes(music: number, effects: number) {
      ramp(musicVolume.gain, clamp01(music), 0.05);
      ramp(effectsVolume.gain, clamp01(effects), 0.05);
    },
    setMuted(muted: boolean) {
      ramp(mute.gain, muted ? 0 : 1, 0.02);
    },
    setPaused(paused: boolean) {
      ramp(pauseFade.gain, paused ? 0 : 1, paused ? 0.06 : 0.12);
    },
    dispose() {
      for (const deck of decks) dropDeck(deck);
      decks = [];
      mute.disconnect();
    },
  };
}

export type Engine = ReturnType<typeof createEngine>;
