import { RANK_STYLES } from './palette';

/*
 * Sea-glass card tiles, all drawn here. The rank sits upper left and the suit
 * lower right in boxes that never overlap. Each suit also cuts its own shape out
 * of the top right corner, so a flush can be spotted without reading glyphs.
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

/** The outline of a tile: a slightly irregular pebble with a suit notch. */
export function tilePath(ctx: Ctx, suit: number, size: number, seed = suit) {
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
 * Suit glyph in a box of side `s` centred on (x, y). Every piece is filled on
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
function drawRank(ctx: Ctx, rank: number, size: number, large = false) {
  const top = size * (large ? 0.12 : 0.165);
  const h = size * (large ? 0.39 : 0.31);
  const left = size * 0.155;
  const w = size * (large ? 0.3 : 0.25);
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
  ctx.lineWidth = size * (large ? 0.115 : 0.09);
  ctx.lineCap = ctx.lineJoin = 'round';
  if (rank === 0) {
    line([-0.1, 0.2], [0.18, 0], [0.18, 1]);
    oval(1.04, 0.41);
  } else if (rank === 1) {
    line([0.25, 0], [1, 0]);
    ctx.beginPath();
    ctx.moveTo(...at(0.82, 0));
    ctx.lineTo(...at(0.82, 0.68));
    ctx.bezierCurveTo(...at(0.82, 1.1), ...at(0.05, 1.1), ...at(0.05, 0.7));
    ctx.stroke();
  } else if (rank === 2) {
    oval(0.55, 0.55);
    line([0.68, 0.66], [1.18, 1.04]);
  } else if (rank === 3) {
    line([0.05, 0], [0.05, 1]);
    line([0.95, 0], [0.08, 0.6]);
    line([0.42, 0.4], [1, 1]);
  } else {
    line([0, 1], [0.52, 0], [1.04, 1]);
    line([0.22, 0.66], [0.82, 0.66]);
  }
}

/** Kelp strands wrapped round the edges; rank and suit stay clear. */
export function drawKelpCoat(ctx: Ctx, size: number) {
  const p = (v: number) => v * size;
  const strand = (c: number[], leaves: number[][]) => {
    for (const [color, width] of [
      ['#16300f', 0.11],
      ['#5d8a2c', 0.07],
      ['#b4d25f', 0.018],
    ] as const) {
      ctx.strokeStyle = color;
      ctx.lineWidth = p(width);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(p(c[0]!), p(c[1]!));
      for (let i = 2; i + 5 < c.length; i += 6) {
        ctx.bezierCurveTo(p(c[i]!), p(c[i + 1]!), p(c[i + 2]!), p(c[i + 3]!), p(c[i + 4]!), p(c[i + 5]!));
      }
      ctx.stroke();
    }
    for (const [x, y, angle] of leaves) {
      ctx.beginPath();
      ctx.ellipse(p(x!), p(y!), p(0.1), p(0.045), angle!, 0, Math.PI * 2);
      ctx.fillStyle = '#6f9d33';
      ctx.fill();
      ctx.strokeStyle = '#16300f';
      ctx.lineWidth = p(0.022);
      ctx.stroke();
    }
  };
  strand(
    [0.06, 0.42, 0.17, 0.6, 0.0, 0.75, 0.12, 0.88, 0.22, 0.98, 0.38, 0.86, 0.56, 0.93],
    [
      [0.17, 0.62, -1.0],
      [0.34, 0.86, -0.5],
    ],
  );
  strand(
    [0.48, 0.05, 0.62, 0.13, 0.75, 0.0, 0.86, 0.14, 0.99, 0.3, 0.86, 0.38, 0.94, 0.55],
    [
      [0.69, 0.13, 0.5],
      [0.86, 0.34, 2.2],
    ],
  );
}

/** A frosting of ice round the rim, with a few icicles and glints. */
export function drawIceCoat(ctx: Ctx, size: number) {
  const p = (v: number) => v * size;
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(p(0.035), p(0.035), p(0.93), p(0.93), p(0.18));
  ctx.fillStyle = 'rgba(190,232,255,0.16)';
  ctx.fill();
  ctx.clip();
  ctx.strokeStyle = 'rgba(232,248,255,0.92)';
  ctx.lineWidth = p(0.105);
  ctx.stroke();
  // Jagged crystals creeping in from two corners.
  ctx.fillStyle = 'rgba(240,251,255,0.92)';
  for (const points of [
    [0, 0.6, 0.15, 0.7, 0.09, 0.74, 0.24, 0.86, 0.3, 0.83, 0.36, 1, 0, 1],
    [0.5, 0, 0.6, 0.11, 0.66, 0.08, 0.78, 0.2, 0.9, 0.17, 0.86, 0.3, 1, 0.42, 1, 0],
  ]) {
    ctx.beginPath();
    for (let i = 0; i < points.length; i += 2) ctx.lineTo(p(points[i]!), p(points[i + 1]!));
    ctx.fill();
  }
  ctx.restore();
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = p(0.025);
  ctx.lineCap = 'round';
  for (const [x, y, r] of [
    [0.82, 0.14, 0.07],
    [0.13, 0.86, 0.055],
  ]) {
    ctx.beginPath();
    for (let a = 0; a < 3; a++) {
      const dx = Math.cos((a * Math.PI) / 3) * r!;
      const dy = Math.sin((a * Math.PI) / 3) * r!;
      ctx.moveTo(p(x! - dx), p(y! - dy));
      ctx.lineTo(p(x! + dx), p(y! + dy));
    }
    ctx.strokeStyle = '#6aa9cf';
    ctx.stroke();
  }
}

/** Texture hook: a coat drawing per value of `tile.coat`. */
export const COATS: Readonly<Record<string, (ctx: Ctx, size: number) => void>> = {
  kelp: drawKelpCoat,
  ice: drawIceCoat,
};

/** High contrast: a flat tile, a hard rim and larger glyphs. */
function drawPlainTile(ctx: Ctx, rank: number, suit: number, size: number) {
  const style = RANK_STYLES[rank]!;
  tilePath(ctx, suit, size, rank * 4 + suit);
  ctx.fillStyle = style.fill;
  ctx.fill();
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = size * 0.035;
  ctx.stroke();
  ctx.strokeStyle = ctx.fillStyle = style.ink;
  drawRank(ctx, rank, size, true);
  drawSuit(ctx, suit, size * 0.67, size * 0.69, size * 0.52);
}

/** Paints a whole sea-glass tile into a square canvas of side `size` pixels. */
export function drawTile(
  canvas: HTMLCanvasElement,
  rank: number,
  suit: number,
  size: number,
  coat?: string | null,
  plain = false,
): void {
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');
  const style = RANK_STYLES[rank];
  if (!ctx || !style) return;
  if (plain) {
    drawPlainTile(ctx, rank, suit, size);
    if (coat) COATS[coat]?.(ctx, size);
    return;
  }
  const seed = rank * 4 + suit;
  const rand = noise(seed + 101);

  // A shadow edge gives the glass some thickness.
  ctx.save();
  ctx.translate(0, size * 0.025);
  tilePath(ctx, suit, size, seed);
  ctx.fillStyle = style.deep;
  ctx.fill();
  ctx.restore();

  ctx.save();
  tilePath(ctx, suit, size, seed);
  ctx.fillStyle = style.fill;
  ctx.fill();
  ctx.clip();
  // Light gathering inside the glass.
  const glow = ctx.createRadialGradient(size * 0.4, size * 0.3, 0, size * 0.45, size * 0.4, size * 0.75);
  glow.addColorStop(0, 'rgba(255,255,255,0.20)');
  glow.addColorStop(0.55, 'rgba(255,255,255,0.03)');
  glow.addColorStop(1, 'rgba(0,16,30,0.16)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, size, size);
  // Frosted edge: a soft pale rim and a little grain.
  tilePath(ctx, suit, size, seed);
  ctx.strokeStyle = 'rgba(255,255,255,0.20)';
  ctx.lineWidth = size * 0.13;
  ctx.stroke();
  ctx.strokeStyle = 'rgba(255,255,255,0.55)';
  ctx.lineWidth = size * 0.045;
  ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,0.28)';
  for (let i = 0; i < 26; i++) {
    const along = rand() * size;
    const depth = size * (0.04 + rand() * 0.06);
    const side = i % 4;
    const x = side < 2 ? along : side === 2 ? depth : size - depth;
    const y = side >= 2 ? along : side === 0 ? depth : size - depth;
    ctx.fillRect(x, y, Math.max(1, size * 0.016), Math.max(1, size * 0.016));
  }
  // A short glint along the lower edge.
  ctx.strokeStyle = 'rgba(255,255,255,0.5)';
  ctx.lineWidth = size * 0.03;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(size * 0.16, size * 0.8);
  ctx.quadraticCurveTo(size * 0.2, size * 0.88, size * 0.32, size * 0.89);
  ctx.stroke();
  ctx.restore();

  ctx.strokeStyle = ctx.fillStyle = style.ink;
  drawRank(ctx, rank, size);
  drawSuit(ctx, suit, size * 0.675, size * 0.69, size * 0.45);
  if (coat) COATS[coat]?.(ctx, size);
}
