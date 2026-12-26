/*
 * Four cut-paper seascapes. Each is a few flat layers painted once into
 * canvases; the scene only slides them about.
 */

export const THEMES = ['low-tide', 'kelp-market', 'storm-drain', 'ice-shelf'] as const;
export type ThemeName = (typeof THEMES)[number];

export interface Layer {
  canvas: HTMLCanvasElement;
  /** Where the layer's top sits on screen, in CSS pixels. */
  y: number;
  /** Parallax: how far it drifts left and right, in CSS pixels. */
  drift: number;
  /** Seconds for one drift there and back. */
  period: number;
}

/** Spare width on each side, so drifting never shows an edge. */
export const PAD = 24;

type Ctx = CanvasRenderingContext2D;
type Paint = (ctx: Ctx, w: number, h: number) => void;
interface LayerSpec {
  /** Top of the band the layer covers, as a share of the height. */
  top: number;
  drift: number;
  period: number;
  paint: Paint;
}

function rng(seed: number) {
  let s = seed;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}

/** Cut paper: a flat shape with a soft shadow along its edge. */
function paper(ctx: Ctx, color: string | CanvasGradient, path: () => void, lift = 1) {
  ctx.save();
  ctx.shadowColor = 'rgba(3,18,28,0.28)';
  ctx.shadowBlur = 9 * lift;
  ctx.shadowOffsetY = -2 * lift;
  ctx.fillStyle = color;
  ctx.beginPath();
  path();
  ctx.fill();
  ctx.restore();
}

/** A rolling band from `y` down to the bottom. */
function ridge(ctx: Ctx, color: string, w: number, h: number, y: number, amp: number, seed: number, step = 70) {
  const rand = rng(seed);
  paper(ctx, color, () => {
    let px = -PAD;
    let py = y + (rand() - 0.5) * amp;
    ctx.moveTo(px, h + 10);
    ctx.lineTo(px, py);
    while (px < w + PAD) {
      const nx = px + step * (0.7 + rand() * 0.7);
      const ny = y + (rand() - 0.5) * amp * 2;
      ctx.bezierCurveTo(px + (nx - px) * 0.45, py, px + (nx - px) * 0.55, ny, nx, ny);
      px = nx;
      py = ny;
    }
    ctx.lineTo(px, h + 10);
  });
}

function sky(ctx: Ctx, w: number, h: number, stops: string[]) {
  const g = ctx.createLinearGradient(0, 0, 0, h);
  // Flat bands rather than a smooth blend, like strips of paper.
  ctx.fillStyle = stops[0]!;
  ctx.fillRect(-PAD, 0, w + PAD * 2, h);
  g.addColorStop(0, stops[0]!);
  g.addColorStop(1, stops[stops.length - 1]!);
  for (let i = 1; i < stops.length; i++) ridge(ctx, stops[i]!, w, h, (h * i) / (stops.length + 0.6), h * 0.018, 11 + i, 160);
}

function disc(ctx: Ctx, color: string, x: number, y: number, r: number, lift = 1) {
  paper(ctx, color, () => ctx.arc(x, y, r, 0, Math.PI * 2), lift);
}

function cloud(ctx: Ctx, color: string, x: number, y: number, s: number) {
  paper(ctx, color, () => {
    ctx.moveTo(x - s, y);
    ctx.bezierCurveTo(x - s, y - s * 0.35, x - s * 0.55, y - s * 0.45, x - s * 0.35, y - s * 0.3);
    ctx.bezierCurveTo(x - s * 0.2, y - s * 0.75, x + s * 0.4, y - s * 0.7, x + s * 0.45, y - s * 0.28);
    ctx.bezierCurveTo(x + s * 0.75, y - s * 0.4, x + s, y - s * 0.2, x + s, y);
    ctx.closePath();
  });
}

function polygon(ctx: Ctx, color: string, points: number[], lift = 1) {
  paper(
    ctx,
    color,
    () => {
      for (let i = 0; i < points.length; i += 2) ctx.lineTo(points[i]!, points[i + 1]!);
      ctx.closePath();
    },
    lift,
  );
}

/** Thin pale strokes: ripples on water, or wet sand. */
function ripples(ctx: Ctx, color: string, w: number, top: number, bottom: number, count: number, seed: number) {
  const rand = rng(seed);
  ctx.strokeStyle = color;
  ctx.lineCap = 'round';
  ctx.lineWidth = 3;
  for (let i = 0; i < count; i++) {
    const x = rand() * w;
    const y = top + rand() * (bottom - top);
    const length = 10 + rand() * 30;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.quadraticCurveTo(x + length / 2, y - 3, x + length, y);
    ctx.stroke();
  }
}

function lowTide(): LayerSpec[] {
  return [
    {
      top: 0,
      drift: 0,
      period: 1,
      paint(ctx, w, h) {
        sky(ctx, w, h, ['#9fcfd2', '#bcdcd2', '#dbe6cc', '#f3e3bd']);
        const r = Math.min(w, h) * 0.085;
        disc(ctx, '#fff0c2', w * 0.82, h * 0.17, r);
      },
    },
    {
      top: 0.04,
      drift: 14,
      period: 80,
      paint(ctx, w, h) {
        const s = Math.min(w, h) * 0.12;
        cloud(ctx, '#f6f4e6', w * 0.15, h * 0.13, s);
        cloud(ctx, '#e9f0e6', w * 0.62, h * 0.07, s * 0.65);
        cloud(ctx, '#f6f4e6', w * 0.07, h * 0.37, s * 0.7);
      },
    },
    {
      top: 0.3,
      drift: 6,
      period: 55,
      paint(ctx, w, h) {
        const horizon = h * 0.52;
        polygon(ctx, '#6f9d93', [-PAD, horizon, w * 0.04, horizon - h * 0.11, w * 0.13, horizon - h * 0.08, w * 0.3, horizon]);
        polygon(ctx, '#7eaa9d', [w * 0.68, horizon, w * 0.8, horizon - h * 0.05, w * 0.9, horizon - h * 0.09, w + PAD, horizon - h * 0.07, w + PAD, horizon]);
        // The lighthouse out on the point.
        const x = w * 0.91;
        const base = horizon - h * 0.075;
        const tall = Math.min(h * 0.14, w * 0.2);
        const half = tall * 0.13;
        polygon(ctx, '#f7f1de', [x - half, base, x - half * 0.62, base - tall, x + half * 0.62, base - tall, x + half, base]);
        polygon(ctx, '#c4614a', [x - half * 0.85, base - tall * 0.34, x - half * 0.75, base - tall * 0.56, x + half * 0.75, base - tall * 0.56, x + half * 0.85, base - tall * 0.34]);
        polygon(ctx, '#2f5661', [x - half * 0.8, base - tall, x, base - tall * 1.2, x + half * 0.8, base - tall]);
        ridge(ctx, '#4f9aa0', w, h, horizon, 3, 3, 120);
        ripples(ctx, '#a5d6d0', w, horizon + 12, h * 0.68, 26, 5);
      },
    },
    {
      top: 0.62,
      drift: 9,
      period: 38,
      paint(ctx, w, h) {
        ridge(ctx, '#e9f4e8', w, h, h * 0.68, 7, 21);
        ridge(ctx, '#d9c79a', w, h, h * 0.695, 8, 22);
        ripples(ctx, '#ecdfb8', w, h * 0.73, h * 0.85, 22, 9);
      },
    },
    {
      top: 0.76,
      drift: 16,
      period: 30,
      paint(ctx, w, h) {
        ridge(ctx, '#c2a97a', w, h, h * 0.87, h * 0.035, 31, 110);
        const rand = rng(77);
        for (let i = 0; i < 16; i++) {
          const x = rand() * w;
          const y = h * (0.9 + rand() * 0.09);
          disc(ctx, ['#f2e8cf', '#8fc7b8', '#d98f6a', '#8d8468'][i % 4]!, x, y, 3 + rand() * 6, 0.5);
        }
      },
    },
  ];
}

/** A wavy ribbon of kelp rising from (x, base). */
function kelp(ctx: Ctx, color: string, x: number, base: number, tall: number, width: number, phase: number) {
  const at = (t: number) => x + Math.sin(t * 7 + phase) * width * 0.9 * (0.3 + t);
  paper(ctx, color, () => {
    for (let i = 0; i <= 24; i++) {
      const t = i / 24;
      ctx.lineTo(at(t) - (width / 2) * (1 - t * 0.7), base - t * tall);
    }
    for (let i = 24; i >= 0; i--) {
      const t = i / 24;
      ctx.lineTo(at(t) + (width / 2) * (1 - t * 0.7), base - t * tall);
    }
  });
  for (let i = 2; i < 10; i++) {
    const t = i / 11;
    const side = i % 2 ? 1 : -1;
    paper(
      ctx,
      color,
      () => ctx.ellipse(at(t) + side * width * 0.85, base - t * tall - width * 0.3, width * 0.75, width * 0.27, -side * 0.6, 0, Math.PI * 2),
      0.5,
    );
  }
}

function stall(ctx: Ctx, x: number, base: number, s: number, awning: string, trim: string) {
  polygon(ctx, '#123f3b', [x - s * 0.82, base, x - s * 0.82, base - s * 1.3, x - s * 0.7, base - s * 1.3, x - s * 0.7, base]);
  polygon(ctx, '#123f3b', [x + s * 0.7, base, x + s * 0.7, base - s * 1.3, x + s * 0.82, base - s * 1.3, x + s * 0.82, base]);
  polygon(ctx, '#1d5a50', [x - s, base, x - s * 0.94, base - s * 0.52, x + s * 0.94, base - s * 0.52, x + s, base]);
  // Scalloped awning.
  paper(ctx, awning, () => {
    ctx.moveTo(x - s, base - s * 1.18);
    ctx.lineTo(x - s * 0.7, base - s * 1.58);
    ctx.lineTo(x + s * 0.7, base - s * 1.58);
    ctx.lineTo(x + s, base - s * 1.18);
    for (let i = 4; i >= 0; i--) ctx.quadraticCurveTo(x - s + (i + 0.5) * s * 0.4, base - s * 0.94, x - s + i * s * 0.4, base - s * 1.18);
  });
  for (let i = 0; i < 4; i++) disc(ctx, trim, x - s * 0.55 + i * s * 0.37, base - s * 0.64, s * 0.13, 0.5);
}

function kelpMarket(): LayerSpec[] {
  return [
    {
      top: 0,
      drift: 0,
      period: 1,
      paint(ctx, w, h) {
        sky(ctx, w, h, ['#3f8f80', '#357e72', '#2b6c64', '#215953']);
        ctx.fillStyle = 'rgba(214,246,200,0.09)';
        for (const [x, s] of [
          [0.08, 0.1],
          [0.34, 0.06],
          [0.7, 0.13],
        ]) {
          ctx.beginPath();
          ctx.moveTo(w * x!, 0);
          ctx.lineTo(w * (x! + s!), 0);
          ctx.lineTo(w * (x! + s! - 0.12), h * 0.8);
          ctx.lineTo(w * (x! - 0.2), h * 0.8);
          ctx.fill();
        }
      },
    },
    {
      top: 0.12,
      drift: 8,
      period: 17,
      paint(ctx, w, h) {
        for (let i = 0; i < 9; i++) {
          kelp(ctx, '#276453', (w * (i + 0.3)) / 8.5, h, h * (0.3 + ((i * 37) % 30) / 100), 14, i * 2);
        }
        ridge(ctx, '#245a50', w, h, h * 0.8, h * 0.03, 41, 120);
      },
    },
    {
      top: 0.55,
      drift: 5,
      period: 42,
      paint(ctx, w, h) {
        const s = Math.max(36, Math.min(w, h) * 0.11);
        stall(ctx, Math.max(s * 0.9, w * 0.12), h * (w > h ? 0.97 : 0.86), s, '#c9a94f', '#e08a62');
        stall(ctx, w - Math.max(s * 0.9, w * 0.13), h * (w > h ? 0.9 : 0.83), s * 0.9, '#a96a86', '#b9d86a');
        if (w > h) stall(ctx, w * 0.29, h * 0.9, s * 0.75, '#5f9fb0', '#f0d58a');
        ridge(ctx, '#1a463f', w, h, h * 0.9, h * 0.025, 43, 90);
      },
    },
    {
      top: 0.18,
      drift: 15,
      period: 12,
      paint(ctx, w, h) {
        const s = Math.max(14, Math.min(w, h) * 0.035);
        kelp(ctx, '#5d8c38', w * 0.02, h + 10, h * 0.76, s, 0);
        kelp(ctx, '#46742f', w * 0.075, h + 10, h * 0.48, s * 0.8, 2);
        kelp(ctx, '#5d8c38', w * 0.975, h + 10, h * 0.68, s, 3);
        kelp(ctx, '#46742f', w * 0.93, h + 10, h * 0.37, s * 0.8, 5);
        ctx.strokeStyle = 'rgba(220,250,240,0.55)';
        ctx.lineWidth = 2;
        const rand = rng(91);
        for (let i = 0; i < 18; i++) {
          ctx.beginPath();
          ctx.arc(rand() * w, h * (0.22 + rand() * 0.6), 2 + rand() * 5, 0, Math.PI * 2);
          ctx.stroke();
        }
        ridge(ctx, '#12332f', w, h, h * 0.96, h * 0.02, 44, 80);
      },
    },
  ];
}

function stormDrain(): LayerSpec[] {
  return [
    {
      top: 0,
      drift: 0,
      period: 1,
      paint(ctx, w, h) {
        sky(ctx, w, h, ['#373c5c', '#4b4766', '#6a536a', '#9a6a67', '#bb8268']);
      },
    },
    {
      top: 0,
      drift: 18,
      period: 46,
      paint(ctx, w, h) {
        const s = Math.min(w, h) * 0.2;
        cloud(ctx, '#2e3450', w * 0.12, h * 0.12, s * 1.2);
        cloud(ctx, '#414565', w * 0.58, h * 0.09, s);
        cloud(ctx, '#2e3450', w * 0.92, h * 0.19, s * 1.1);
        cloud(ctx, '#565072', w * 0.35, h * 0.31, s * 0.7);
      },
    },
    {
      top: 0.38,
      drift: 0,
      period: 1,
      paint(ctx, w, h) {
        const top = h * 0.57;
        polygon(ctx, '#646a72', [-PAD, top - 8, w * 0.4, top, w * 0.6, top + h * 0.03, w + PAD, top - h * 0.02, w + PAD, h, -PAD, h]);
        polygon(ctx, '#80848a', [-PAD, top - 22, w * 0.4, top - 14, w * 0.4, top, -PAD, top - 8]);
        ctx.strokeStyle = 'rgba(30,34,44,0.3)';
        ctx.lineWidth = 2;
        const rand = rng(51);
        for (let i = 0; i < 14; i++) {
          const x = rand() * w;
          const y = top + 20 + rand() * h * 0.2;
          ctx.strokeRect(x, y, 50 + rand() * 40, 1);
        }
        // The outfall pipe.
        const r = Math.max(30, Math.min(w, h) * 0.12);
        const x = w > h ? w * 0.85 : w * 0.16;
        const y = h * (w > h ? 0.8 : 0.72);
        disc(ctx, '#8d9094', x, y, r * 1.25, 1.5);
        disc(ctx, '#72767d', x, y, r, 1);
        disc(ctx, '#20232f', x, y + r * 0.07, r * 0.82, 1);
        polygon(ctx, '#7fa9b0', [x - r * 0.45, y + r * 0.45, x + r * 0.45, y + r * 0.45, x + r * 0.75, h * 0.92, x - r * 0.65, h * 0.92]);
        ctx.strokeStyle = '#b7d6d6';
        ctx.lineWidth = 3;
        for (const d of [-0.22, 0.05, 0.28]) {
          ctx.beginPath();
          ctx.moveTo(x + r * d, y + r * 0.55);
          ctx.lineTo(x + r * d * 1.5, h * 0.9);
          ctx.stroke();
        }
      },
    },
    {
      top: 0.82,
      drift: 12,
      period: 14,
      paint(ctx, w, h) {
        ridge(ctx, '#46606f', w, h, h * 0.9, 9, 52, 60);
        ripples(ctx, '#86a6ac', w, h * 0.92, h * 0.99, 24, 53);
        ridge(ctx, '#2c4354', w, h, h * 0.955, 8, 54, 55);
      },
    },
  ];
}

function floe(ctx: Ctx, x: number, y: number, wide: number, color: string, side: string) {
  const tall = wide * 0.16;
  polygon(ctx, side, [x - wide / 2, y, x + wide / 2, y - tall * 0.1, x + wide * 0.4, y + tall, x - wide * 0.42, y + tall * 0.9]);
  polygon(ctx, color, [x - wide / 2, y, x - wide * 0.24, y - tall * 0.65, x + wide * 0.18, y - tall * 0.55, x + wide / 2, y - tall * 0.1, x + wide * 0.2, y + tall * 0.3, x - wide * 0.3, y + tall * 0.25], 0.5);
}

function iceShelf(): LayerSpec[] {
  return [
    {
      top: 0,
      drift: 0,
      period: 1,
      paint(ctx, w, h) {
        sky(ctx, w, h, ['#111d42', '#172851', '#21385f', '#31506f']);
        const rand = rng(61);
        ctx.fillStyle = '#dbe8f5';
        for (let i = 0; i < 46; i++) {
          ctx.beginPath();
          ctx.arc(rand() * w, rand() * h * 0.45, 0.6 + rand() * 1.3, 0, Math.PI * 2);
          ctx.fill();
        }
        disc(ctx, '#e8eef2', w * 0.75, h * 0.13, Math.min(w, h) * 0.06);
      },
    },
    {
      top: 0.34,
      drift: 5,
      period: 64,
      paint(ctx, w, h) {
        const y = h * 0.6;
        const s = Math.min(h * 0.17, w * 0.3);
        polygon(ctx, '#7696b6', [-PAD, y, -PAD, y - s * 0.55, w * 0.07, y - s, w * 0.14, y - s * 0.5, w * 0.2, y - s * 0.65, w * 0.3, y]);
        polygon(ctx, '#8cadc8', [w * 0.67, y, w * 0.76, y - s * 0.45, w * 0.83, y - s * 0.38, w * 0.9, y - s * 0.85, w + PAD, y - s * 0.6, w + PAD, y]);
        ridge(ctx, '#2a4a69', w, h, y, 2, 62, 140);
        ripples(ctx, '#557b99', w, y + 10, h * 0.75, 20, 63);
      },
    },
    {
      top: 0.62,
      drift: 11,
      period: 34,
      paint(ctx, w, h) {
        const s = Math.max(70, Math.min(w, h) * 0.24);
        floe(ctx, w * 0.1, h * 0.69, s, '#cfe0ea', '#7393ae');
        floe(ctx, w * 0.56, h * 0.67, s * 0.6, '#b4cad9', '#62829f');
        floe(ctx, w * 0.9, h * 0.73, s * 1.15, '#dce9f0', '#7f9eb8');
      },
    },
    {
      top: 0.76,
      drift: 17,
      period: 26,
      paint(ctx, w, h) {
        ridge(ctx, '#213d5b', w, h, h * 0.86, 6, 64, 100);
        const s = Math.max(100, Math.min(w, h) * 0.38);
        floe(ctx, w * 0.22, h * 0.9, s, '#e6f0f4', '#8aa8c0');
        floe(ctx, w * 0.8, h * 0.95, s * 1.3, '#d3e2ec', '#7a9ab5');
      },
    },
  ];
}

const SPECS: Record<ThemeName, () => LayerSpec[]> = {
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

export function paintTheme(name: ThemeName, width: number, height: number, scale: number): Layer[] {
  return SPECS[name]().map((spec) => {
    const y = Math.floor(spec.top * height);
    const canvas = document.createElement('canvas');
    canvas.width = Math.ceil((width + PAD * 2) * scale);
    canvas.height = Math.ceil((height - y) * scale);
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.setTransform(scale, 0, 0, scale, PAD * scale, -y * scale);
      spec.paint(ctx, width, height);
    }
    return { canvas, y, drift: spec.drift, period: spec.period };
  });
}
