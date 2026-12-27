import { GLASS, RANK_STYLES, type GlassId, type RankStyle } from './palette';

/*
 * Sea-glass card tiles, all drawn here: thick polished slabs with the rank upper
 * left and the suit lower right. In high contrast the tiles are flat, and each
 * suit cuts its own shape out of the top right corner, so a flush can be spotted
 * without color.
 */

type Ctx = CanvasRenderingContext2D;

/** Small repeatable noise, so a tile looks hand cut but never flickers. */
function noise(seed: number) {
  let s = (seed * 2654435761) >>> 0 || 1;
  return () => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    return (s >>> 0) / 4294967296;
  };
}

/* The slab, as fractions of the tile size; WALL is the thickness seen along the bottom. */
const EDGE = 0.028;
const BOTTOM = 0.958;
const WALL = 0.068;
const RADIUS = 0.2;

/** The outline of a tile: one rounded slab, each corner a hair different. */
export function tilePath(ctx: Ctx, suit: number, size: number, seed = suit) {
  const rand = noise(seed + 7);
  const r = () => size * (RADIUS + rand() * 0.015);
  ctx.beginPath();
  ctx.roundRect(size * EDGE, size * EDGE, size * (1 - 2 * EDGE), size * (BOTTOM - EDGE), [r(), r(), r(), r()]);
}

/** The top face of the slab, stopping short of the bottom wall. */
function facePath(ctx: Ctx, size: number, inset = 0) {
  const a = size * (EDGE + inset);
  ctx.beginPath();
  ctx.roundRect(a, a, size - 2 * a, size * (BOTTOM - WALL - inset) - a, size * (RADIUS - inset * 0.7));
}

/** High contrast outline: a flat pebble with a suit notch. */
function notchedPath(ctx: Ctx, suit: number, size: number, seed: number) {
  const rand = noise(seed + 7);
  const g = Math.max(1, size * 0.035);
  const x0 = g;
  const y0 = g;
  const x1 = size - g;
  const y1 = size - g;
  const r = () => size * (0.16 + rand() * 0.07);
  const bow = () => size * (rand() * 0.02 - 0.006);
  const tl = r();
  const br = r();
  const bl = r();
  const d = size * 0.22;

  ctx.beginPath();
  ctx.moveTo(x0 + tl, y0);
  if (suit === 0) {
    // Spade: a straight slanted cut.
    ctx.lineTo(x1 - d - size * 0.03, y0);
    ctx.lineTo(x1, y0 + d + size * 0.03);
  } else if (suit === 1) {
    // Heart: a round bite out of the corner.
    ctx.lineTo(x1 - d, y0);
    ctx.bezierCurveTo(x1 - d, y0 + d * 0.62, x1 - d * 0.62, y0 + d, x1, y0 + d);
  } else if (suit === 2) {
    // Diamond: a V nick in the top edge.
    ctx.lineTo(size * 0.63, y0);
    ctx.lineTo(size * 0.735, y0 + size * 0.13);
    ctx.lineTo(size * 0.84, y0);
    ctx.quadraticCurveTo(x1, y0, x1, y0 + size * 0.11);
  } else {
    // Club: a square step.
    ctx.lineTo(x1 - d, y0);
    ctx.lineTo(x1 - d, y0 + d * 0.86);
    ctx.lineTo(x1, y0 + d * 0.86);
  }
  ctx.quadraticCurveTo(x1 + bow(), size * 0.6, x1, y1 - br);
  ctx.quadraticCurveTo(x1, y1, x1 - br, y1);
  ctx.quadraticCurveTo(size * 0.5, y1 + bow(), x0 + bl, y1);
  ctx.quadraticCurveTo(x0, y1, x0, y1 - bl);
  ctx.quadraticCurveTo(x0 - bow(), size * 0.5, x0, y0 + tl);
  ctx.quadraticCurveTo(x0, y0, x0 + tl, y0);
  ctx.closePath();
}

/**
 * Suit glyph in a box of side `s` centered on (x, y). Every piece is filled on
 * its own, so overlapping pieces can never cancel into holes.
 */
export function drawSuit(ctx: Ctx, suit: number, x: number, y: number, s: number) {
  const h = s / 2;
  const disc = (cx: number, cy: number, r: number) => {
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();
  };
  const stem = (top: number) => {
    ctx.beginPath();
    ctx.moveTo(x - h * 0.1, top);
    ctx.lineTo(x + h * 0.1, top);
    ctx.quadraticCurveTo(x + h * 0.14, y + h * 0.75, x + h * 0.46, y + h);
    ctx.lineTo(x - h * 0.46, y + h);
    ctx.quadraticCurveTo(x - h * 0.14, y + h * 0.75, x - h * 0.1, top);
    ctx.closePath();
    ctx.fill();
  };
  if (suit === 0) {
    ctx.beginPath();
    ctx.moveTo(x, y - h);
    ctx.bezierCurveTo(x + h * 0.3, y - h * 0.5, x + h, y - h * 0.2, x + h, y + h * 0.2);
    ctx.bezierCurveTo(x + h, y + h * 0.72, x + h * 0.3, y + h * 0.72, x, y + h * 0.28);
    ctx.bezierCurveTo(x - h * 0.3, y + h * 0.72, x - h, y + h * 0.72, x - h, y + h * 0.2);
    ctx.bezierCurveTo(x - h, y - h * 0.2, x - h * 0.3, y - h * 0.5, x, y - h);
    ctx.fill();
    stem(y + h * 0.1);
  } else if (suit === 1) {
    ctx.beginPath();
    ctx.moveTo(x, y + h * 0.94);
    ctx.bezierCurveTo(x - h * 1.6, y - h * 0.1, x - h * 0.8, y - h * 1.3, x, y - h * 0.42);
    ctx.bezierCurveTo(x + h * 0.8, y - h * 1.3, x + h * 1.6, y - h * 0.1, x, y + h * 0.94);
    ctx.fill();
  } else if (suit === 2) {
    ctx.beginPath();
    ctx.moveTo(x, y - h * 1.04);
    ctx.lineTo(x + h * 0.8, y);
    ctx.lineTo(x, y + h * 1.04);
    ctx.lineTo(x - h * 0.8, y);
    ctx.closePath();
    ctx.fill();
  } else {
    disc(x, y - h * 0.5, h * 0.47);
    disc(x - h * 0.53, y + h * 0.2, h * 0.47);
    disc(x + h * 0.53, y + h * 0.2, h * 0.47);
    disc(x, y + h * 0.05, h * 0.3);
    stem(y);
  }
}

/** Our own stroked rank lettering, the same on every system. */
function drawRank(ctx: Ctx, rank: number, size: number, dy = 0, spread = 0) {
  const top = size * (0.145 + dy);
  const h = size * 0.34;
  const left = size * 0.16;
  const w = size * 0.27;
  const at = (u: number, v: number): [number, number] => [left + u * w, top + v * h];
  const line = (...points: [number, number][]) => {
    ctx.beginPath();
    points.forEach(([u, v], i) => (i ? ctx.lineTo(...at(u, v)) : ctx.moveTo(...at(u, v))));
    ctx.stroke();
  };
  const oval = (u: number, rx: number) => {
    ctx.beginPath();
    ctx.ellipse(...at(u, 0.5), rx * w, h / 2, 0, 0, Math.PI * 2);
    ctx.stroke();
  };
  // The 10 has two figures to fit, so it is drawn a little lighter.
  ctx.lineWidth = size * ((rank === 0 ? 0.092 : 0.108) + spread);
  ctx.lineCap = ctx.lineJoin = 'round';
  if (rank === 0) {
    line([-0.08, 0.17], [0.11, 0], [0.11, 1]);
    oval(0.89, 0.33);
  } else if (rank === 1) {
    line([0.3, 0], [0.95, 0]);
    ctx.beginPath();
    ctx.moveTo(...at(0.8, 0));
    ctx.lineTo(...at(0.8, 0.66));
    ctx.bezierCurveTo(...at(0.8, 1.11), ...at(0.05, 1.11), ...at(0.05, 0.69));
    ctx.stroke();
  } else if (rank === 2) {
    oval(0.52, 0.53);
    line([0.66, 0.66], [1.1, 1.03]);
  } else if (rank === 3) {
    line([0.06, 0], [0.06, 1]);
    line([0.94, 0], [0.09, 0.61]);
    line([0.43, 0.39], [0.98, 1]);
  } else {
    line([0, 1], [0.52, 0], [1.04, 1]);
    line([0.24, 0.68], [0.8, 0.68]);
  }
}

type Point = readonly [number, number];

/** Points along a cubic, for shapes whose width changes as they go. */
function sample(curve: readonly Point[], steps = 24): Point[] {
  const [a, b, c, d] = curve as [Point, Point, Point, Point];
  return Array.from({ length: steps + 1 }, (_, i) => {
    const t = i / steps;
    const u = 1 - t;
    const mix = (k: 0 | 1) => u * u * u * a[k] + 3 * u * u * t * b[k] + 3 * u * t * t * c[k] + t * t * t * d[k];
    return [mix(0), mix(1)];
  });
}

/** A wavy ribbon of kelp along a curve: shadow, glossy body and a wet highlight. */
function ribbon(ctx: Ctx, size: number, curve: readonly Point[], width: number) {
  const spine = sample(curve);
  const side = (sign: number) =>
    spine.map(([x, y], i): Point => {
      const [px, py] = spine[Math.max(0, i - 1)]!;
      const [qx, qy] = spine[Math.min(spine.length - 1, i + 1)]!;
      const length = Math.hypot(qx - px, qy - py) || 1;
      const t = i / (spine.length - 1);
      const half = (width / 2) * (0.3 + 0.7 * Math.sin(Math.PI * t)) * (1 + 0.3 * Math.sin(t * 21 + sign));
      const wave = 0.022 * Math.sin(t * 12);
      const out = half * sign + wave;
      return [(x - ((qy - py) / length) * out) * size, (y + ((qx - px) / length) * out) * size];
    });
  const outline = [...side(1), ...side(-1).reverse()];
  const trace = () => {
    ctx.beginPath();
    for (const [x, y] of outline) ctx.lineTo(x, y);
    ctx.closePath();
  };
  ctx.save();
  ctx.translate(size * 0.012, size * 0.032);
  trace();
  ctx.fillStyle = 'rgba(2,20,12,0.4)';
  ctx.fill();
  ctx.restore();
  const body = ctx.createLinearGradient(0, 0, size, size);
  body.addColorStop(0, '#9fcf45');
  body.addColorStop(0.5, '#5f972a');
  body.addColorStop(1, '#386b1d');
  trace();
  ctx.fillStyle = body;
  ctx.fill();
  ctx.strokeStyle = '#14310d';
  ctx.lineWidth = size * 0.022;
  ctx.lineJoin = 'round';
  ctx.stroke();
  ctx.beginPath();
  const top = side(1);
  const low = side(-1);
  for (let i = 3; i < spine.length - 4; i++) {
    ctx.lineTo((top[i]![0] + low[i]![0]) / 2 - size * 0.008, (top[i]![1] + low[i]![1]) / 2 - size * 0.01);
  }
  ctx.strokeStyle = 'rgba(232,255,160,0.8)';
  ctx.lineWidth = size * 0.022;
  ctx.lineCap = 'round';
  ctx.stroke();
}

/** A round air bladder, as found on bladderwrack. */
function bladder(ctx: Ctx, x: number, y: number, r: number) {
  const fill = ctx.createRadialGradient(x - r * 0.35, y - r * 0.4, 0, x, y, r);
  fill.addColorStop(0, '#f0ffa8');
  fill.addColorStop(0.4, '#8fc03a');
  fill.addColorStop(1, '#3d7020');
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.strokeStyle = '#14310d';
  ctx.lineWidth = r * 0.3;
  ctx.stroke();
}

/** Kelp wrapped round two edges; rank and suit stay clear. */
export function drawKelpCoat(ctx: Ctx, size: number) {
  const p = (v: number) => v * size;
  ribbon(ctx, size, [[0.04, 0.4], [0.24, 0.62], [-0.06, 0.82], [0.2, 0.9]], 0.13);
  ribbon(ctx, size, [[0.07, 0.72], [0.18, 0.99], [0.36, 0.76], [0.62, 0.93]], 0.14);
  ribbon(ctx, size, [[0.53, 0.05], [0.68, 0.2], [0.78, -0.02], [0.91, 0.16]], 0.12);
  ribbon(ctx, size, [[0.83, 0.06], [1.04, 0.24], [0.8, 0.36], [0.93, 0.56]], 0.13);
  bladder(ctx, p(0.12), p(0.82), p(0.052));
  bladder(ctx, p(0.88), p(0.16), p(0.052));
}

/** A thick clear shell of ice: frosted rim, bevel, cracks and glints. */
export function drawIceCoat(ctx: Ctx, size: number) {
  const p = (v: number) => v * size;
  const shell = () => {
    ctx.beginPath();
    ctx.roundRect(p(0.012), p(0.012), p(0.976), p(0.976), p(0.2));
  };
  ctx.save();
  shell();
  ctx.clip();
  const veil = ctx.createLinearGradient(0, 0, size, size);
  veil.addColorStop(0, 'rgba(225,245,255,0.16)');
  veil.addColorStop(0.5, 'rgba(180,225,255,0.06)');
  veil.addColorStop(1, 'rgba(150,205,250,0.28)');
  ctx.fillStyle = veil;
  ctx.fillRect(0, 0, size, size);
  // Frost: two soft strokes at the rim, then the bevel.
  for (const [width, color] of [
    [0.18, 'rgba(215,240,255,0.28)'],
    [0.11, 'rgba(228,246,255,0.5)'],
  ] as const) {
    shell();
    ctx.strokeStyle = color;
    ctx.lineWidth = p(width);
    ctx.stroke();
  }
  const bevel = ctx.createLinearGradient(0, 0, size, size);
  bevel.addColorStop(0, '#ffffff');
  bevel.addColorStop(0.5, '#cdeeff');
  bevel.addColorStop(1, '#5e9fd0');
  shell();
  ctx.strokeStyle = bevel;
  ctx.lineWidth = p(0.085);
  ctx.stroke();
  const rand = noise(5);
  ctx.fillStyle = 'rgba(255,255,255,0.75)';
  for (let i = 0; i < 40; i++) {
    const along = p(0.08 + rand() * 0.84);
    const depth = p(0.06 + rand() * rand() * 0.09);
    const side = i % 4;
    ctx.beginPath();
    ctx.arc(
      side < 2 ? along : side === 2 ? depth : size - depth,
      side >= 2 ? along : side === 0 ? depth : size - depth,
      p(0.006 + rand() * 0.009),
      0,
      Math.PI * 2,
    );
    ctx.fill();
  }
  // Cracks run in from the rim and stop short of the glyphs.
  ctx.lineCap = ctx.lineJoin = 'round';
  for (const points of [
    [0.02, 0.6, 0.17, 0.66, 0.2, 0.76, 0.34, 0.81, 0.39, 0.92],
    [0.17, 0.66, 0.29, 0.61],
    [0.98, 0.27, 0.84, 0.29, 0.78, 0.21, 0.66, 0.16],
  ]) {
    for (const [offset, color, width] of [
      [0.016, 'rgba(20,70,120,0.55)', 0.02],
      [0, '#ffffff', 0.022],
    ] as const) {
      ctx.beginPath();
      for (let i = 0; i < points.length; i += 2) ctx.lineTo(p(points[i]! + offset), p(points[i + 1]! + offset));
      ctx.strokeStyle = color;
      ctx.lineWidth = p(width);
      ctx.stroke();
    }
  }
  ctx.restore();
  shell();
  ctx.strokeStyle = 'rgba(238,250,255,0.95)';
  ctx.lineWidth = p(0.018);
  ctx.stroke();
  // Four-pointed glints.
  ctx.fillStyle = '#ffffff';
  for (const [x, y, r] of [
    [0.83, 0.15, 0.13],
    [0.14, 0.84, 0.09],
  ] as const) {
    ctx.beginPath();
    ctx.moveTo(p(x), p(y - r));
    for (const [dx, dy] of [
      [r, 0],
      [0, r],
      [-r, 0],
      [0, -r],
    ] as const) {
      ctx.quadraticCurveTo(p(x), p(y), p(x + dx), p(y + dy));
    }
    ctx.fill();
  }
}

/** Texture hook: a coat drawing per value of `tile.coat`. */
export const COATS: Readonly<Record<string, (ctx: Ctx, size: number) => void>> = {
  kelp: drawKelpCoat,
  ice: drawIceCoat,
};

/** High contrast: a flat tile, a hard rim and plain glyphs. */
function drawPlainTile(ctx: Ctx, rank: number, suit: number, size: number) {
  const style = RANK_STYLES[rank]!;
  notchedPath(ctx, suit, size, rank * 4 + suit);
  ctx.fillStyle = style.flat;
  ctx.fill();
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = size * 0.035;
  ctx.stroke();
  ctx.strokeStyle = ctx.fillStyle = style.ink;
  drawRank(ctx, rank, size, 0, 0.008);
  drawSuit(ctx, suit, size * 0.67, size * 0.68, size * 0.5);
}

/** The body of the slab: contact shadow, side wall and a lit face. */
function drawSlab(ctx: Ctx, style: RankStyle, rank: number, suit: number, size: number) {
  const seed = rank * 4 + suit;
  const p = (v: number) => v * size;
  const gradient = (x0: number, y0: number, x1: number, y1: number, stops: [number, string][]) => {
    const fill = ctx.createLinearGradient(p(x0), p(y0), p(x1), p(y1));
    for (const [at, color] of stops) fill.addColorStop(at, color);
    return fill;
  };

  // Two faint offsets make a soft shadow without a blur filter.
  ctx.fillStyle = 'rgba(0,8,18,0.28)';
  for (const offset of [0.022, 0.04]) {
    ctx.save();
    ctx.translate(0, p(offset));
    tilePath(ctx, suit, size, seed);
    ctx.fill();
    ctx.restore();
  }
  tilePath(ctx, suit, size, seed);
  ctx.fillStyle = style.deep;
  ctx.fill();

  ctx.save();
  facePath(ctx, size);
  ctx.fillStyle = gradient(0, EDGE, 0, BOTTOM - WALL, [
    [0, style.light],
    [0.5, style.fill],
    [1, style.shade],
  ]);
  ctx.fill();
  ctx.clip();
  // Light passes through the glass and pools opposite its source.
  ctx.save();
  ctx.translate(p(0.5), p(0.9));
  ctx.scale(1, 0.6);
  const glow = ctx.createRadialGradient(0, 0, 0, 0, 0, p(0.5));
  glow.addColorStop(0, style.glow);
  glow.addColorStop(1, `${style.glow.slice(0, 7)}00`);
  ctx.fillStyle = glow;
  ctx.fillRect(p(-0.5), p(-0.6), size, p(0.9));
  ctx.restore();
  // Bevel: bright along the top and left, dark along the bottom and right.
  facePath(ctx, size);
  ctx.strokeStyle = gradient(0.1, 0, 0.9, 1, [
    [0, 'rgba(255,255,255,0.9)'],
    [0.42, 'rgba(255,255,255,0.3)'],
    [0.62, 'rgba(0,10,30,0.08)'],
    [1, 'rgba(0,10,30,0.34)'],
  ]);
  ctx.lineWidth = p(0.085);
  ctx.stroke();
  // The lip where face meets wall catches a thin line of light.
  facePath(ctx, size);
  ctx.strokeStyle = gradient(0, 0.66, 0, BOTTOM - WALL, [
    [0, 'rgba(255,255,255,0)'],
    [1, 'rgba(255,255,255,0.6)'],
  ]);
  ctx.lineWidth = p(0.034);
  ctx.stroke();

  // Polish: a glossy band with a curved lower edge.
  facePath(ctx, size, 0.055);
  ctx.clip();
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(size, 0);
  ctx.lineTo(size, p(0.27));
  ctx.bezierCurveTo(p(0.66), p(0.33), p(0.34), p(0.45), 0, p(0.48));
  ctx.closePath();
  ctx.fillStyle = gradient(0, 0.08, 0, 0.46, [
    [0, 'rgba(255,255,255,0.46)'],
    [1, 'rgba(255,255,255,0.08)'],
  ]);
  ctx.fill();
  ctx.restore();

  // Tiny bubbles caught in the glass, away from the glyphs.
  const rand = noise(seed + 101);
  ctx.lineWidth = Math.max(0.7, p(0.012));
  ctx.strokeStyle = 'rgba(255,255,255,0.36)';
  for (const [x, y, r] of [
    [0.19, 0.64, 0.027],
    [0.27, 0.76, 0.017],
    [0.76, 0.24, 0.02],
  ] as const) {
    ctx.beginPath();
    ctx.arc(p(x + rand() * 0.06 - 0.03), p(y + rand() * 0.06 - 0.03), p(r), 0, Math.PI * 2);
    ctx.stroke();
  }
  // Specular streak and dot, top left.
  ctx.strokeStyle = 'rgba(255,255,255,0.95)';
  ctx.lineCap = 'round';
  ctx.lineWidth = p(0.03);
  ctx.beginPath();
  ctx.arc(p(0.19), p(0.19), p(0.122), Math.PI * 1.08, Math.PI * 1.42);
  ctx.stroke();
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(p(0.245), p(0.066), p(0.017), 0, Math.PI * 2);
  ctx.fill();
}

/* The suit's own color on the pearl, so a flush stands out across any ranks. */
const PEARL_INKS = ['#14275a', '#c3142e', '#c25a00', '#0a6b34'];

/** A pale round inlay, lower right, carrying the suit. */
function drawPearl(ctx: Ctx, suit: number, size: number) {
  const x = size * 0.665;
  const y = size * 0.64;
  const r = size * 0.245;
  const disc = (cy: number, fill: string | CanvasGradient) => {
    ctx.beginPath();
    ctx.arc(x, cy, r, 0, Math.PI * 2);
    ctx.fillStyle = fill;
    ctx.fill();
  };
  disc(y + size * 0.022, 'rgba(0,8,30,0.4)');
  const shine = ctx.createRadialGradient(x - r * 0.4, y - r * 0.45, 0, x, y, r);
  shine.addColorStop(0, '#ffffff');
  shine.addColorStop(0.75, '#f6f1e6');
  shine.addColorStop(1, '#d3cabb');
  disc(y, shine);
  ctx.fillStyle = PEARL_INKS[suit]!;
  drawSuit(ctx, suit, x, y, size * 0.365);
}

/** Paints a whole sea-glass tile into a square canvas of side `size` pixels. */
export function drawTile(
  canvas: HTMLCanvasElement,
  rank: number,
  suit: number,
  size: number,
  coat?: string | null,
  plain = false,
  glass: GlassId = 'shore',
): void {
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');
  const style = GLASS[glass][rank];
  if (!ctx || !style) return;
  if (plain) {
    drawPlainTile(ctx, rank, suit, size);
    if (coat) COATS[coat]?.(ctx, size);
    return;
  }
  drawSlab(ctx, style, rank, suit, size);
  // Glyphs are inlaid: an offset edge below them, dark under light ink and the reverse.
  const edge = style.ink === '#ffffff' ? 'rgba(0,6,34,0.5)' : 'rgba(255,255,255,0.62)';
  ctx.strokeStyle = edge;
  drawRank(ctx, rank, size, 0.026, 0.008);
  ctx.strokeStyle = style.ink;
  drawRank(ctx, rank, size);
  drawPearl(ctx, suit, size);
  if (coat) COATS[coat]?.(ctx, size);
}
