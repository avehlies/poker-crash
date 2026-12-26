/* Pooled foam and glass-chip particles. They sit behind the tiles. */
import { Container, Sprite, Texture } from 'pixi.js';

export const PARTICLE_CAP = 180;

export type Kind = 'foam' | 'chip' | 'ring' | 'leaf';

interface Particle {
  sprite: Sprite;
  vx: number;
  vy: number;
  gravity: number;
  spin: number;
  from: number;
  to: number;
  age: number;
  life: number;
}

function canvasTexture(size: number, draw: (ctx: CanvasRenderingContext2D) => void): Texture {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) draw(ctx);
  return Texture.from(canvas);
}

function textures(): Record<Kind, Texture> {
  return {
    foam: canvasTexture(32, (ctx) => {
      ctx.fillStyle = 'rgba(235,252,247,0.55)';
      ctx.beginPath();
      ctx.arc(16, 16, 13, 0, Math.PI * 2);
      ctx.fill();
      ctx.lineWidth = 3;
      ctx.strokeStyle = '#ffffff';
      ctx.stroke();
    }),
    // White, so it can be tinted to the glass it came from.
    chip: canvasTexture(32, (ctx) => {
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.moveTo(5, 9);
      ctx.lineTo(22, 3);
      ctx.lineTo(29, 21);
      ctx.lineTo(12, 29);
      ctx.fill();
    }),
    // A scalloped crest of foam all the way round.
    ring: canvasTexture(256, (ctx) => {
      ctx.strokeStyle = '#ffffff';
      ctx.lineCap = 'round';
      for (const [radius, width, bumps, alpha] of [
        [108, 9, 18, 1],
        [88, 5, 14, 0.55],
      ] as const) {
        ctx.globalAlpha = alpha;
        ctx.lineWidth = width;
        for (let i = 0; i < bumps; i++) {
          const a = (i / bumps) * Math.PI * 2;
          const b = ((i + 0.8) / bumps) * Math.PI * 2;
          const m = (a + b) / 2;
          ctx.beginPath();
          ctx.moveTo(128 + Math.cos(a) * radius, 128 + Math.sin(a) * radius);
          ctx.quadraticCurveTo(
            128 + Math.cos(m) * (radius + 20),
            128 + Math.sin(m) * (radius + 20),
            128 + Math.cos(b) * radius,
            128 + Math.sin(b) * radius,
          );
          ctx.stroke();
        }
      }
    }),
    leaf: canvasTexture(32, (ctx) => {
      ctx.fillStyle = '#8fc04a';
      ctx.beginPath();
      ctx.ellipse(16, 16, 14, 7, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#2f5219';
      ctx.lineWidth = 3;
      ctx.stroke();
    }),
  };
}

export interface Spawn {
  kind: Kind;
  x: number;
  y: number;
  vx?: number;
  vy?: number;
  gravity?: number;
  /** Width in pixels at birth and at death. */
  from: number;
  to?: number;
  life: number;
  tint?: number;
}

export function createEffects() {
  const layer = new Container();
  const art = textures();
  const pool: Particle[] = [];
  let next = 0;

  return {
    layer,

    spawn(p: Spawn) {
      let particle = pool.find((q) => q.age >= q.life);
      if (!particle) {
        if (pool.length < PARTICLE_CAP) {
          const sprite = new Sprite(Texture.EMPTY);
          sprite.anchor.set(0.5);
          layer.addChild(sprite);
          particle = { sprite, vx: 0, vy: 0, gravity: 0, spin: 0, from: 0, to: 0, age: 0, life: 0 };
          pool.push(particle);
        } else particle = pool[next++ % PARTICLE_CAP]!;
      }
      const { sprite } = particle;
      sprite.texture = art[p.kind];
      sprite.tint = p.tint ?? 0xffffff;
      sprite.position.set(p.x, p.y);
      sprite.rotation = p.kind === 'ring' ? 0 : Math.random() * Math.PI * 2;
      sprite.visible = false;
      Object.assign(particle, {
        vx: p.vx ?? 0,
        vy: p.vy ?? 0,
        gravity: p.gravity ?? 0,
        spin: p.kind === 'ring' ? 0 : (Math.random() - 0.5) * 8,
        from: p.from,
        to: p.to ?? p.from * 0.4,
        age: 0,
        life: p.life,
      });
    },

    /** Advance by `dt` seconds. */
    update(dt: number) {
      for (const p of pool) {
        if (p.age >= p.life) continue;
        p.age += dt;
        const t = Math.min(1, p.age / p.life);
        p.vy += p.gravity * dt;
        p.sprite.x += p.vx * dt;
        p.sprite.y += p.vy * dt;
        p.sprite.rotation += p.spin * dt;
        p.sprite.setSize(p.from + (p.to - p.from) * (1 - (1 - t) * (1 - t)));
        p.sprite.alpha = 1 - t * t;
        p.sprite.visible = t < 1;
      }
    },

    clear() {
      for (const p of pool) {
        p.age = p.life;
        p.sprite.visible = false;
      }
    },

    get alive() {
      return pool.filter((p) => p.age < p.life).length;
    },
  };
}
