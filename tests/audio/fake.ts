/** Just enough of Web Audio to watch what gets scheduled. */
export interface Start {
  at: number;
  kind: 'osc' | 'buffer';
  freq: number;
}

export function createFakeContext(initial: 'suspended' | 'running' = 'running') {
  const starts: Start[] = [];
  const param = () => {
    const p = {
      value: 0,
      first: undefined as number | undefined,
      setValueAtTime(v: number) {
        p.first ??= v;
        p.value = v;
      },
      linearRampToValueAtTime() {},
      exponentialRampToValueAtTime() {},
      setTargetAtTime(v: number) {
        p.value = v;
      },
      cancelScheduledValues() {},
    };
    return p;
  };
  const node = () => ({ connect() {}, disconnect() {} });
  const source = (kind: Start['kind']) => {
    const s = {
      ...node(),
      frequency: param(),
      detune: param(),
      type: '',
      buffer: null,
      loop: false,
      onended: null,
      start(at = 0) {
        starts.push({ at, kind, freq: s.frequency.first ?? 0 });
      },
      stop() {},
    };
    return s;
  };
  const gains: ReturnType<typeof param>[] = [];
  const fake = {
    currentTime: 0,
    sampleRate: 8000,
    state: initial as string,
    destination: node(),
    starts,
    gains,
    /** When false, resume() stays pending, as without a user gesture. */
    allowResume: true,
    createGain() {
      const gain = param();
      gains.push(gain);
      return { ...node(), gain };
    },
    createBiquadFilter: () => ({ ...node(), type: '', frequency: param(), Q: param() }),
    createWaveShaper: () => ({ ...node(), curve: null }),
    createDynamicsCompressor: () => ({
      ...node(),
      threshold: param(),
      knee: param(),
      ratio: param(),
      attack: param(),
      release: param(),
    }),
    createDelay: () => ({ ...node(), delayTime: param() }),
    createOscillator: () => source('osc'),
    createBufferSource: () => source('buffer'),
    createBuffer: (_channels: number, length: number) => ({ getChannelData: () => new Float32Array(length) }),
    resume() {
      if (!fake.allowResume) return new Promise<void>(() => {});
      fake.state = 'running';
      return Promise.resolve();
    },
    suspend() {
      fake.state = 'suspended';
      return Promise.resolve();
    },
    close() {
      fake.state = 'closed';
      return Promise.resolve();
    },
  };
  return fake;
}
