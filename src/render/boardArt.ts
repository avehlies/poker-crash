/*
 * Board textures, all drawn here and baked once per layout: the glass frame and
 * its deep water, the tide at the bottom, the cursor and the glows.
 */
import { Texture } from 'pixi.js';

type Ctx = CanvasRenderingContext2D;

/** Gap between the cells and the inside of the frame, in CSS pixels. */
export const INSET = 2;
/** Width of the glass frame round the inside. */
const RIM = 4;

/** Corner radius of the board interior, to sit round a corner tile. */
export const boardRadius = (cell: number) => Math.round(cell * 0.2) + INSET + 1;

/** A texture of `width` x `height` CSS pixels, drawn at `scale`. */
function bake(width: number, height: number, scale: number, draw: (ctx: Ctx) => void): Texture {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.ceil(width * scale));
  canvas.height = Math.max(1, Math.ceil(height * scale));
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.scale(scale, scale);
    draw(ctx);
  }
  return Texture.from(canvas);
}

function vertical(ctx: Ctx, from: number, to: number, ...stops: [number, string][]): CanvasGradient {
  const gradient = ctx.createLinearGradient(0, from, 0, to);
  for (const [at, color] of stops) gradient.addColorStop(at, color);
  return gradient;
}

function box(ctx: Ctx, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, Math.max(0, r));
}

/** The framed board. `margin` is how far the texture reaches past the cells, for the drop shadow. */
export function boardTexture(cell: number, columns: number, rows: number, scale: number) {
  const width = cell * columns;
  const height = cell * rows;
  const margin = Math.max(20, Math.round(cell * 0.6));
  const radius = boardRadius(cell);
  const outer = INSET + RIM;
  const texture = bake(width + margin * 2, height + margin * 2, scale, (ctx) => {
    ctx.translate(margin, margin);
    const rim = () => box(ctx, -outer, -outer, width + outer * 2, height + outer * 2, radius + RIM);
    const inside = () => box(ctx, -INSET, -INSET, width + INSET * 2, height + INSET * 2, radius);

    // The board floats above the scenery. Shadow blur is in canvas pixels.
    ctx.save();
    ctx.shadowColor = 'rgba(0,14,24,0.6)';
    ctx.shadowBlur = margin * 0.7 * scale;
    ctx.shadowOffsetY = margin * 0.22 * scale;
    rim();
    ctx.fillStyle = '#03131d';
    ctx.fill();
    ctx.restore();

    // Frame: sea glass lit from above.
    rim();
    ctx.fillStyle = vertical(ctx, -outer, height + outer, [0, '#c4f4ee'], [0.08, '#5aa9b4'], [0.55, '#2c6c80'], [1, '#4f9aa8']);
    ctx.fill();
    rim();
    ctx.strokeStyle = '#041a26';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    box(ctx, -outer + 1.5, -outer + 1.5, width + outer * 2 - 3, height + outer * 2 - 3, radius + RIM - 1.5);
    ctx.strokeStyle = vertical(ctx, -outer, height, [0, 'rgba(255,255,255,0.95)'], [0.12, 'rgba(255,255,255,0.3)'], [1, 'rgba(255,255,255,0.12)']);
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.save();
    inside();
    ctx.clip();
    ctx.fillStyle = vertical(ctx, 0, height, [0, '#175670'], [0.45, '#0f3f58'], [1, '#07263a']);
    ctx.fillRect(-INSET, -INSET, width + INSET * 2, height + INSET * 2);

    // Columns: every other one a touch lighter, with a hairline between.
    for (let col = 0; col < columns; col++) {
      if (col % 2 === 0) {
        ctx.fillStyle = 'rgba(160,225,235,0.035)';
        ctx.fillRect(col * cell, -INSET, cell, height + INSET * 2);
      }
      if (col > 0) {
        ctx.fillStyle = 'rgba(2,16,28,0.34)';
        ctx.fillRect(col * cell - 0.5, 0, 1, height);
        ctx.fillStyle = 'rgba(190,240,245,0.07)';
        ctx.fillRect(col * cell + 0.5, 0, 1, height);
      }
    }
    // A pin of light where rows meet the column lines, enough to count by.
    ctx.fillStyle = 'rgba(190,240,245,0.16)';
    for (let col = 1; col < columns; col++) {
      for (let row = 1; row < rows; row++) {
        ctx.beginPath();
        ctx.arc(col * cell, row * cell, 1, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Slanted light shafts; stacked widths give soft edges without filters.
    const shaft = vertical(ctx, 0, height * 0.8, [0, 'rgba(190,245,240,0.028)'], [1, 'rgba(190,245,240,0)']);
    ctx.fillStyle = shaft;
    for (const [at, wide] of [
      [0.12, 0.2],
      [0.5, 0.1],
      [0.76, 0.26],
    ] as const) {
      for (let k = 1; k <= 3; k++) {
        const half = (width * wide * k) / 6;
        const top = width * at + width * 0.2;
        ctx.beginPath();
        ctx.moveTo(top - half, -INSET);
        ctx.lineTo(top + half, -INSET);
        ctx.lineTo(top + half * 1.8 - width * 0.45, height * 0.8);
        ctx.lineTo(top - half * 1.8 - width * 0.45, height * 0.8);
        ctx.fill();
      }
    }

    // Inner shadow: cast inward by everything outside the interior.
    ctx.shadowColor = 'rgba(0,10,20,0.75)';
    ctx.shadowBlur = cell * 0.35 * scale;
    ctx.shadowOffsetY = 3 * scale;
    ctx.beginPath();
    ctx.rect(-margin, -margin, width + margin * 2, height + margin * 2);
    ctx.roundRect(-INSET, -INSET, width + INSET * 2, height + INSET * 2, radius);
    ctx.fillStyle = '#000000';
    ctx.fill('evenodd');
    ctx.restore();

    inside();
    ctx.strokeStyle = 'rgba(2,18,28,0.9)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
  });
  return { texture, margin };
}

/** The sea over the preview row, white so it can be tinted: clear at the foam line, deeper below. */
export function waterTexture(height: number, scale: number): Texture {
  return bake(8, height, scale, (ctx) => {
    ctx.fillStyle = vertical(
      ctx,
      0,
      height,
      [0, 'rgba(255,255,255,0.14)'],
      [0.35, 'rgba(255,255,255,0.3)'],
      [1, 'rgba(255,255,255,0.72)'],
    );
    ctx.fillRect(0, 0, 8, height);
  });
}

/** Rolling crests that lean one way. */
const crestY = (x: number, period: number, crest: number, top: number) => {
  const a = (x / period) * Math.PI * 2;
  return top + (crest / 2) * (1 - Math.sin(a - 0.7 * Math.cos(a)));
};

function crestPath(ctx: Ctx, width: number, period: number, crest: number, top: number) {
  ctx.beginPath();
  for (let x = 0; x <= width + 2; x += 2) ctx.lineTo(x, crestY(x, period, crest, top));
}

/** A thin strip of foam: a bright smooth line, a glow hanging under it and a few small bubbles. */
export function foamTexture(width: number, height: number, crest: number, period: number, strength: number, scale: number) {
  return bake(width, height, scale, (ctx) => {
    ctx.lineJoin = ctx.lineCap = 'round';
    // The glow follows the crest, fading downward.
    for (let i = 5; i >= 1; i--) {
      crestPath(ctx, width, period, crest, 2 + i * 1.5);
      ctx.strokeStyle = `rgba(150,230,232,${0.085 * strength})`;
      ctx.lineWidth = i * 1.6;
      ctx.stroke();
    }
    crestPath(ctx, width, period, crest, 2);
    ctx.strokeStyle = `rgba(235,255,252,${strength})`;
    ctx.lineWidth = 1 + strength;
    ctx.stroke();
    for (let x = period * 0.3; x < width; x += period * 0.61) {
      ctx.beginPath();
      ctx.arc(x, crestY(x, period, crest, 2) + 4 + ((x * 7) % 5), 0.8 + ((x * 3) % 1.2), 0, Math.PI * 2);
      ctx.fillStyle = `rgba(235,255,252,${0.7 * strength})`;
      ctx.fill();
    }
  });
}

/** The crash wave: a shaded body under a thick foam crest, thinning out at the bottom. */
export function surfTexture(width: number, height: number, crest: number, period: number, solid: number, scale: number) {
  return bake(width, height, scale, (ctx) => {
    const top = crest * 0.5;
    crestPath(ctx, width, period, crest, top);
    ctx.lineTo(width, height);
    ctx.lineTo(0, height);
    ctx.fillStyle = vertical(
      ctx,
      top,
      height,
      [0, `rgba(196,244,236,${0.95 * solid})`],
      [0.18, `rgba(84,184,192,${0.85 * solid})`],
      [0.6, `rgba(30,122,150,${0.6 * solid})`],
      [1, 'rgba(12,80,110,0)'],
    );
    ctx.fill();
    // Streaks of foam dragged down the face.
    ctx.lineCap = 'round';
    for (let x = period * 0.2, i = 0; x < width; x += period * 0.29, i++) {
      const y = crestY(x, period, crest, top) + 8;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.quadraticCurveTo(x - 8, y + height * 0.12, x - 4 - (i % 3) * 6, y + height * (0.18 + (i % 4) * 0.05));
      ctx.strokeStyle = `rgba(235,255,252,${0.22 * solid})`;
      ctx.lineWidth = 2 + (i % 3);
      ctx.stroke();
    }
    for (const [offset, wide, alpha] of [
      [6, 14, 0.25],
      [2, 8, 0.6],
      [0, 3.5, 1],
    ] as const) {
      crestPath(ctx, width, period, crest, top + offset);
      ctx.strokeStyle = `rgba(255,255,255,${alpha})`;
      ctx.lineWidth = wide;
      ctx.stroke();
    }
    ctx.fillStyle = '#ffffff';
    for (let x = 3, i = 0; x < width; x += 11, i++) {
      ctx.beginPath();
      ctx.arc(x, crestY(x, period, crest, top) + ((i * 13) % 19) - 6, 1 + ((i * 7) % 5) * 0.6, 0, Math.PI * 2);
      ctx.fill();
    }
  });
}

/** The cursor: a rounded frame with heavy corners, gold-white on a dark edge. Twice the cell wide. */
export function cursorTexture(cell: number, scale: number): Texture {
  return bake(cell * 2, cell * 2, scale, (ctx) => {
    ctx.translate(cell, cell);
    const half = cell * 0.52;
    const r = cell * 0.24;
    const arm = cell * 0.17;
    const frame = () => box(ctx, -half, -half, half * 2, half * 2, r);
    const corners = () => {
      ctx.beginPath();
      for (const sx of [-1, 1]) {
        for (const sy of [-1, 1]) {
          ctx.moveTo(sx * half, sy * (half - r - arm));
          ctx.lineTo(sx * half, sy * (half - r));
          ctx.quadraticCurveTo(sx * half, sy * half, sx * (half - r), sy * half);
          ctx.lineTo(sx * (half - r - arm), sy * half);
        }
      }
    };
    const unit = Math.max(1, cell / 48);
    ctx.lineJoin = ctx.lineCap = 'round';
    ctx.strokeStyle = 'rgba(3,16,26,0.85)';
    ctx.lineWidth = 6 * unit;
    frame();
    ctx.stroke();
    ctx.lineWidth = 8 * unit;
    corners();
    ctx.stroke();
    ctx.shadowColor = 'rgba(255,210,100,0.95)';
    ctx.shadowBlur = 9 * unit * scale;
    ctx.strokeStyle = '#ffd766';
    ctx.lineWidth = 3 * unit;
    frame();
    ctx.stroke();
    ctx.lineWidth = 5 * unit;
    corners();
    ctx.stroke();
    // A white core, so it also stands out on the sand and coral glass.
    ctx.shadowBlur = 0;
    ctx.strokeStyle = '#fffdf2';
    ctx.lineWidth = 1.6 * unit;
    frame();
    ctx.stroke();
    corners();
    ctx.stroke();
  });
}

/** Share of the glow textures taken by the tile they surround. */
export const SLAB = 0.62;

function slabTexture(draw: (ctx: Ctx, at: number, side: number) => void): Texture {
  return bake(128, 128, 1, (ctx) => draw(ctx, (128 * (1 - SLAB)) / 2, 128 * SLAB));
}

/** A bright rim with a halo, round a tile about to go off. */
export function rimTexture(): Texture {
  return slabTexture((ctx, at, side) => {
    ctx.strokeStyle = '#ffffff';
    ctx.shadowColor = '#ffffff';
    for (const [blur, width] of [
      [22, 7],
      [10, 5],
    ] as const) {
      ctx.shadowBlur = blur;
      ctx.lineWidth = width;
      box(ctx, at + 2, at + 2, side - 4, side - 4, side * 0.2);
      ctx.stroke();
    }
    // Keep the halo outside the glass, so the rank and suit stay readable.
    ctx.shadowBlur = 0;
    ctx.globalCompositeOperation = 'destination-out';
    box(ctx, at + 2, at + 2, side - 4, side - 4, side * 0.2);
    ctx.fill();
    ctx.globalCompositeOperation = 'source-over';
    ctx.lineWidth = 3.5;
    ctx.stroke();
  });
}

/** Light filling a tile from the middle. */
export function chargeTexture(): Texture {
  return slabTexture((ctx, at, side) => {
    const gradient = ctx.createRadialGradient(64, 64, 0, 64, 64, side * 0.7);
    gradient.addColorStop(0, 'rgba(255,255,255,1)');
    gradient.addColorStop(1, 'rgba(255,255,255,0.3)');
    ctx.fillStyle = gradient;
    box(ctx, at + 2, at + 2, side - 4, side - 4, side * 0.2);
    ctx.fill();
  });
}

/** A diagonal glint across one tile. */
export function glintTexture(): Texture {
  return slabTexture((ctx, at, side) => {
    box(ctx, at + 3, at + 3, side - 6, side - 6, side * 0.2);
    ctx.clip();
    const gradient = ctx.createLinearGradient(at, at, at + side, at + side);
    for (const [stop, alpha] of [
      [0.2, 0],
      [0.42, 0.75],
      [0.5, 0.2],
      [0.56, 0.5],
      [0.7, 0],
    ] as const) {
      gradient.addColorStop(stop, `rgba(255,255,255,${alpha})`);
    }
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, 128, 128);
  });
}

/** Red light falling from the top edge; white, to be tinted. */
export function dangerTexture(): Texture {
  return bake(8, 128, 1, (ctx) => {
    ctx.fillStyle = vertical(
      ctx,
      0,
      128,
      [0, 'rgba(255,255,255,0.95)'],
      [0.3, 'rgba(255,255,255,0.5)'],
      [0.65, 'rgba(255,255,255,0.16)'],
      [1, 'rgba(255,255,255,0)'],
    );
    ctx.fillRect(0, 0, 8, 128);
  });
}

/** Capsule for the countdown meter, stretched as a nine-slice with `PILL_END` ends. */
export const PILL_END = 16;
export function pillTexture(soft: boolean): Texture {
  return bake(48, 32, 1, (ctx) => {
    ctx.fillStyle = '#ffffff';
    if (soft) {
      ctx.shadowColor = '#ffffff';
      ctx.shadowBlur = 10;
      box(ctx, 10, 10, 28, 12, 6);
    } else {
      box(ctx, 0, 0, 48, 32, PILL_END);
    }
    ctx.fill();
  });
}

/** Soft dark water behind a hand label, so the words read over any tile. */
export function shadeTexture(): Texture {
  return bake(128, 128, 1, (ctx) => {
    const gradient = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
    gradient.addColorStop(0, 'rgba(255,255,255,1)');
    gradient.addColorStop(0.55, 'rgba(255,255,255,0.75)');
    gradient.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, 128, 128);
  });
}
