/*
 * Five painted seascapes. Each is a few layers painted once into canvases; the
 * scene only slides them about. Gradients throughout, never blurs, which are
 * too slow to repaint on a resize. Light comes from the upper right.
 */

export const THEMES = ['low-tide', 'kelp-market', 'storm-drain', 'ice-shelf', 'night-harbor'] as const;
export type ThemeName = (typeof THEMES)[number];

export interface Layer {
  canvas: HTMLCanvasElement;
  /** Where the layer's top sits on screen, in CSS pixels. */
  y: number;
  /** Parallax: how far it drifts left and right, in CSS pixels. */
  drift: number;
  /** Seconds for one drift there and back. */
  period: number;
  /** How far it rises and falls, in CSS pixels. */
  bob: number;
}

/** Spare width on each side (and below), so moving never shows an edge. */
export const PAD = 24;

type Ctx = CanvasRenderingContext2D;
type Paint = (ctx: Ctx, w: number, h: number) => void;
type Stops = readonly (readonly [number, string])[];
type Point = readonly [number, number];

interface LayerSpec {
  /** The band the layer covers, as shares of the height. Nothing may be painted above `top`. */
  top: number;
  bottom?: number;
  drift?: number;
  period?: number;
  bob?: number;
  paint: Paint;
}

export interface Spot {
  x: number;
  y: number;
  r: number;
}

/** Where the landmarks are, shared with the moving details drawn over them. */
export function sceneSpots(w: number, h: number) {
  const wide = w > h;
  const u = Math.min(w, h);
  const stall = Math.max(36, u * 0.11);
  const stalls = [
    { x: Math.max(stall * 0.95, w * 0.12), y: h * (wide ? 0.97 : 0.95), r: stall },
    { x: w - Math.max(stall * 0.95, w * 0.12), y: h * (wide ? 0.92 : 0.91), r: stall * 0.92 },
  ];
  if (wide) stalls.push({ x: w * 0.3, y: h * 0.9, r: stall * 0.7 });
  const pipe = Math.max(30, u * 0.1);
  return {
    horizon: h * 0.52,
    sun: { x: w * 0.83, y: h * (wide ? 0.17 : 0.15), r: u * 0.072 } as Spot,
    // Taller on short screens, so the lamp still shows above the buttons.
    lighthouse: { x: w * (wide ? 0.953 : 0.945), y: h * 0.445, r: h < 500 ? h * 0.27 : Math.min(h * 0.19, w * 0.25) } as Spot,
    moon: { x: w * 0.77, y: h * 0.14, r: u * 0.062 } as Spot,
    pipe: { x: w * (wide ? 0.855 : 0.12), y: h * (wide ? 0.81 : 0.74), r: pipe } as Spot,
    /** Where the drain water lands. */
    pool: h * (wide ? 0.81 : 0.74) + pipe * 1.42,
    stalls: stalls as Spot[],
  };
}

export function rng(seed: number) {
  let s = seed;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}

function linear(ctx: Ctx, x0: number, y0: number, x1: number, y1: number, stops: Stops) {
  const g = ctx.createLinearGradient(x0, y0, x1, y1);
  for (const [at, color] of stops) g.addColorStop(at, color);
  return g;
}

/** A vertical gradient. */
const down = (ctx: Ctx, y0: number, y1: number, stops: Stops) => linear(ctx, 0, y0, 0, y1, stops);

function band(ctx: Ctx, w: number, y0: number, y1: number, stops: Stops) {
  ctx.fillStyle = down(ctx, y0, y1, stops);
  ctx.fillRect(-PAD, y0, w + PAD * 2, y1 - y0);
}

/** `rgb` is "r,g,b"; fades to nothing at the rim. */
function glow(ctx: Ctx, x: number, y: number, r: number, rgb: string, alpha: number, squash = 1, core = 0) {
  if (r <= 0) return;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(1, squash);
  const g = ctx.createRadialGradient(0, 0, r * core, 0, 0, r);
  g.addColorStop(0, `rgba(${rgb},${alpha})`);
  g.addColorStop((1 + core) / 2, `rgba(${rgb},${alpha * 0.45})`);
  g.addColorStop(1, `rgba(${rgb},0)`);
  ctx.fillStyle = g;
  ctx.fillRect(-r, -r, r * 2, r * 2);
  ctx.restore();
}

function fill(ctx: Ctx, style: string | CanvasGradient, path: () => void) {
  ctx.fillStyle = style;
  ctx.beginPath();
  path();
  ctx.fill();
}

function trace(ctx: Ctx, points: readonly Point[]) {
  for (const [x, y] of points) ctx.lineTo(x, y);
}

const poly = (ctx: Ctx, style: string | CanvasGradient, points: readonly Point[]) => fill(ctx, style, () => trace(ctx, points));

function line(ctx: Ctx, color: string, width: number, points: readonly Point[]) {
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  trace(ctx, points);
  ctx.stroke();
}

const oval = (ctx: Ctx, style: string | CanvasGradient, x: number, y: number, rx: number, ry: number, tilt = 0) =>
  fill(ctx, style, () => ctx.ellipse(x, y, rx, ry, tilt, 0, Math.PI * 2));

/** A rolling skyline across the whole width, as points. */
function profile(w: number, y: number, amp: number, step: number, seed: number): Point[] {
  const rand = rng(seed);
  const knots: Point[] = [];
  for (let x = -PAD - step; x < w + PAD + step * 2; x += step * (0.7 + rand() * 0.6)) {
    knots.push([x, y + (rand() - 0.5) * amp * 2]);
  }
  const points: Point[] = [];
  for (let i = 1; i < knots.length; i++) {
    const [x0, y0] = knots[i - 1]!;
    const [x1, y1] = knots[i]!;
    for (let k = 0; k < 6; k++) {
      const t = k / 6;
      const ease = (1 - Math.cos(t * Math.PI)) / 2;
      points.push([x0 + (x1 - x0) * t, y0 + (y1 - y0) * ease]);
    }
  }
  return points;
}

/** Everything under a skyline, down to `bottom`, with an optional lit crest. */
function land(ctx: Ctx, points: readonly Point[], bottom: number, style: string | CanvasGradient, crest?: string, width = 2) {
  fill(ctx, style, () => {
    trace(ctx, points);
    ctx.lineTo(points[points.length - 1]![0], bottom);
    ctx.lineTo(points[0]![0], bottom);
  });
  if (crest) line(ctx, crest, width, points);
}

/** Small repeatable grain, as one pattern so it costs nothing to lay down. */
function speckle(ctx: Ctx, colors: readonly string[], count: number, seed: number) {
  const tile = document.createElement('canvas');
  tile.width = tile.height = 128;
  const t = tile.getContext('2d');
  if (!t) return 'transparent';
  const rand = rng(seed);
  for (let i = 0; i < count; i++) {
    t.fillStyle = colors[i % colors.length]!;
    t.fillRect(rand() * 127, rand() * 127, 1 + (i % 3 === 0 ? 1 : 0), 1);
  }
  return ctx.createPattern(tile, 'repeat') ?? 'transparent';
}

interface CloudTones {
  shade: string;
  body: string;
  lit: string;
}

/** Overlapping soft puffs: a shaded mass, the body over it, and tops catching the light. */
function cloud(ctx: Ctx, x: number, y: number, s: number, tones: CloudTones, alpha: number, seed: number) {
  const rand = rng(seed);
  const puffs: Spot[] = [];
  for (let i = 0; i < 13; i++) {
    const t = i / 12 - 0.5;
    const swell = 1 - Math.abs(t) * 1.5;
    puffs.push({ x: x + t * s * 1.9, y: y - swell * s * 0.3 * (0.5 + rand()), r: s * (0.16 + swell * 0.26 * (0.6 + rand() * 0.6)) });
  }
  const puff = (p: Spot, dx: number, dy: number, k: number, rgb: string, a: number, core: number) =>
    glow(ctx, p.x + dx * p.r, p.y + dy * p.r, p.r * k, rgb, a * alpha, 1, core);
  for (const p of puffs) puff(p, -0.05, 0.14, 1.12, tones.shade, 1, 0.6);
  for (const p of puffs) puff(p, 0.04, -0.06, 0.98, tones.body, 1, 0.55);
  for (const p of puffs) puff(p, 0.2, -0.3, 0.66, tones.lit, 0.95, 0.2);
  // A long soft base ties the puffs together.
  glow(ctx, x, y + s * 0.08, s * 1.15, tones.shade, 0.55 * alpha, 0.22);
}

interface FacetTones {
  top: string;
  bottom: string;
  lit: string;
  shadow: string;
  crest: string;
}

/** An icy peak: flat facets, warm on the side facing the light, over a broken skyline. */
function peaks(ctx: Ctx, points: readonly Point[], base: number, tones: FacetTones, seed: number) {
  const rand = rng(seed);
  const rough: Point[] = [points[0]!];
  for (let i = 1; i < points.length; i++) {
    const [x0, y0] = points[i - 1]!;
    const [x1, y1] = points[i]!;
    for (let k = 1; k <= 4; k++) {
      const jag = k === 4 || y0 === base || y1 === base ? 0 : (rand() - 0.5) * 9;
      rough.push([x0 + ((x1 - x0) * k) / 4, y0 + ((y1 - y0) * k) / 4 + jag]);
    }
  }
  const high = Math.min(...points.map((p) => p[1]));
  ctx.save();
  ctx.beginPath();
  trace(ctx, rough);
  ctx.clip();
  ctx.fillStyle = down(ctx, high, base, [[0, tones.top], [1, tones.bottom]]);
  ctx.fillRect(-PAD, high - 10, points[points.length - 1]![0] + PAD * 2, base - high + 10);
  for (let i = 1; i < points.length; i++) {
    const [x0, y0] = points[i - 1]!;
    const [x1, y1] = points[i]!;
    const peak = Math.min(y0, y1);
    const lean = (base - peak) * 0.3;
    poly(ctx, down(ctx, peak, base, [[0, y1 > y0 ? tones.lit : tones.shadow], [1, 'rgba(0,0,0,0)']]), [
      [x0, y0 - 8],
      [x1, y1 - 8],
      [x1 - lean * 0.4, (y1 + base) / 2],
      [x1 - lean, base],
      [x0 - lean, base],
    ]);
  }
  ctx.restore();
  line(ctx, tones.crest, 1.2, rough);
}

/** A grassy headland: a smooth skyline, soft shade behind each rise and scrub on its flanks. */
function headland(ctx: Ctx, points: readonly Point[], base: number, tones: FacetTones, seed: number) {
  const high = Math.min(...points.map((p) => p[1]));
  const left = points[0]![0];
  const right = points[points.length - 1]![0];
  const skyline = () => {
    ctx.beginPath();
    ctx.moveTo(left, base);
    ctx.lineTo(left, points[0]![1]);
    for (let i = 1; i < points.length - 1; i++) {
      const [x, y] = points[i]!;
      const [nx, ny] = points[i + 1]!;
      ctx.quadraticCurveTo(x, y, (x + nx) / 2, (y + ny) / 2);
    }
    ctx.lineTo(right, points[points.length - 1]![1]);
    ctx.lineTo(right, base);
  };
  ctx.save();
  skyline();
  ctx.fillStyle = down(ctx, high, base, [[0, tones.top], [1, tones.bottom]]);
  ctx.fill();
  ctx.clip();
  for (const [x, y] of points) {
    const s = (base - y) * 0.9;
    if (s < 6) continue;
    glow(ctx, x - s * 0.55, y + s * 0.7, s, tones.shadow, 0.5, 1, 0.15);
    glow(ctx, x + s * 0.35, y + s * 0.25, s * 0.8, tones.lit, 0.55);
  }
  const rand = rng(seed);
  for (let i = 0; i < 90; i++) {
    const x = left + rand() * (right - left);
    const y = high + rand() * (base - high);
    const r = 2 + rand() * 4;
    oval(ctx, `rgba(${tones.shadow},${0.18 + rand() * 0.2})`, x, y, r * 1.6, r * 0.7);
    oval(ctx, `rgba(${tones.lit},0.28)`, x + r * 0.5, y - r * 0.45, r, r * 0.4);
  }
  skyline();
  ctx.strokeStyle = tones.crest;
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.restore();
}

/** A rounded stone, lit from the upper right, with its contact shadow. */
function pebble(ctx: Ctx, x: number, y: number, r: number, color: string, dark: string) {
  oval(ctx, 'rgba(60,40,30,0.22)', x - r * 0.3, y + r * 0.45, r * 1.15, r * 0.42);
  const g = ctx.createRadialGradient(x + r * 0.35, y - r * 0.35, r * 0.1, x, y, r * 1.15);
  g.addColorStop(0, color);
  g.addColorStop(1, dark);
  oval(ctx, g, x, y, r, r * 0.72);
  oval(ctx, 'rgba(255,255,255,0.55)', x + r * 0.34, y - r * 0.3, r * 0.22, r * 0.13, -0.4);
}

/** A fan shell with ribs. */
function shell(ctx: Ctx, x: number, y: number, r: number, color: string, dark: string, turn: number) {
  oval(ctx, 'rgba(60,40,30,0.2)', x - r * 0.25, y + r * 0.2, r, r * 0.38);
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(turn);
  fill(ctx, linear(ctx, r * 0.6, -r, -r * 0.6, r * 0.2, [[0, '#fff6e4'], [0.45, color], [1, dark]]), () => {
    ctx.moveTo(0, r * 0.25);
    for (let i = 0; i <= 6; i++) {
      const a = Math.PI * (1.08 + (i / 6) * 0.84);
      const b = Math.PI * (1.08 + ((i - 0.5) / 6) * 0.84);
      if (i === 0) ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r * 0.85);
      else ctx.quadraticCurveTo(Math.cos(b) * r * 1.17, Math.sin(b) * r, Math.cos(a) * r, Math.sin(a) * r * 0.85);
    }
  });
  for (let i = 1; i < 6; i++) {
    const a = Math.PI * (1.08 + (i / 6) * 0.84);
    line(ctx, 'rgba(120,70,50,0.3)', 1, [[0, r * 0.16], [Math.cos(a) * r * 0.92, Math.sin(a) * r * 0.78]]);
  }
  ctx.restore();
}

/** Blades of dune grass fanning out from a point. */
function grass(ctx: Ctx, x: number, y: number, tall: number, seed: number) {
  const rand = rng(seed);
  glow(ctx, x, y, tall * 0.7, '110,80,40', 0.35, 0.25);
  for (let i = 0; i < 26; i++) {
    const lean = (rand() - 0.5) * tall * 1.1;
    const reach = tall * (0.5 + rand() * 0.55);
    const root = x + (rand() - 0.5) * tall * 0.45;
    fill(ctx, ['#5f7a45', '#7e9651', '#a5ad62', '#c6bd74'][i % 4]!, () => {
      ctx.moveTo(root - 2.2, y);
      ctx.quadraticCurveTo(root + lean * 0.2, y - reach * 0.8, root + lean, y - reach);
      ctx.quadraticCurveTo(root + lean * 0.3, y - reach * 0.7, root + 2.2, y);
    });
  }
}

/** Short level strokes, thinning and fading toward the horizon. */
function swells(ctx: Ctx, rgb: string, w: number, top: number, bottom: number, count: number, alpha: number, seed: number) {
  const rand = rng(seed);
  for (let i = 0; i < count; i++) {
    const depth = rand();
    const y = top + depth * depth * (bottom - top);
    const length = 6 + depth * 44 * (0.4 + rand());
    const x = -PAD + rand() * (w + PAD * 2);
    fill(ctx, `rgba(${rgb},${alpha * (0.35 + depth * 0.65)})`, () => {
      ctx.moveTo(x, y);
      ctx.quadraticCurveTo(x + length / 2, y - 1 - depth * 2.5, x + length, y);
      ctx.quadraticCurveTo(x + length / 2, y + depth * 1.2, x, y);
    });
  }
}

/** The broken reflection of a light on water, widening toward the viewer. */
function glitter(ctx: Ctx, rgb: string, x: number, top: number, bottom: number, spread: number, seed: number) {
  const rand = rng(seed);
  glow(ctx, x, top, spread * 2.2, rgb, 0.5, 0.18);
  for (let i = 0; i < 110; i++) {
    const depth = rand();
    const y = top + 1 + depth * depth * (bottom - top);
    const half = spread * (0.25 + depth * 1.1);
    const off = (rand() + rand() - 1) * half;
    const long = 3 + rand() * (6 + depth * 20);
    oval(ctx, `rgba(${rgb},${(1 - Math.abs(off) / half) * (0.9 - depth * 0.35)})`, x + off, y, long / 2, 0.7 + depth);
  }
}

// ---------------------------------------------------------------- Low Tide

function lighthouse(ctx: Ctx, x: number, base: number, tall: number) {
  const foot = tall * 0.14;
  const neck = tall * 0.095;
  const top = base - tall;
  const half = (t: number) => foot + (neck - foot) * t;
  /** One slice of the tower, shaded round: dark on the left, bright right of centre. */
  const slice = (t0: number, t1: number, dark: string, mid: string, bright: string) => {
    const g = linear(ctx, x - foot, 0, x + foot, 0, [[0.08, dark], [0.45, mid], [0.7, bright], [0.95, mid]]);
    fill(ctx, g, () => {
      ctx.moveTo(x - half(t0), base - tall * t0);
      ctx.lineTo(x - half(t1), base - tall * t1);
      ctx.quadraticCurveTo(x, base - tall * t1 + half(t1) * 0.35, x + half(t1), base - tall * t1);
      ctx.lineTo(x + half(t0), base - tall * t0);
      ctx.quadraticCurveTo(x, base - tall * t0 + half(t0) * 0.35, x - half(t0), base - tall * t0);
    });
  };
  slice(0, 0.3, '#93a2ab', '#ece6d8', '#fffaec');
  slice(0.3, 0.55, '#7c3b3c', '#c75f4c', '#ea8a68');
  slice(0.55, 0.82, '#93a2ab', '#ece6d8', '#fffaec');
  slice(0.82, 1, '#7c3b3c', '#c75f4c', '#ea8a68');
  for (const t of [0.14, 0.43, 0.7]) oval(ctx, '#38515f', x + neck * 0.15, base - tall * t, tall * 0.016, tall * 0.028);
  // Gallery, lamp room and roof.
  const lamp = top - tall * 0.08;
  glow(ctx, x, lamp, tall * 0.5, '255,221,140', 0.6);
  ctx.fillStyle = '#2c4753';
  ctx.fillRect(x - neck * 1.35, top - tall * 0.022, neck * 2.7, tall * 0.035);
  ctx.fillStyle = linear(ctx, x - neck, 0, x + neck, 0, [[0, '#f0b44e'], [0.6, '#fff6cf'], [1, '#ffd577']]);
  ctx.fillRect(x - neck * 0.8, top - tall * 0.13, neck * 1.6, tall * 0.11);
  ctx.fillStyle = '#2c4753';
  for (const d of [-0.8, -0.27, 0.27, 0.72]) ctx.fillRect(x + neck * d, top - tall * 0.13, 1.2, tall * 0.11);
  fill(ctx, linear(ctx, x - neck, 0, x + neck, 0, [[0, '#213b48'], [0.7, '#56808a'], [1, '#2c4753']]), () => {
    ctx.moveTo(x - neck * 1.1, top - tall * 0.13);
    ctx.quadraticCurveTo(x - neck * 0.7, top - tall * 0.23, x, top - tall * 0.24);
    ctx.quadraticCurveTo(x + neck * 0.7, top - tall * 0.23, x + neck * 1.1, top - tall * 0.13);
  });
  line(ctx, '#2c4753', 1.5, [[x, top - tall * 0.24], [x, top - tall * 0.29]]);
}

function lowTide(): LayerSpec[] {
  const clouds: CloudTones = { shade: '150,188,207', body: '238,243,236', lit: '255,250,232' };
  return [
    {
      top: 0,
      paint(ctx, w, h) {
        const { horizon, sun } = sceneSpots(w, h);
        band(ctx, w, 0, horizon, [[0, '#3f8fc0'], [0.35, '#6fb4d2'], [0.68, '#b5dcd8'], [0.88, '#efe7c6'], [1, '#ffdcae']]);
        glow(ctx, sun.x, sun.y, sun.r * 6.5, '255,232,170', 0.62);
        glow(ctx, sun.x, sun.y, sun.r * 2.1, '255,245,205', 0.85);
        const face = ctx.createRadialGradient(sun.x + sun.r * 0.2, sun.y - sun.r * 0.2, 0, sun.x, sun.y, sun.r);
        face.addColorStop(0, '#fffff6');
        face.addColorStop(0.6, '#fff8c8');
        face.addColorStop(1, '#ffe48c');
        oval(ctx, face, sun.x, sun.y, sun.r, sun.r);
        // Thin high cloud.
        const rand = rng(3);
        for (let i = 0; i < 16; i++) {
          glow(ctx, rand() * w, h * (0.04 + rand() * 0.3), Math.min(w, h) * (0.1 + rand() * 0.22), '255,252,240', 0.2, 0.07);
        }
        // Far islands, pale with distance.
        land(ctx, [[w * 0.33, horizon], [w * 0.4, horizon - h * 0.018], [w * 0.45, horizon - h * 0.012], [w * 0.53, horizon - h * 0.028], [w * 0.62, horizon]], horizon, '#9cc4c6');
        band(ctx, w, horizon, h, [[0, '#6fb0bb'], [0.07, '#3f97ab'], [0.22, '#24788f'], [0.34, '#3b9ea4'], [0.5, '#7cc8ba'], [1, '#7cc8ba']]);
        glow(ctx, sun.x, horizon, w * 0.55, '255,226,180', 0.55, 0.09);
        swells(ctx, '14,76,104', w, horizon + 4, h * 0.72, 130, 0.45, 5);
        swells(ctx, '196,236,226', w, horizon + 3, h * 0.72, 120, 0.6, 6);
        glitter(ctx, '255,242,196', sun.x, horizon, h * 0.7, sun.r * 0.9, 9);
      },
    },
    {
      top: 0,
      bottom: 0.52,
      drift: 16,
      period: 90,
      paint(ctx, w, h) {
        const s = Math.min(w, h) * 0.13;
        cloud(ctx, w * 0.13, h * 0.15, s, clouds, 1, 4);
        cloud(ctx, w * 0.62, h * 0.08, s * 0.6, clouds, 0.9, 12);
        cloud(ctx, w * 0.06, h * 0.355, s * 0.75, clouds, 0.92, 8);
        cloud(ctx, w * 0.93, h * 0.31, s * 0.6, clouds, 0.8, 21);
        cloud(ctx, w * 0.42, h * 0.43, s * 0.55, clouds, 0.6, 30);
      },
    },
    {
      top: 0,
      bottom: 0.6,
      paint(ctx, w, h) {
        const { horizon, lighthouse: tower } = sceneSpots(w, h);
        const at = (x: number, up: number): Point => [w * x, horizon - h * up];
        // Back ridge first, hazed; then the nearer, greener one.
        headland(ctx, [[-PAD, horizon - h * 0.09], at(0.02, 0.1), at(0.07, 0.14), at(0.12, 0.1), at(0.17, 0.075), at(0.23, 0.095), at(0.29, 0.04), at(0.37, 0)], horizon, {
          top: '#86b3bd', bottom: '#a9cbc5', lit: '255,238,200', shadow: '70,112,150', crest: 'rgba(255,241,205,0.55)',
        }, 11);
        headland(ctx, [[-PAD, horizon - h * 0.06], at(0.03, 0.08), at(0.08, 0.064), at(0.13, 0.03), at(0.19, 0.022), at(0.27, 0)], horizon, {
          top: '#6da283', bottom: '#4b8079', lit: '240,222,146', shadow: '26,74,92', crest: 'rgba(214,232,160,0.7)',
        }, 12);
        headland(ctx, [at(0.63, 0), at(0.69, 0.022), at(0.76, 0.055), at(0.82, 0.04), at(0.89, 0.07), [tower.x - tower.r * 0.3, tower.y], [tower.x, tower.y - 3], [tower.x + tower.r * 0.3, tower.y], [w + PAD, horizon - h * 0.055]], horizon, {
          top: '#7aab84', bottom: '#4f837b', lit: '240,222,146', shadow: '26,74,92', crest: 'rgba(222,236,166,0.75)',
        }, 13);
        // Rock along the waterline, and surf at its foot.
        const rand = rng(14);
        for (let i = 0; i < 16; i++) {
          const x = w * (i < 7 ? rand() * 0.22 : 0.68 + rand() * 0.32);
          const s = 5 + rand() * 9;
          poly(ctx, '#7d8d8c', [[x - s, horizon + 2], [x - s * 0.3, horizon - s * 0.8], [x + s * 0.4, horizon - s * 0.6], [x + s, horizon + 2]]);
          poly(ctx, '#c4c4ac', [[x - s * 0.3, horizon - s * 0.8], [x + s * 0.4, horizon - s * 0.6], [x + s, horizon + 2], [x + s * 0.15, horizon - s * 0.2]]);
          glow(ctx, x, horizon + 3, s * 1.6, '240,255,250', 0.75, 0.16);
        }
        lighthouse(ctx, tower.x, tower.y + 3, tower.r);
      },
    },
    {
      top: 0.64,
      paint(ctx, w, h) {
        // Wet sand, mirroring the sky, with the foam's shadow along its edge.
        const shore = profile(w, h * 0.7, h * 0.006, 110, 22);
        land(ctx, shore, h + PAD, down(ctx, h * 0.69, h, [[0, '#8fae9b'], [0.08, '#b59f78'], [0.22, '#d9bd85'], [0.45, '#efd59c'], [1, '#e2bd83']]));
        for (let i = 0; i < 9; i++) {
          glow(ctx, (w * (i + 0.5)) / 9, h * (0.722 + (i % 3) * 0.008), Math.min(w, h) * 0.14, '190,232,232', 0.55, 0.11);
        }
        glow(ctx, sceneSpots(w, h).sun.x, h * 0.74, Math.min(w, h) * 0.2, '255,238,190', 0.7, 0.22);
        // Soft dunes, each with a sunlit crest and a shaded hollow.
        for (const [y, amp, seed] of [[0.8, 0.012, 23], [0.875, 0.022, 24], [0.95, 0.02, 25]] as const) {
          const crest = profile(w, h * y, h * amp, 130, seed);
          land(ctx, crest, h + PAD, down(ctx, h * (y - amp), h * (y + 0.1), [[0, '#f4dca4'], [0.4, '#e6c48a'], [1, '#cca370']]), 'rgba(255,244,204,0.4)', 1.5);
          line(ctx, 'rgba(150,105,66,0.12)', 4, crest.map(([x, py]) => [x, py - 2.5] as const));
        }
        ctx.fillStyle = speckle(ctx, ['rgba(120,84,50,0.28)', 'rgba(255,248,220,0.55)'], 260, 8);
        ctx.fillRect(-PAD, h * 0.73, w + PAD * 2, h * 0.27 + PAD);
        const rand = rng(77);
        const u = Math.min(w, h);
        for (let i = 0; i < 24; i++) {
          // More toward the sides, where the board is not.
          const x = rand() * w * 0.34 + (i % 2 ? w * 0.66 : 0);
          const depth = rand();
          const y = h * (0.77 + depth * 0.22);
          const r = u * (0.004 + depth * 0.009);
          if (i % 4 === 0) shell(ctx, x, y, r * 2, '#f3b79a', '#c2745f', (rand() - 0.5) * 1.6);
          else if (i % 4 === 2) shell(ctx, x, y, r * 1.6, '#f4e3c4', '#b59a78', (rand() - 0.5) * 1.6);
          else pebble(ctx, x, y, r, ['#e4e6d2', '#e8cfba', '#cfc4ae'][i % 3]!, ['#8da393', '#ae8670', '#8c8272'][i % 3]!);
        }
        // A starfish, and grass in the corners.
        const star: Point[] = [];
        for (let i = 0; i < 10; i++) {
          const a = (i / 10) * Math.PI * 2 - 1.2;
          const r = u * (i % 2 ? 0.012 : 0.034);
          star.push([w * 0.09 + Math.cos(a) * r, h * 0.93 + Math.sin(a) * r * 0.75]);
        }
        oval(ctx, 'rgba(60,40,30,0.2)', w * 0.09 - 3, h * 0.93 + u * 0.012, u * 0.028, u * 0.012);
        poly(ctx, '#e9855c', star);
        for (let i = 0; i < 10; i += 2) line(ctx, '#ffbd8a', u * 0.005, [[w * 0.09, h * 0.93], [(star[i]![0] * 2 + w * 0.09) / 3, (star[i]![1] * 2 + h * 0.93) / 3]]);
        grass(ctx, w * 0.012, h + 6, u * 0.16, 31);
        grass(ctx, w * 0.985, h + 6, u * 0.19, 32);
      },
    },
    {
      top: 0.6,
      bottom: 0.76,
      drift: 12,
      period: 19,
      bob: 4,
      paint(ctx, w, h) {
        // Two lines of surf: one breaking offshore, one running up the sand.
        const far = profile(w, h * 0.645, h * 0.004, 70, 41);
        line(ctx, 'rgba(30,110,128,0.4)', 4, far.map(([x, y]) => [x, y + 4] as const));
        for (let i = 0; i < far.length; i += 17) line(ctx, `rgba(240,255,250,${0.3 + (i % 5) * 0.08})`, 1.5, far.slice(i, i + 5 + (i % 7)));
        const edge = profile(w, h * 0.696, h * 0.006, 48, 42);
        fill(ctx, down(ctx, h * 0.67, h * 0.71, [[0, 'rgba(210,246,238,0)'], [1, 'rgba(232,252,244,0.85)']]), () => {
          ctx.moveTo(-PAD, h * 0.67);
          ctx.lineTo(w + PAD, h * 0.67);
          for (let i = edge.length - 1; i >= 0; i--) ctx.lineTo(edge[i]![0], edge[i]![1]);
        });
        line(ctx, 'rgba(110,88,60,0.22)', 4, edge.map(([x, y]) => [x, y + 4] as const));
        line(ctx, '#fbfff9', 3, edge);
        const rand = rng(43);
        for (let i = 0; i < 90; i++) {
          const [x, y] = edge[Math.floor(rand() * edge.length)]!;
          oval(ctx, `rgba(255,255,255,${0.4 + rand() * 0.5})`, x + rand() * 8, y - rand() * rand() * 16, 1 + rand() * 2.2, 0.8 + rand());
        }
      },
    },
  ];
}

// ------------------------------------------------------------- Kelp Market

/** A ribbon of kelp rising from (x, base), with leaves, lit down its right side. */
function kelp(ctx: Ctx, x: number, base: number, tall: number, width: number, phase: number, dark: string, mid: string, lit: string) {
  const at = (t: number) => x + Math.sin(t * 6 + phase) * width * 0.9 * (0.3 + t);
  const g = down(ctx, base - tall, base, [[0, mid], [1, dark]]);
  const leaf = (t: number, side: number, k: number) => {
    const px = at(t);
    const py = base - t * tall;
    const long = width * 2.3 * k;
    const tip: Point = [px + side * long, py - long * 0.75];
    fill(ctx, g, () => {
      ctx.moveTo(px, py);
      ctx.quadraticCurveTo(px + side * long * 0.15, py - long * 0.75, tip[0], tip[1]);
      ctx.quadraticCurveTo(px + side * long * 0.8, py - long * 0.05, px, py);
    });
    ctx.strokeStyle = lit;
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(px, py);
    ctx.quadraticCurveTo(px + side * long * 0.5, py - long * 0.3, tip[0], tip[1]);
    ctx.stroke();
  };
  for (let i = 2; i < 12; i++) leaf(i / 12, i % 2 ? 1 : -1, 1 - i / 22);
  const edge = (side: number) =>
    Array.from({ length: 25 }, (_, i) => [at(i / 24) + (side * width * (1 - (i / 24) * 0.75)) / 2, base - (i / 24) * tall] as const);
  poly(ctx, g, [...edge(-1), ...edge(1).reverse()]);
  line(ctx, lit, Math.max(1, width * 0.14), edge(0.55));
}

/** A boulder: a lumpy dome lit from above. */
function rock(ctx: Ctx, x: number, y: number, r: number, top: string, bottom: string, seed: number) {
  const rand = rng(seed);
  const points: Point[] = [[x - r, y + r * 0.3]];
  for (let i = 0; i <= 6; i++) {
    const a = Math.PI * (1 + i / 6);
    const k = 0.82 + rand() * 0.3;
    points.push([x + Math.cos(a) * r * k, y + Math.sin(a) * r * 0.62 * k]);
  }
  points.push([x + r, y + r * 0.3]);
  poly(ctx, linear(ctx, x + r * 0.4, y - r * 0.7, x - r * 0.2, y + r * 0.3, [[0, top], [1, bottom]]), points);
  line(ctx, 'rgba(190,240,210,0.3)', 1.5, points.slice(3, 7));
}

/** A branching coral. */
function coral(ctx: Ctx, x: number, y: number, tall: number, color: string, tip: string, seed: number) {
  const rand = rng(seed);
  const branch = (px: number, py: number, angle: number, length: number, width: number) => {
    const nx = px + Math.cos(angle) * length;
    const ny = py + Math.sin(angle) * length;
    line(ctx, color, width, [[px, py], [nx, ny]]);
    if (length < tall * 0.14) {
      oval(ctx, tip, nx, ny, width * 0.55, width * 0.55);
      return;
    }
    branch(nx, ny, angle - 0.35 - rand() * 0.3, length * 0.68, width * 0.72);
    branch(nx, ny, angle + 0.35 + rand() * 0.3, length * 0.68, width * 0.72);
    if (rand() > 0.55) branch(nx, ny, angle + (rand() - 0.5) * 0.3, length * 0.6, width * 0.6);
  };
  branch(x, y, -Math.PI / 2, tall * 0.42, tall * 0.13);
}

function lantern(ctx: Ctx, x: number, y: number, r: number) {
  glow(ctx, x, y, r * 4.2, '255,186,92', 0.55);
  line(ctx, '#3b2a1c', 1.5, [[x, y - r * 1.9], [x, y - r]]);
  const g = ctx.createRadialGradient(x, y, 0, x, y, r * 1.2);
  g.addColorStop(0, '#fff8d4');
  g.addColorStop(0.55, '#ffc95c');
  g.addColorStop(1, '#d9722f');
  oval(ctx, g, x, y, r * 0.85, r);
  ctx.fillStyle = '#5a3b24';
  ctx.fillRect(x - r * 0.5, y - r * 1.15, r, r * 0.32);
  ctx.fillRect(x - r * 0.4, y + r * 0.88, r * 0.8, r * 0.26);
}

interface Awning {
  a: string;
  aDark: string;
  b: string;
  bDark: string;
}

function stall(ctx: Ctx, x: number, base: number, s: number, awning: Awning, seed: number) {
  const wood = linear(ctx, x - s, 0, x + s, 0, [[0, '#4a3326'], [0.6, '#8a6040'], [1, '#6a4932']]);
  glow(ctx, x, base, s * 1.7, '4,20,22', 0.6, 0.2);
  // Lamp light spilling into the booth.
  ctx.fillStyle = down(ctx, base - s * 1.25, base - s * 0.5, [[0, '#14302d'], [1, '#6b5433']]);
  ctx.fillRect(x - s * 0.8, base - s * 1.25, s * 1.6, s * 0.75);
  ctx.fillStyle = wood;
  ctx.fillRect(x - s * 0.86, base - s * 1.35, s * 0.1, s * 1.35);
  ctx.fillRect(x + s * 0.76, base - s * 1.35, s * 0.1, s * 1.35);
  // Counter: planks under a pale top edge.
  poly(ctx, wood, [[x - s, base], [x - s * 0.95, base - s * 0.55], [x + s * 0.95, base - s * 0.55], [x + s, base]]);
  for (let i = 1; i < 6; i++) line(ctx, 'rgba(30,18,10,0.45)', 1.5, [[x - s + (i / 3) * s, base - s * 0.52], [x - s + (i / 3) * s, base]]);
  line(ctx, '#d9ab6d', s * 0.08, [[x - s * 0.98, base - s * 0.55], [x + s * 0.98, base - s * 0.55]]);
  // Goods: little jars of sea glass.
  const rand = rng(seed);
  for (let i = 0; i < 6; i++) {
    const px = x - s * 0.58 + i * s * 0.23;
    const r = s * (0.08 + rand() * 0.04);
    pebble(ctx, px, base - s * 0.58 - r * 0.6, r, ['#ffd58a', '#a9ead2', '#f7a8a0'][i % 3]!, ['#b9772f', '#2f8b76', '#a84a5c'][i % 3]!);
  }
  // Striped, scalloped awning.
  const top = base - s * 1.66;
  const hem = base - s * 1.18;
  const n = 7;
  for (let i = 0; i < n; i++) {
    const l = x - s * 1.08 + (i * s * 2.16) / n;
    const r = l + (s * 2.16) / n;
    const upper = (px: number) => x + (px - x) * 0.66;
    const odd = i % 2 === 1;
    fill(ctx, down(ctx, top, hem + s * 0.2, [[0, odd ? awning.b : awning.a], [1, odd ? awning.bDark : awning.aDark]]), () => {
      ctx.moveTo(upper(l), top);
      ctx.lineTo(upper(r), top);
      ctx.lineTo(r, hem);
      ctx.quadraticCurveTo((l + r) / 2, hem + s * 0.3, l, hem);
    });
  }
  // Shade where the awning turns down, and light along its ridge.
  ctx.fillStyle = down(ctx, hem, hem + s * 0.3, [[0, 'rgba(10,20,20,0.4)'], [1, 'rgba(10,20,20,0)']]);
  ctx.fillRect(x - s * 0.76, hem + s * 0.12, s * 1.52, s * 0.18);
  line(ctx, 'rgba(255,250,220,0.75)', 2, [[x - s * 0.71, top], [x + s * 0.71, top]]);
  lantern(ctx, x - s * 0.95, hem + s * 0.34, s * 0.14);
  lantern(ctx, x + s * 0.95, hem + s * 0.34, s * 0.14);
}

/** Where a stall's two lanterns hang, matching `stall` above. */
export function lanternSpots(stalls: readonly Spot[]): Spot[] {
  return stalls.flatMap((t) => [-0.95, 0.95].map((side) => ({ x: t.x + side * t.r, y: t.y - t.r * 0.84, r: t.r * 0.14 })));
}

function kelpMarket(): LayerSpec[] {
  return [
    {
      top: 0,
      paint(ctx, w, h) {
        band(ctx, w, 0, h, [[0, '#8fdcbc'], [0.18, '#4fb39a'], [0.45, '#25807a'], [0.72, '#135459'], [1, '#0a3540']]);
        glow(ctx, w * 0.72, -h * 0.02, Math.max(w, h) * 0.55, '224,255,212', 0.6, 0.55);
        // The surface seen from below: ripples of light.
        const rand = rng(7);
        for (let i = 0; i < 70; i++) {
          const depth = rand();
          glow(ctx, rand() * w, depth * depth * h * 0.14, 12 + rand() * 40, '228,255,226', 0.4 * (1 - depth), 0.16);
        }
        // A far forest and far banks, faded into the water.
        for (let i = 0; i < 16; i++) {
          kelp(ctx, (w * (i + rand() * 0.6)) / 15, h * 0.84, h * (0.22 + rand() * 0.34), 7 + rand() * 4, i * 2.1, 'rgba(24,96,92,0.5)', 'rgba(56,142,122,0.36)', 'rgba(150,224,186,0.14)');
        }
        land(ctx, profile(w, h * 0.74, h * 0.035, 110, 40), h, down(ctx, h * 0.7, h, [[0, '#2a7973'], [1, '#14484c']]), 'rgba(170,234,196,0.3)');
      },
    },
    {
      top: 0.34,
      drift: 7,
      period: 17,
      paint(ctx, w, h) {
        const u = Math.min(w, h);
        const rand = rng(12);
        for (let i = 0; i < 9; i++) {
          kelp(ctx, (w * (i + 0.3)) / 8.5, h * 0.93, h * (0.24 + rand() * 0.26), Math.max(9, u * 0.018), i * 2, '#10453f', '#2f7d5e', 'rgba(176,230,150,0.45)');
        }
        land(ctx, profile(w, h * 0.83, h * 0.022, 90, 41), h + PAD, down(ctx, h * 0.8, h, [[0, '#2b6a5c'], [1, '#0e3032']]), 'rgba(176,230,180,0.35)');
      },
    },
    {
      top: 0.55,
      paint(ctx, w, h) {
        const u = Math.min(w, h);
        const awnings: Awning[] = [
          { a: '#ffd978', aDark: '#bd8a32', b: '#f4f0da', bDark: '#a8ac92' },
          { a: '#f08a86', aDark: '#a34a66', b: '#f6e3d6', bDark: '#ab8f91' },
          { a: '#82d4e0', aDark: '#357f9a', b: '#e6f5ee', bDark: '#86a9a8' },
        ];
        const { stalls } = sceneSpots(w, h);
        land(ctx, profile(w, h * 0.905, h * 0.014, 80, 43), h + PAD, down(ctx, h * 0.89, h, [[0, '#397062'], [1, '#12383a']]), 'rgba(200,240,190,0.35)');
        rock(ctx, w * 0.22, h * 0.95, u * 0.06, '#4c8272', '#143a3a', 3);
        rock(ctx, w * 0.76, h * 0.965, u * 0.085, '#4c8272', '#143a3a', 4);
        for (let i = stalls.length - 1; i >= 0; i--) stall(ctx, stalls[i]!.x, stalls[i]!.y, stalls[i]!.r, awnings[i]!, i + 4);
        coral(ctx, w * 0.245, h * 0.99, u * 0.1, '#d86f68', '#ffb49a', 5);
        coral(ctx, w * 0.755, h * 0.99, u * 0.13, '#b5699e', '#eeb0d6', 6);
      },
    },
    {
      top: 0.16,
      drift: 14,
      period: 12,
      paint(ctx, w, h) {
        const s = Math.max(12, Math.min(w, h) * 0.032);
        const near = (x: number, tall: number, width: number, phase: number) =>
          kelp(ctx, x, h + 10, h * tall, width, phase, '#123a1c', '#5f9a36', 'rgba(228,250,140,0.6)');
        near(w * 0.075, 0.46, s * 0.8, 2);
        near(w * 0.012, 0.74, s, 0);
        near(w * 0.93, 0.36, s * 0.8, 5);
        near(w * 0.988, 0.66, s, 3);
        rock(ctx, w * 0.02, h, s * 4.5, '#1f4a42', '#061c20', 8);
        rock(ctx, w * 0.975, h + 4, s * 5.2, '#1f4a42', '#061c20', 9);
        land(ctx, profile(w, h * 0.975, h * 0.008, 60, 44), h + PAD, '#0a2a2c', 'rgba(150,210,170,0.3)');
      },
    },
  ];
}

// ------------------------------------------------------------- Storm Drain

/** The outfall: a bolted metal ring round a dark bore, with water pouring out. */
function outfall(ctx: Ctx, x: number, y: number, r: number, pool: number) {
  const circle = (style: string | CanvasGradient, cx: number, cy: number, rr: number) => oval(ctx, style, cx, cy, rr, rr);
  glow(ctx, x - r * 0.25, y + r * 0.3, r * 1.9, '14,14,30', 0.65, 1, 0.5);
  // The concrete collar, then the barrel's thickness, then the lip.
  circle(linear(ctx, x + r, y - r, x - r, y + r, [[0, '#a7a4ab'], [0.5, '#6d6b7b'], [1, '#3b3b50']]), x, y, r * 1.34);
  circle(linear(ctx, x + r, y - r, x - r, y + r, [[0, '#2b2c40'], [1, '#77758a']]), x, y, r * 1.14);
  circle(linear(ctx, x + r * 0.8, y - r * 0.8, x - r * 0.8, y + r * 0.8, [[0, '#f4e6dc'], [0.18, '#9aa3ae'], [0.42, '#56606f'], [0.62, '#b4bac2'], [0.8, '#5d6273'], [1, '#d59c7c']]), x, y, r * 1.04);
  const bore = ctx.createRadialGradient(x + r * 0.12, y + r * 0.16, r * 0.1, x, y, r * 0.84);
  bore.addColorStop(0, '#05060f');
  bore.addColorStop(0.7, '#0d1020');
  bore.addColorStop(1, '#2d3146');
  circle(bore, x, y + r * 0.04, r * 0.84);
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2 + 0.3;
    pebble(ctx, x + Math.cos(a) * r * 1.21, y + Math.sin(a) * r * 1.21, r * 0.055, '#d3ced0', '#3e3e52');
  }
  // Rim light along the lower inside of the bore.
  ctx.strokeStyle = 'rgba(255,190,150,0.4)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(x, y + r * 0.04, r * 0.83, 0.15, Math.PI - 0.4);
  ctx.stroke();
  // Water lying in the bore and falling from the lip.
  const lip = y + r * 0.46;
  oval(ctx, down(ctx, lip - r * 0.1, lip + r * 0.1, [[0, '#4c7486'], [1, '#c4e4e4']]), x, lip, r * 0.62, r * 0.11);
  fill(ctx, down(ctx, lip, pool, [[0, 'rgba(206,240,238,0.95)'], [0.45, 'rgba(116,170,186,0.85)'], [1, 'rgba(196,228,232,0.9)']]), () => {
    ctx.moveTo(x - r * 0.6, lip);
    ctx.bezierCurveTo(x - r * 0.68, lip + r * 0.35, x - r * 0.74, pool - r * 0.4, x - r * 0.82, pool);
    ctx.lineTo(x + r * 0.82, pool);
    ctx.bezierCurveTo(x + r * 0.74, pool - r * 0.4, x + r * 0.68, lip + r * 0.35, x + r * 0.6, lip);
  });
  const rand = rng(53);
  for (let i = 0; i < 16; i++) {
    const d = rand() * 1.1 - 0.55;
    const from = lip + rand() * (pool - lip) * 0.45;
    line(ctx, `rgba(238,255,252,${0.25 + rand() * 0.55})`, 1 + rand() * 2, [[x + r * d, from], [x + r * d * 1.3, Math.min(pool, from + r * (0.25 + rand() * 0.7))]]);
  }
  line(ctx, '#f2fffc', 2.5, [[x - r * 0.6, lip], [x, lip + r * 0.05], [x + r * 0.6, lip]]);
  // Spray where it lands.
  glow(ctx, x, pool, r * 1.5, '214,240,240', 0.7, 0.32);
  for (let i = 0; i < 46; i++) {
    const off = rand() + rand() - 1;
    oval(ctx, `rgba(240,255,252,${0.3 + rand() * 0.6})`, x + off * r * 1.2, pool - rand() * rand() * r * 0.45 * (1 - Math.abs(off)), 1 + rand() * 2.4, 1 + rand() * 1.8);
  }
}

/** The seawall: a lit ledge, coursed blocks each with its own tone, and runs of damp. */
function seawall(ctx: Ctx, w: number, h: number, top: number) {
  ctx.fillStyle = down(ctx, top, h, [[0, '#7d7282'], [0.3, '#5b586e'], [1, '#2b2d43']]);
  ctx.fillRect(-PAD, top, w + PAD * 2, h - top + PAD);
  const rand = rng(51);
  const tall = Math.max(22, Math.min(w, h) * 0.055);
  for (let row = 0, y = top + tall * 0.6; y < h; row++, y += tall) {
    for (let x = -PAD - (row % 2) * tall; x < w + PAD; ) {
      const long = tall * (1.8 + rand() * 1.4);
      const tone = rand();
      ctx.fillStyle = tone > 0.5 ? `rgba(226,202,208,${(tone - 0.5) * 0.18})` : `rgba(18,18,40,${tone * 0.26})`;
      ctx.fillRect(x + 1.5, y + 1.5, long - 3, tall - 3);
      line(ctx, 'rgba(236,210,210,0.17)', 1, [[x + 3, y + 1.5], [x + long - 3, y + 1.5]]);
      line(ctx, 'rgba(16,16,34,0.42)', 1.5, [[x, y + 2], [x, y + tall]]);
      x += long;
    }
    line(ctx, 'rgba(16,16,34,0.42)', 1.5, [[-PAD, y], [w + PAD, y]]);
  }
  for (let i = 0; i < 26; i++) {
    const x = rand() * w;
    const long = h * (0.03 + rand() * 0.14);
    ctx.fillStyle = down(ctx, top, top + long, [[0, `rgba(22,30,42,${0.2 + rand() * 0.25})`], [1, 'rgba(22,30,42,0)']]);
    ctx.fillRect(x, top, 3 + rand() * 12, long);
  }
  ctx.fillStyle = speckle(ctx, ['rgba(12,12,28,0.35)', 'rgba(240,220,220,0.2)'], 200, 17);
  ctx.fillRect(-PAD, top, w + PAD * 2, h - top + PAD);
  // Coping stones, catching the low light.
  const coping = Math.max(8, h * 0.014);
  ctx.fillStyle = down(ctx, top - coping, top + coping * 0.4, [[0, '#d8ab98'], [0.4, '#98899a'], [1, '#5c566c']]);
  ctx.fillRect(-PAD, top - coping, w + PAD * 2, coping * 1.4);
  line(ctx, '#f0c8a8', 1.5, [[-PAD, top - coping], [w + PAD, top - coping]]);
  for (let x = w * 0.07; x < w; x += tall * 3.1) line(ctx, 'rgba(30,26,46,0.5)', 1.5, [[x, top - coping], [x, top + coping * 0.4]]);
  ctx.fillStyle = down(ctx, top + coping * 0.4, top + coping * 2, [[0, 'rgba(14,14,32,0.5)'], [1, 'rgba(14,14,32,0)']]);
  ctx.fillRect(-PAD, top + coping * 0.4, w + PAD * 2, coping * 1.6);
}

function stormDrain(): LayerSpec[] {
  const heavy: CloudTones = { shade: '30,32,58', body: '58,58,90', lit: '110,100,130' };
  const low: CloudTones = { shade: '60,48,80', body: '96,74,104', lit: '196,132,122' };
  return [
    {
      top: 0,
      paint(ctx, w, h) {
        const sea = h * 0.5;
        band(ctx, w, 0, sea, [[0, '#1d2340'], [0.4, '#3b3b60'], [0.72, '#6d5474'], [0.9, '#b8766e'], [1, '#eaa97a']]);
        glow(ctx, w * 0.8, sea, Math.min(w, h) * 0.75, '255,196,128', 0.75, 0.3);
        const rand = rng(5);
        for (let i = 0; i < 16; i++) {
          const y = rand() * 0.8;
          cloud(ctx, rand() * w, sea * y, Math.min(w, h) * (0.07 + rand() * 0.11), y > 0.5 ? low : heavy, 0.5, i + 60);
        }
        // Shafts of rain hanging far out.
        for (let i = 0; i < 5; i++) {
          const x = w * (0.08 + i * 0.21 + rand() * 0.08);
          const wide = w * (0.03 + rand() * 0.06);
          for (const k of [1.5, 1, 0.55]) {
            const half = (wide * k) / 2;
            poly(ctx, down(ctx, sea * 0.45, sea, [[0, 'rgba(50,48,82,0)'], [1, 'rgba(50,48,82,0.13)']]), [[x + wide / 2 - half, sea * 0.45], [x + wide / 2 + half, sea * 0.45], [x + half, sea], [x - half, sea]]);
          }
        }
        // A grey-violet sea beyond the wall, with a far breakwater.
        band(ctx, w, sea, h * 0.58, [[0, '#a9797c'], [0.3, '#5f5574'], [1, '#2c3050']]);
        swells(ctx, '244,190,156', w, sea + 2, h * 0.57, 90, 0.55, 8);
        poly(ctx, '#3a3352', [[w * 0.02, sea + 5], [w * 0.05, sea - 1], [w * 0.24, sea + 1], [w * 0.27, sea + 6]]);
      },
    },
    {
      top: 0,
      bottom: 0.52,
      drift: 20,
      period: 52,
      paint(ctx, w, h) {
        const s = Math.min(w, h) * 0.21;
        cloud(ctx, w * 0.1, h * 0.09, s * 1.2, heavy, 0.95, 4);
        cloud(ctx, w * 0.6, h * 0.05, s, heavy, 0.85, 9);
        cloud(ctx, w * 0.94, h * 0.15, s * 1.1, heavy, 0.92, 15);
        cloud(ctx, w * 0.33, h * 0.29, s * 0.7, low, 0.7, 22);
        cloud(ctx, w * 0.76, h * 0.35, s * 0.6, low, 0.6, 27);
      },
    },
    {
      top: 0.5,
      paint(ctx, w, h) {
        const { pipe, pool } = sceneSpots(w, h);
        seawall(ctx, w, h, h * 0.575);
        outfall(ctx, pipe.x, pipe.y, pipe.r, pool);
      },
    },
    {
      top: 0.76,
      drift: 9,
      period: 13,
      bob: 3,
      paint(ctx, w, h) {
        const { pipe, pool } = sceneSpots(w, h);
        const surface = profile(w, pool, h * 0.003, 40, 52);
        land(ctx, surface, h + PAD, down(ctx, pool, h, [[0, 'rgba(98,120,146,0.92)'], [0.2, '#3a4a66'], [1, '#161c33']]), 'rgba(206,234,236,0.75)', 1.5);
        swells(ctx, '232,176,150', w, pool + 5, h, 46, 0.45, 53);
        swells(ctx, '170,212,220', w, pool + 4, h, 60, 0.55, 54);
        // Foam and the fall's reflection below the pipe.
        for (let i = 1; i <= 7; i++) {
          glow(ctx, pipe.x + Math.sin(i * 2.4) * pipe.r * 0.2, pool + i * i * pipe.r * 0.022 + 3, pipe.r * (1.3 - i * 0.12), '216,244,244', 0.6 - i * 0.06, 0.12);
        }
      },
    },
  ];
}

// --------------------------------------------------------------- Ice Shelf

/** A floating slab: a snowy top, faceted blue sides, a clear edge at the waterline and its reflection. */
function floe(ctx: Ctx, x: number, y: number, wide: number, haze: number, seed: number) {
  const rand = rng(seed);
  const tall = wide * 0.17;
  const rim: Point[] = [];
  for (let i = 0; i <= 6; i++) {
    const t = i / 6;
    rim.push([x + (t - 0.5) * wide, y + Math.sin(t * Math.PI) * tall * (0.18 + rand() * 0.3)]);
  }
  const back: Point[] = [];
  for (let i = 5; i >= 1; i--) {
    const t = i / 6;
    back.push([x + (t - 0.5) * wide * 0.96, y - Math.sin(t * Math.PI) * tall * (0.3 + rand() * 0.55)]);
  }
  const foot = rim.map(([px, py], i) => [x + (px - x) * 0.9, py + tall * (i === 0 || i === 6 ? 0.45 : 0.75 + rand() * 0.45)] as const);
  // Reflection first, broken into level streaks, so the slab sits on it.
  for (let i = 0; i < 9; i++) {
    const long = wide * (0.44 - i * 0.028) * (0.7 + rand() * 0.5);
    oval(ctx, `rgba(176,218,238,${0.3 - i * 0.028})`, x + (rand() - 0.5) * wide * 0.16, y + tall * (1.15 + i * 0.22), long, tall * 0.075);
  }
  glow(ctx, x, y + tall * 0.9, wide * 0.66, '88,214,224', 0.34, 0.24);
  const sides = ['#4f7fab', '#6d9fc4', '#3f6a98', '#8dbfda', '#5b8cb8', '#a8d6e8'];
  for (let i = 0; i < 6; i++) {
    const mid = (foot[i]![1] + foot[i + 1]![1]) / 2;
    poly(ctx, down(ctx, rim[i]![1], mid, [[0, sides[i]!], [1, '#2b557f']]), [rim[i]!, rim[i + 1]!, foot[i + 1]!, foot[i]!]);
  }
  poly(ctx, linear(ctx, x + wide * 0.35, y - tall, x - wide * 0.3, y + tall * 0.4, [[0, '#ffffff'], [0.5, '#d9ecf6'], [1, '#9cc3dd']]), [...rim, ...back]);
  poly(ctx, 'rgba(120,170,205,0.35)', [rim[0]!, back[4]!, back[2]!, rim[2]!]);
  line(ctx, 'rgba(255,255,255,0.95)', 1.5, rim);
  line(ctx, 'rgba(142,244,240,0.75)', 2, foot);
  if (haze > 0) glow(ctx, x, y, wide * 0.8, '42,84,128', haze, 0.45, 0.4);
}

/** A far cliff of the shelf: flat-topped ice in upright facets. */
function cliff(ctx: Ctx, from: number, to: number, base: number, tall: number, seed: number) {
  const rand = rng(seed);
  const steps = 9;
  const tops: Point[] = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    // Falls away toward the open side.
    const slope = from < to ? 1 - t * t : 1 - (1 - t) * (1 - t);
    const a = Math.min(from, to);
    const b = Math.max(from, to);
    tops.push([a + (b - a) * t, base - tall * (from < to ? slope : 1 - (1 - t) * (1 - t)) * (0.72 + rand() * 0.42)]);
  }
  for (let i = 0; i < steps; i++) {
    const [x0, y0] = tops[i]!;
    const [x1, y1] = tops[i + 1]!;
    const lit = i % 2 === 0;
    const split = x0 + (x1 - x0) * (0.4 + rand() * 0.4);
    const mid = y0 + (y1 - y0) * ((split - x0) / (x1 - x0)) - tall * 0.04;
    poly(ctx, down(ctx, base - tall, base, [[0, lit ? '#a3c8e0' : '#6f9cc0'], [1, '#3b668f']]), [[x0, y0], [split, mid], [split, base], [x0, base]]);
    poly(ctx, down(ctx, base - tall, base, [[0, lit ? '#d6eaf5' : '#94bcd8'], [1, '#4c789f']]), [[split, mid], [x1, y1], [x1, base], [split, base]]);
    line(ctx, '#f2fbff', 2.5, [[x0, y0], [split, mid], [x1, y1]]);
  }
  ctx.fillStyle = down(ctx, base - tall * 0.3, base, [[0, 'rgba(60,110,160,0)'], [1, 'rgba(60,110,160,0.55)']]);
  ctx.fillRect(Math.min(from, to), base - tall * 0.3, Math.abs(to - from), tall * 0.3);
  line(ctx, 'rgba(150,240,235,0.7)', 2, [[Math.min(from, to), base], [Math.max(from, to), base]]);
}

function iceShelf(): LayerSpec[] {
  return [
    {
      top: 0,
      paint(ctx, w, h) {
        const { moon } = sceneSpots(w, h);
        const sea = h * 0.58;
        band(ctx, w, 0, sea, [[0, '#060b24'], [0.35, '#0e1c42'], [0.7, '#1c3a64'], [1, '#46789a']]);
        // A faint river of stars.
        const rand = rng(61);
        for (let i = 0; i < 14; i++) glow(ctx, w * (i / 13), h * (0.34 - i * 0.022 + rand() * 0.05), Math.min(w, h) * 0.2, '150,170,230', 0.09, 0.45);
        const count = Math.round((w * h) / 4200);
        for (let i = 0; i < count; i++) {
          const y = rand();
          oval(ctx, `rgba(220,234,255,${(1 - y) * (0.3 + rand() * 0.6)})`, rand() * w, y * sea * 0.92, 0.4 + rand() * rand() * 1.1, 0.4 + rand() * 0.6);
        }
        glow(ctx, moon.x, moon.y, moon.r * 6, '160,200,244', 0.38);
        glow(ctx, moon.x, moon.y, moon.r * 2, '214,234,255', 0.55, 1, 0.45);
        const face = ctx.createRadialGradient(moon.x + moon.r * 0.3, moon.y - moon.r * 0.3, 0, moon.x, moon.y, moon.r);
        face.addColorStop(0, '#ffffff');
        face.addColorStop(0.7, '#e3edf6');
        face.addColorStop(1, '#b4c8de');
        oval(ctx, face, moon.x, moon.y, moon.r, moon.r);
        for (const [dx, dy, r] of [[-0.35, -0.2, 0.22], [0.1, 0.34, 0.17], [-0.42, 0.36, 0.1], [0.34, -0.06, 0.11], [-0.04, -0.52, 0.08]] as const) {
          const cx = moon.x + dx * moon.r;
          const cy = moon.y + dy * moon.r;
          const cr = r * moon.r;
          oval(ctx, linear(ctx, cx + cr, cy - cr, cx - cr, cy + cr, [[0, 'rgba(120,145,182,0.65)'], [1, 'rgba(236,244,252,0.55)']]), cx, cy, cr, cr);
        }
        band(ctx, w, sea, h, [[0, '#4a7c9e'], [0.08, '#245078'], [0.5, '#122c52'], [1, '#081734']]);
        glow(ctx, moon.x, sea, w * 0.6, '150,206,230', 0.45, 0.07);
        swells(ctx, '130,188,218', w, sea + 3, h, 130, 0.35, 63);
        glitter(ctx, '214,236,255', moon.x, sea, h * 0.8, moon.r * 0.85, 66);
      },
    },
    {
      top: 0.34,
      bottom: 0.66,
      drift: 4,
      period: 64,
      paint(ctx, w, h) {
        const sea = h * 0.58;
        const s = Math.min(h * 0.16, w * 0.3);
        // A further, hazier range behind the shelf.
        for (const points of [
          [[-PAD, sea], [-PAD, sea - s * 0.8], [w * 0.1, sea - s * 1.2], [w * 0.17, sea - s * 0.65], [w * 0.26, sea - s * 0.8], [w * 0.4, sea]],
          [[w * 0.6, sea], [w * 0.72, sea - s * 0.6], [w * 0.8, sea - s * 0.5], [w * 0.91, sea - s * 1.1], [w + PAD, sea - s * 0.85], [w + PAD, sea]],
        ] as Point[][]) {
          peaks(ctx, points, sea, { top: '#4c78a4', bottom: '#2f5a84', lit: 'rgba(196,230,250,0.34)', shadow: 'rgba(10,26,64,0.34)', crest: 'rgba(200,234,252,0.28)' }, points.length);
        }
        cliff(ctx, -PAD, w * 0.3, sea + 1, s * 0.62, 62);
        cliff(ctx, w + PAD, w * 0.7, sea + 1, s * 0.56, 67);
      },
    },
    {
      top: 0.58,
      bottom: 0.91,
      drift: 9,
      period: 34,
      bob: 2,
      paint(ctx, w, h) {
        const s = Math.max(70, Math.min(w, h) * 0.22);
        floe(ctx, w * 0.11, h * 0.68, s, 0.2, 71);
        floe(ctx, w * 0.57, h * 0.655, s * 0.55, 0.4, 72);
        floe(ctx, w * 0.92, h * 0.715, s * 1.05, 0.15, 73);
        floe(ctx, w * 0.33, h * 0.73, s * 0.3, 0.2, 74);
      },
    },
    {
      top: 0.76,
      drift: 14,
      period: 26,
      bob: 4,
      paint(ctx, w, h) {
        const s = Math.max(100, Math.min(w, h) * 0.36);
        const water = profile(w, h * 0.9, h * 0.004, 70, 64);
        land(ctx, water, h + PAD, down(ctx, h * 0.89, h, [[0, 'rgba(18,48,82,0.55)'], [0.5, '#0c2444'], [1, '#06122a']]), 'rgba(160,214,236,0.4)', 1.5);
        swells(ctx, '120,190,220', w, h * 0.91, h, 40, 0.35, 65);
        floe(ctx, w * 0.17, h * 0.88, s, 0, 75);
        floe(ctx, w * 0.84, h * 0.915, s * 1.25, 0, 76);
      },
    },
  ];
}

// ------------------------------------------------------------- Night Harbor

/** Windows of the hill town, shared with the lights that flicker over them. */
export function harborWindows(w: number, h: number): Spot[] {
  const rand = rng(87);
  const sea = h * 0.56;
  const spots: Spot[] = [];
  for (let i = 0; i < 26; i++) {
    // Two clusters, clear of the middle where the board sits.
    const side = i % 2 ? 0.02 + rand() * 0.26 : 0.66 + rand() * 0.24;
    spots.push({ x: w * side, y: sea - 6 - rand() * Math.min(h * 0.13, w * 0.2), r: 1.6 + rand() * 1.6 });
  }
  return spots;
}

function boat(ctx: Ctx, x: number, y: number, s: number, hull: string, lit: string) {
  glow(ctx, x, y + s * 0.22, s * 1.2, '3,8,22', 0.55, 0.28);
  line(ctx, '#0c1228', Math.max(1.5, s * 0.035), [[x, y - s * 0.05], [x, y - s * 1.15]]);
  line(ctx, 'rgba(190,205,240,0.35)', 1, [[x - s * 0.8, y - s * 0.1], [x, y - s * 1.1], [x + s * 0.85, y - s * 0.12]]);
  // A furled sail along the boom.
  line(ctx, '#c9c4d8', s * 0.09, [[x + s * 0.02, y - s * 0.34], [x + s * 0.55, y - s * 0.27]]);
  fill(ctx, down(ctx, y - s * 0.15, y + s * 0.28, [[0, lit], [1, hull]]), () => {
    ctx.moveTo(x - s * 0.85, y - s * 0.14);
    ctx.quadraticCurveTo(x, y + s * 0.04, x + s * 0.92, y - s * 0.18);
    ctx.quadraticCurveTo(x + s * 0.6, y + s * 0.3, x, y + s * 0.3);
    ctx.quadraticCurveTo(x - s * 0.62, y + s * 0.3, x - s * 0.85, y - s * 0.14);
  });
  line(ctx, 'rgba(255,226,170,0.6)', 1.5, [[x - s * 0.82, y - s * 0.13], [x, y + s * 0.02], [x + s * 0.89, y - s * 0.17]]);
  lantern(ctx, x, y - s * 0.62, s * 0.07);
}

function nightHarbor(): LayerSpec[] {
  return [
    {
      top: 0,
      paint(ctx, w, h) {
        const sea = h * 0.56;
        band(ctx, w, 0, sea, [[0, '#0a0b26'], [0.45, '#1b1a4a'], [0.75, '#3c2f66'], [0.92, '#7a4a6e'], [1, '#b06a68']]);
        const rand = rng(81);
        const count = Math.round((w * h) / 5200);
        for (let i = 0; i < count; i++) {
          const y = rand();
          oval(ctx, `rgba(232,228,255,${(1 - y) * (0.25 + rand() * 0.6)})`, rand() * w, y * sea * 0.82, 0.4 + rand() * rand() * 1.2, 0.4 + rand() * 0.6);
        }
        for (const [x, y, s] of [[0.2, 0.2, 0.16], [0.62, 0.3, 0.12], [0.46, 0.09, 0.09]] as const) {
          cloud(ctx, w * x, h * y, Math.min(w, h) * s, { shade: '22,20,58', body: '50,42,92', lit: '120,92,150' }, 0.75, Math.round(x * 100));
        }
        band(ctx, w, sea, h, [[0, '#5a4670'], [0.06, '#2c2c5e'], [0.45, '#131a40'], [1, '#080c24']]);
        swells(ctx, '150,150,220', w, sea + 3, h, 120, 0.3, 83);
      },
    },
    {
      top: 0.18,
      bottom: 0.66,
      drift: 3,
      period: 70,
      paint(ctx, w, h) {
        const sea = h * 0.56;
        const tall = Math.min(h * 0.16, w * 0.24);
        for (const [points, seed] of [
          [[[-PAD, sea], [-PAD, sea - tall * 0.9], [w * 0.1, sea - tall], [w * 0.22, sea - tall * 0.55], [w * 0.36, sea]], 3],
          [[[w * 0.6, sea], [w * 0.74, sea - tall * 0.7], [w * 0.86, sea - tall * 0.62], [w + PAD, sea - tall * 0.95], [w + PAD, sea]], 5],
        ] as const) {
          headland(ctx, points as unknown as Point[], sea, { top: '#242150', bottom: '#14153a', lit: '150,130,200', shadow: '4,4,22', crest: 'rgba(190,160,220,0.3)' }, seed);
        }
        for (const spot of harborWindows(w, h)) {
          glow(ctx, spot.x, spot.y, spot.r * 6, '255,190,100', 0.3);
          ctx.fillStyle = '#ffd98a';
          ctx.fillRect(spot.x - spot.r * 0.7, spot.y - spot.r, spot.r * 1.4, spot.r * 1.9);
          // Its light trailing down the water.
          for (let k = 1; k < 5; k++) line(ctx, `rgba(255,192,110,${0.34 - k * 0.06})`, 1.5, [[spot.x - spot.r * 1.5, sea + k * 7 + spot.r * 2], [spot.x + spot.r * 1.5, sea + k * 7 + spot.r * 2]]);
        }
        const { lighthouse: spot } = sceneSpots(w, h);
        pebble(ctx, spot.x, sea + 2, spot.r * 0.3, '#39356a', '#15143a');
        lighthouse(ctx, spot.x, sea - spot.r * 0.12, spot.r);
      },
    },
    {
      top: 0.55,
      bottom: 0.93,
      drift: 8,
      period: 31,
      bob: 3,
      paint(ctx, w, h) {
        const s = Math.max(48, Math.min(w, h) * 0.12);
        boat(ctx, w * 0.12, h * 0.69, s, '#24173c', '#7a3d5a');
        boat(ctx, w * 0.62, h * 0.63, s * 0.55, '#141c3c', '#3f5a86');
        boat(ctx, w * 0.89, h * 0.75, s * 1.15, '#102a34', '#2f7d78');
      },
    },
    {
      top: 0.68,
      drift: 0,
      paint(ctx, w, h) {
        // The stone quay the player is standing on.
        const lip = h * 0.91;
        ctx.fillStyle = down(ctx, lip, h, [[0, '#3a3560'], [1, '#14122e']]);
        ctx.fillRect(-PAD, lip, w + PAD * 2, h + PAD - lip);
        line(ctx, 'rgba(200,180,235,0.5)', 2, [[-PAD, lip], [w + PAD, lip]]);
        const rand = rng(85);
        for (let x = -PAD; x < w + PAD; x += 44 + rand() * 40) line(ctx, 'rgba(8,6,24,0.6)', 2, [[x, lip + 3], [x + rand() * 8 - 4, h + PAD]]);
        const post = Math.max(30, Math.min(w, h) * 0.075);
        for (const x of [w * 0.06, w * 0.24, w * 0.78, w * 0.95]) {
          ctx.fillStyle = linear(ctx, x - post * 0.22, 0, x + post * 0.22, 0, [[0, '#1b142c'], [0.7, '#5a4468'], [1, '#2a1f3e']]);
          ctx.fillRect(x - post * 0.18, lip - post * 0.9, post * 0.36, post);
          oval(ctx, '#6a527a', x, lip - post * 0.9, post * 0.22, post * 0.09);
        }
        lantern(ctx, w * 0.06, lip - post * 1.35, post * 0.26);
        lantern(ctx, w * 0.95, lip - post * 1.35, post * 0.26);
      },
    },
  ];
}

const SPECS: Record<ThemeName, () => LayerSpec[]> = {
  'night-harbor': nightHarbor,
  'low-tide': lowTide,
  'kelp-market': kelpMarket,
  'storm-drain': stormDrain,
  'ice-shelf': iceShelf,
};

/** Accepts "Kelp Market", "kelpMarket" and "kelp-market" alike. */
export function themeName(name: string): ThemeName {
  const key = name.toLowerCase().replace(/[^a-z]/g, '');
  return THEMES.find((t) => t.replace('-', '') === key) ?? 'low-tide';
}

/**
 * The first and one past the last row of a canvas with anything painted on it,
 * found on a narrow copy so that little has to be read back. Every row is
 * transparent pixels the graphics chip would otherwise blend on every frame.
 */
function paintedRows(canvas: HTMLCanvasElement): [number, number] {
  const probe = document.createElement('canvas');
  probe.width = Math.min(64, canvas.width);
  probe.height = canvas.height;
  const ctx = probe.getContext('2d', { willReadFrequently: true });
  if (!ctx) return [0, canvas.height];
  ctx.drawImage(canvas, 0, 0, probe.width, probe.height);
  const { data } = ctx.getImageData(0, 0, probe.width, probe.height);
  let first = 0;
  let last = data.length - 1;
  // Every fourth byte is an alpha.
  while (first < data.length && !data[first + 3]) first += 4;
  while (last > first && !data[last]) last -= 4;
  if (first >= data.length) return [0, 1];
  const stride = probe.width * 4;
  return [Math.floor(first / stride), Math.floor(last / stride) + 1];
}

/** The canvas cut down to its painted rows, and how many were cut from the top. */
function trim(canvas: HTMLCanvasElement): [HTMLCanvasElement, number] {
  const [first, end] = paintedRows(canvas);
  if (first === 0 && end === canvas.height) return [canvas, 0];
  const cut = document.createElement('canvas');
  cut.width = canvas.width;
  cut.height = end - first;
  cut.getContext('2d')?.drawImage(canvas, 0, -first);
  return [cut, first];
}

export function paintTheme(name: ThemeName, width: number, height: number, scale: number): Layer[] {
  return SPECS[name]().map((spec) => {
    const y = Math.floor(spec.top * height);
    const bottom = spec.bottom === undefined ? height + PAD : Math.ceil(spec.bottom * height);
    const canvas = document.createElement('canvas');
    canvas.width = Math.ceil((width + PAD * 2) * scale);
    canvas.height = Math.ceil((bottom - y) * scale);
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.setTransform(scale, 0, 0, scale, PAD * scale, -y * scale);
      spec.paint(ctx, width, height);
    }
    const [painted, cut] = trim(canvas);
    return { canvas: painted, y: y + cut / scale, drift: spec.drift ?? 0, period: spec.period ?? 1, bob: spec.bob ?? 0 };
  });
}

/**
 * A soft vignette, dimmed a little where the board sits, so the scenery never
 * competes with the tiles. Painted small and stretched: it is all gradient.
 */
export function paintVeil(width: number, height: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 144;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;
  const half = Math.min(0.5, (height * 0.3) / width);
  ctx.fillStyle = linear(ctx, 0, 0, 256, 0, [
    [Math.max(0, 0.5 - half * 1.7), 'rgba(6,26,40,0)'],
    [0.5 - half * 0.6, 'rgba(6,26,40,0.2)'],
    [0.5 + half * 0.6, 'rgba(6,26,40,0.2)'],
    [Math.min(1, 0.5 + half * 1.7), 'rgba(6,26,40,0)'],
  ]);
  ctx.fillRect(0, 0, 256, 144);
  ctx.translate(128, 72);
  ctx.scale(128, 72);
  const corner = ctx.createRadialGradient(0, 0, 0.7, 0, 0, 1.45);
  corner.addColorStop(0, 'rgba(3,14,28,0)');
  corner.addColorStop(1, 'rgba(3,14,28,0.42)');
  ctx.fillStyle = corner;
  ctx.fillRect(-1, -1, 2, 2);
  return canvas;
}

/** The layers and the veil as one picture, at rest. */
export function flatten(layers: readonly Layer[], width: number, height: number, scale: number): Layer {
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil((width + PAD * 2) * scale);
  canvas.height = Math.ceil((height + PAD) * scale);
  const ctx = canvas.getContext('2d');
  if (ctx) {
    for (const layer of layers) ctx.drawImage(layer.canvas, 0, Math.round(layer.y * scale));
    ctx.drawImage(paintVeil(width, height), PAD * scale, 0, width * scale, height * scale);
  }
  return { canvas, y: 0, drift: 0, period: 1, bob: 0 };
}
