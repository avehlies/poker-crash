/*
 * The living part of the scenery: a few dozen pooled sprites sharing baked
 * textures. Every position is a function of the time, so holding the time at
 * zero (reduced motion) gives a still picture, and nothing is allocated per frame.
 */
import { Container, Sprite, Texture, TilingSprite } from 'pixi.js';
import { harborWindows, lanternSpots, paintVeil, rng, sceneSpots, type ThemeName } from './backgrounds';

type Ctx = CanvasRenderingContext2D;
type Move = (seconds: number) => void;

function bake(width: number, height: number, draw: (ctx: Ctx) => void): Texture {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (ctx) draw(ctx);
  return Texture.from(canvas);
}

function radial(ctx: Ctx, x: number, y: number, r: number, stops: readonly (readonly [number, string])[]) {
  const g = ctx.createRadialGradient(x, y, 0, x, y, r);
  for (const [at, color] of stops) g.addColorStop(at, color);
  ctx.fillStyle = g;
  ctx.fillRect(x - r, y - r, r * 2, r * 2);
}

/** A falling streak, faint at its tail. */
function streak(ctx: Ctx, x: number, y: number, length: number, width: number, alpha: number) {
  const g = ctx.createLinearGradient(x + length * 0.3, y, x, y + length);
  g.addColorStop(0, 'rgba(212,230,244,0)');
  g.addColorStop(1, `rgba(212,230,244,${alpha})`);
  ctx.strokeStyle = g;
  ctx.lineWidth = width;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(x + length * 0.3, y);
  ctx.lineTo(x, y + length);
  ctx.stroke();
}

function rainTile(count: number, length: number, width: number, alpha: number, seed: number) {
  return bake(256, 256, (ctx) => {
    const rand = rng(seed);
    // Kept inside the tile, so no streak is cut at a seam.
    for (let i = 0; i < count; i++) {
      streak(ctx, 2 + rand() * (250 - length * 0.3), 2 + rand() * (250 - length), length * (0.6 + rand() * 0.4), width, alpha * (0.5 + rand() * 0.5));
    }
  });
}

const BAKERS = {
  soft: () => bake(64, 64, (ctx) => radial(ctx, 32, 32, 32, [[0, 'rgba(255,255,255,1)'], [0.45, 'rgba(255,255,255,0.45)'], [1, 'rgba(255,255,255,0)']])),
  dot: () => bake(16, 16, (ctx) => radial(ctx, 8, 8, 8, [[0, '#ffffff'], [0.55, 'rgba(255,255,255,0.85)'], [1, 'rgba(255,255,255,0)']])),
  /** A four-pointed glint. */
  spark: () =>
    bake(32, 32, (ctx) => {
      radial(ctx, 16, 16, 9, [[0, 'rgba(255,255,255,0.9)'], [1, 'rgba(255,255,255,0)']]);
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        const r = i % 2 ? 2 : i % 4 ? 8 : 16;
        ctx.lineTo(16 + Math.cos(a) * r, 16 + Math.sin(a) * r);
      }
      ctx.fill();
    }),
  bubble: () =>
    bake(32, 32, (ctx) => {
      radial(ctx, 16, 16, 14, [[0, 'rgba(220,255,244,0.05)'], [0.75, 'rgba(220,255,244,0.2)'], [0.92, 'rgba(230,255,248,0.95)'], [1, 'rgba(230,255,248,0)']]);
      radial(ctx, 20, 11, 5, [[0, '#ffffff'], [1, 'rgba(255,255,255,0)']]);
    }),
  fish: () =>
    bake(48, 24, (ctx) => {
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.moveTo(46, 12);
      ctx.bezierCurveTo(38, 1, 22, 2, 13, 10);
      ctx.lineTo(2, 3);
      ctx.quadraticCurveTo(7, 12, 2, 21);
      ctx.lineTo(13, 14);
      ctx.bezierCurveTo(22, 22, 38, 23, 46, 12);
      ctx.fill();
      ctx.fillStyle = '#31505a';
      ctx.beginPath();
      ctx.arc(39, 10, 1.8, 0, Math.PI * 2);
      ctx.fill();
    }),
  /** A shaft of light from the surface, soft at both sides and fading with depth. */
  shaft: () =>
    bake(128, 256, (ctx) => {
      for (let i = 0; i < 6; i++) {
        const g = ctx.createLinearGradient(0, 0, 0, 256);
        g.addColorStop(0, 'rgba(226,255,224,0.2)');
        g.addColorStop(1, 'rgba(226,255,224,0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        const half = 8 + i * 7;
        ctx.moveTo(64 - half * 0.5, 0);
        ctx.lineTo(64 + half * 0.5, 0);
        ctx.lineTo(64 + half, 256);
        ctx.lineTo(64 - half, 256);
        ctx.fill();
      }
    }),
  gull: () =>
    bake(64, 32, (ctx) => {
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.moveTo(1, 17);
      ctx.quadraticCurveTo(18, 1, 32, 17);
      ctx.quadraticCurveTo(46, 1, 63, 17);
      ctx.quadraticCurveTo(46, 10, 34, 22);
      ctx.lineTo(30, 22);
      ctx.quadraticCurveTo(18, 10, 1, 17);
      ctx.fill();
    }),
  /** A flat ring on water. */
  ring: () =>
    bake(64, 24, (ctx) => {
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(32, 12, 29, 9, 0, 0, Math.PI * 2);
      ctx.stroke();
    }),
  /** A curtain of light: upright rays hanging from a wavering hem. */
  aurora: () =>
    bake(512, 256, (ctx) => {
      const rand = rng(19);
      for (let x = 0; x < 512; x += 3) {
        const t = x / 512;
        const hem = 176 + Math.sin(t * 9) * 26 + Math.sin(t * 23) * 9;
        const tall = 70 + rand() * 100;
        // Fades out at both ends.
        const a = Math.sin(t * Math.PI) * (0.45 + 0.55 * Math.abs(Math.sin(t * 31 + Math.sin(t * 7) * 3)));
        const g = ctx.createLinearGradient(0, hem - tall, 0, hem + 14);
        g.addColorStop(0, 'rgba(150,110,240,0)');
        g.addColorStop(0.5, `rgba(70,200,210,${a * 0.35})`);
        g.addColorStop(0.9, `rgba(130,255,180,${a})`);
        g.addColorStop(1, 'rgba(130,255,180,0)');
        ctx.fillStyle = g;
        ctx.fillRect(x, hem - tall, 3, tall + 14);
      }
    }),
  rainFar: () => rainTile(70, 16, 1, 0.34, 33),
  rainNear: () => rainTile(20, 38, 1.8, 0.5, 34),
  snow: () =>
    bake(256, 256, (ctx) => {
      const rand = rng(35);
      for (let i = 0; i < 46; i++) radial(ctx, 4 + rand() * 248, 4 + rand() * 248, 1.4 + rand() * 1.6, [[0, 'rgba(235,245,255,0.75)'], [1, 'rgba(235,245,255,0)']]);
    }),
};

type TextureName = keyof typeof BAKERS;

export function createAmbient() {
  /** Goes just above the sky, so hills and floes pass in front of it. */
  const back = new Container();
  /** Goes over all the scenery. */
  const layer = new Container();
  const baked = new Map<TextureName, Texture>();
  const moves: Move[] = [];
  let veil: Texture | null = null;

  function texture(name: TextureName): Texture {
    let found = baked.get(name);
    if (!found) baked.set(name, (found = BAKERS[name]()));
    return found;
  }

  function sprite(parent: Container, name: TextureName, tint = 0xffffff, add = false): Sprite {
    const made = new Sprite(texture(name));
    made.anchor.set(0.5);
    made.tint = tint;
    if (add) made.blendMode = 'add';
    parent.addChild(made);
    return made;
  }

  function tiled(name: TextureName, width: number, height: number, alpha: number, vx: number, vy: number) {
    const made = new TilingSprite({ texture: texture(name), width, height });
    made.alpha = alpha;
    layer.addChild(made);
    moves.push((t) => made.tilePosition.set((t * vx) % 256, (t * vy) % 256));
  }

  /** 0 to 1 and round again, every `period` seconds. */
  const loop = (t: number, period: number, phase: number) => (t / period + phase) % 1;
  const wave = (t: number, period: number, phase: number) => Math.sin((t / period + phase) * Math.PI * 2);

  function twinkle(parent: Container, x: number, y: number, size: number, tint: number, period: number, phase: number, low: number) {
    const s = sprite(parent, 'spark', tint, true);
    s.position.set(x, y);
    moves.push((t) => {
      const k = Math.max(0, wave(t, period, phase));
      s.alpha = low + (1 - low) * k * k;
      s.setSize(size * (0.6 + 0.4 * k));
    });
  }

  function lowTide(w: number, h: number) {
    const { horizon, sun } = sceneSpots(w, h);
    const rand = rng(101);
    for (let i = 0; i < 30; i++) {
      // Mostly in the sun's path, a few elsewhere.
      const depth = rand();
      const x = i < 20 ? sun.x + (rand() + rand() - 1) * sun.r * (0.5 + depth * 1.6) : rand() * w;
      const y = horizon + 4 + depth * depth * (h * 0.11);
      twinkle(back, x, y, 5 + depth * 9, i < 20 ? 0xfff3c4 : 0xdffcf4, 1.8 + rand() * 2.6, rand(), i < 20 ? 0.15 : 0);
    }
    for (const [x, y, size, period] of [[0.2, 0.25, 26, 95], [0.25, 0.28, 18, 95], [0.7, 0.34, 20, 130]] as const) {
      const gull = sprite(back, 'gull', 0x4a6b7c);
      const s = size * Math.max(0.8, Math.min(w, h) / 720);
      moves.push((t) => {
        const along = loop(t, period, x);
        gull.position.set(along * (w + 80) - 40, h * y + wave(t, 11, x) * h * 0.012);
        // A slow, shallow wingbeat between long glides.
        const beat = Math.max(0, wave(t, 7, y)) * wave(t, 0.9, x);
        gull.width = s;
        gull.height = s * 0.5 * (1 - Math.abs(beat) * 0.6);
      });
    }
  }

  function kelpMarket(w: number, h: number) {
    const u = Math.min(w, h);
    for (const [x, wide, tall, period] of [[0.12, 0.2, 0.82, 13], [0.34, 0.11, 0.66, 17], [0.62, 0.16, 0.74, 11], [0.82, 0.26, 0.9, 19]] as const) {
      const shaft = sprite(back, 'shaft', 0xffffff, true);
      shaft.anchor.set(0.5, 0);
      shaft.position.set(w * x, -10);
      shaft.setSize(Math.max(70, w * wide), h * tall);
      moves.push((t) => {
        shaft.rotation = 0.2 + wave(t, period, x) * 0.05;
        shaft.alpha = 0.42 + wave(t, period * 0.6, wide) * 0.14;
      });
    }
    const rand = rng(102);
    for (let i = 0; i < 7; i++) {
      const fish = sprite(back, 'fish', [0xffc27a, 0x9fe6d4, 0xbcd7ff][i % 3]!);
      const group = i < 4 ? 0 : 1;
      const way = group ? -1 : 1;
      const lag = rand() * 0.07;
      const lift = (rand() - 0.5) * h * 0.05;
      const size = (0.022 + rand() * 0.012) * Math.max(u, 500);
      fish.alpha = 0.72;
      moves.push((t) => {
        const along = loop(t, group ? 47 : 34, (group ? 0.12 : 0.1) + lag);
        const x = along * (w + 160) - 80;
        fish.position.set(way > 0 ? x : w - x, h * (group ? 0.27 : 0.66) + lift + wave(t, 3.1, lag * 9) * 4);
        fish.setSize(size, size * 0.5);
        fish.scale.x = Math.abs(fish.scale.x) * way;
      });
    }
    for (let i = 0; i < 24; i++) {
      const bubble = sprite(layer, 'bubble');
      // Rising in loose columns near the sides.
      const column = [0.05, 0.22, 0.79, 0.95][i % 4]!;
      const phase = rand();
      const size = 5 + rand() * rand() * 13;
      const period = 9 + rand() * 6;
      moves.push((t) => {
        const up = loop(t, period, phase);
        bubble.position.set(w * column + wave(t, 2.6, phase) * 6 + (phase - 0.5) * 30, h * (0.96 - up * 0.82));
        bubble.setSize(size * (0.7 + up * 0.5));
        bubble.alpha = Math.min(1, up * 6, (1 - up) * 2.5) * 0.8;
      });
    }
    lanternSpots(sceneSpots(w, h).stalls).forEach((spot, i) => {
      const glow = sprite(layer, 'soft', 0xffb45e, true);
      glow.position.set(spot.x, spot.y);
      moves.push((t) => {
        const breath = wave(t, 4.5, i * 0.37);
        glow.setSize(spot.r * (7 + breath));
        glow.alpha = 0.28 + breath * 0.1;
      });
    });
  }

  function stormDrain(w: number, h: number) {
    const { pipe, pool } = sceneSpots(w, h);
    const rand = rng(103);
    for (let i = 0; i < 6; i++) {
      const mist = sprite(layer, 'soft', 0xb4a8c4);
      const phase = rand();
      const y = h * (i < 3 ? 0.55 + i * 0.02 : 0.9 + (i - 3) * 0.035);
      mist.setSize(Math.max(260, w * 0.45), h * 0.085);
      mist.alpha = 0.2;
      moves.push((t) => mist.position.set(loop(t, 60 + i * 9, phase) * (w * 1.6) - w * 0.3, y));
    }
    tiled('rainFar', w, h, 0.9, -100, 340);
    // Splashes: the same few rings, each landing in a new place every time.
    for (let i = 0; i < 16; i++) {
      const ring = sprite(layer, 'ring', 0xd5ecf4);
      const period = 0.9 + rand() * 0.6;
      const phase = rand();
      const nearPipe = i < 5;
      moves.push((t) => {
        const age = loop(t, period, phase);
        const turn = Math.floor(t / period + phase) * 0.618 + i * 0.137;
        const x = nearPipe ? pipe.x + ((turn * 3) % 1 - 0.5) * pipe.r * 2.6 : (turn % 1) * w;
        const y = nearPipe ? pool + ((turn * 7) % 1) * 9 : pool + 8 + ((turn * 5) % 1) * Math.max(10, h - pool - 14);
        const size = 6 + age * (nearPipe ? 30 : 22);
        ring.position.set(x, y);
        ring.setSize(size, size * 0.36);
        ring.alpha = (1 - age) * 0.75;
      });
    }
    // Froth churning where the drain pours in.
    for (let i = 0; i < 8; i++) {
      const drop = sprite(layer, 'dot', 0xe6fbfa);
      const phase = i / 8;
      moves.push((t) => {
        const age = loop(t, 0.75, phase * 3.7);
        const side = (i - 3.5) / 3.5;
        drop.position.set(pipe.x + side * pipe.r * (0.6 + age * 0.7), pool - Math.sin(age * Math.PI) * pipe.r * (0.45 - Math.abs(side) * 0.2));
        drop.setSize(3 + (1 - age) * 4);
        drop.alpha = 1 - age;
      });
    }
    tiled('rainNear', w, h, 0.85, -185, 620);
  }

  function iceShelf(w: number, h: number) {
    const rand = rng(104);
    for (const [x, y, wide, tall, tint, period] of [
      [0.3, 0.2, 0.95, 0.34, 0xffffff, 37],
      [0.68, 0.29, 0.8, 0.26, 0x9fd8ff, 29],
      [0.12, 0.33, 0.5, 0.22, 0xd8b0ff, 43],
    ] as const) {
      const aurora = sprite(back, 'aurora', tint, true);
      aurora.setSize(Math.max(360, w * wide), h * tall);
      moves.push((t) => {
        aurora.position.set(w * x + wave(t, period, x) * w * 0.05, h * y + wave(t, period * 0.7, y) * h * 0.012);
        aurora.skew.x = wave(t, period * 0.8, wide) * 0.12;
        aurora.alpha = 0.55 + wave(t, period * 0.45, tall) * 0.18;
      });
    }
    for (let i = 0; i < 18; i++) {
      twinkle(back, rand() * w, rand() * h * 0.36, 5 + rand() * rand() * 11, 0xdcebff, 2.5 + rand() * 4, rand(), 0.25);
    }
    tiled('snow', w, h, 0.6, 7, 17);
    for (let i = 0; i < 32; i++) {
      const flake = sprite(layer, 'dot', 0xf2f8ff);
      const x = rand();
      const phase = rand();
      const size = 3 + rand() * 4;
      const period = 13 - size + rand() * 3;
      flake.setSize(size);
      flake.alpha = 0.45 + rand() * 0.4;
      moves.push((t) => {
        const fall = loop(t, period, phase);
        flake.position.set(x * w + wave(t, 5, phase) * 14 + fall * 30 - 15, fall * (h + 20) - 10);
      });
    }
  }

  function nightHarbor(w: number, h: number) {
    const { lighthouse: spot, horizon } = sceneSpots(w, h);
    const rand = rng(105);
    // The lamp's beam, sweeping the sky.
    const lamp = { x: spot.x, y: h * 0.56 - spot.r * 1.2 };
    const beam = sprite(back, 'shaft', 0xffe9b0, true);
    beam.anchor.set(0.5, 0);
    beam.position.set(lamp.x, lamp.y);
    beam.setSize(Math.max(90, w * 0.14), Math.max(w, h) * 0.7);
    moves.push((t) => {
      // Pointing left, rising and falling a little as it turns.
      beam.rotation = Math.PI * 0.5 + 0.2 + wave(t, 17, 0) * 0.28;
      beam.alpha = 0.5 + wave(t, 8.5, 0.25) * 0.3;
    });
    for (let i = 0; i < 14; i++) {
      twinkle(back, rand() * w, rand() * h * 0.34, 4 + rand() * rand() * 10, 0xe4deff, 2.5 + rand() * 4, rand(), 0.2);
    }
    harborWindows(w, h)
      .filter((_, i) => i % 3 === 0)
      .forEach((window, i) => twinkle(layer, window.x, window.y, window.r * 7, 0xffc878, 5 + i, i * 0.29, 0.1));
    for (let i = 0; i < 18; i++) {
      twinkle(layer, rand() * w, horizon + h * 0.08 + rand() * h * 0.3, 4 + rand() * 7, 0xffc98a, 2 + rand() * 3, rand(), 0);
    }
    // Fireflies over the quay.
    for (let i = 0; i < 12; i++) {
      const fly = sprite(layer, 'soft', 0xd8ff9a, true);
      const x = i < 6 ? rand() * w * 0.28 : w * (0.72 + rand() * 0.28);
      const y = h * (0.78 + rand() * 0.16);
      const phase = rand();
      moves.push((t) => {
        fly.position.set(x + wave(t, 9, phase) * 22 + wave(t, 3.7, phase * 2) * 6, y + wave(t, 6.3, phase) * 14);
        fly.setSize(9 + wave(t, 2.1, phase) * 3);
        fly.alpha = 0.5 + wave(t, 2.9, phase) * 0.4;
      });
    }
  }

  const THEME_BUILDERS: Record<ThemeName, (w: number, h: number) => void> = {
    'night-harbor': nightHarbor,
    'low-tide': lowTide,
    'kelp-market': kelpMarket,
    'storm-drain': stormDrain,
    'ice-shelf': iceShelf,
  };

  function clear() {
    moves.length = 0;
    for (const parent of [back, layer]) {
      for (const child of parent.removeChildren()) child.destroy();
    }
    veil?.destroy(true);
    veil = null;
  }

  return {
    back,
    layer,
    clear,
    build(theme: ThemeName, width: number, height: number) {
      clear();
      THEME_BUILDERS[theme](width, height);
      veil = Texture.from(paintVeil(width, height));
      const shade = new Sprite(veil);
      shade.setSize(width, height);
      layer.addChild(shade);
    },
    /** `seconds` is 0 under reduced motion, which leaves everything in its resting place. */
    update(seconds: number) {
      for (let i = 0; i < moves.length; i++) moves[i]!(seconds);
    },
    destroy() {
      clear();
      for (const t of baked.values()) t.destroy(true);
      baked.clear();
      back.destroy();
      layer.destroy();
    },
  };
}
