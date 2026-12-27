/*
 * Pooled particles for clears and the crash wave: glass shards, bubbles and
 * leaves, and on an additive layer above them blooms, sparkles and water rings.
 */
import { Container, Sprite, Texture } from 'pixi.js';

/** Hard cap across both layers. */
export const PARTICLE_CAP = 260;
/** Each blend mode has its own pool, so the sprites batch. */
const SOLID_CAP = 150;
const LIGHT_CAP = PARTICLE_CAP - SOLID_CAP;

export type Kind = 'shard' | 'bubble' | 'leaf' | 'bloom' | 'spark' | 'ring';

const LIGHT: readonly Kind[] = ['bloom', 'spark', 'ring'];

interface Particle {
  sprite: Sprite;
  kind: Kind;
  vx: number;
  vy: number;
  gravity: number;
  spin: number;
  wobble: number;
  from: number;
  to: number;
  /** Negative while waiting to start. */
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

function polygon(ctx: CanvasRenderingContext2D, points: readonly number[], fill: string) {
  ctx.beginPath();
  for (let i = 0; i < points.length; i += 2) ctx.lineTo(points[i]!, points[i + 1]!);
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
}

function textures(): Record<Kind, Texture> {
  return {
    // Grays, so the tint of the tile it came from gives a body and a lighter facet.
    shard: canvasTexture(64, (ctx) => {
      polygon(ctx, [8, 20, 40, 4, 60, 42, 26, 60], '#c8c8c8');
      polygon(ctx, [8, 20, 40, 4, 34, 32], '#ffffff');
      ctx.strokeStyle = 'rgba(255,255,255,0.95)';
      ctx.lineWidth = 3;
      ctx.lineJoin = 'round';
      ctx.stroke();
    }),
    bubble: canvasTexture(64, (ctx) => {
      ctx.beginPath();
      ctx.arc(32, 32, 27, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(200,245,240,0.22)';
      ctx.fill();
      ctx.lineWidth = 5;
      ctx.strokeStyle = 'rgba(240,255,252,0.9)';
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(23, 22, 7, 0, Math.PI * 2);
      ctx.fillStyle = '#ffffff';
      ctx.fill();
    }),
    leaf: canvasTexture(64, (ctx) => {
      ctx.fillStyle = '#8fc04a';
      ctx.beginPath();
      ctx.ellipse(32, 32, 28, 14, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#2f5219';
      ctx.lineWidth = 5;
      ctx.stroke();
    }),
    bloom: canvasTexture(128, (ctx) => {
      const gradient = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
      gradient.addColorStop(0, 'rgba(255,255,255,0.95)');
      gradient.addColorStop(0.25, 'rgba(255,255,255,0.6)');
      gradient.addColorStop(0.6, 'rgba(255,255,255,0.16)');
      gradient.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = gradient;
      ctx.fillRect(0, 0, 128, 128);
    }),
    // A four-point star with a hot middle.
    spark: canvasTexture(64, (ctx) => {
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.moveTo(32, 0);
      for (const [x, y] of [
        [64, 32],
        [32, 64],
        [0, 32],
        [32, 0],
      ] as const) {
        ctx.quadraticCurveTo(32 + (x === 32 ? 0 : 1), 32, x, y);
      }
      ctx.fill();
      const gradient = ctx.createRadialGradient(32, 32, 0, 32, 32, 16);
      gradient.addColorStop(0, 'rgba(255,255,255,1)');
      gradient.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = gradient;
      ctx.fillRect(0, 0, 64, 64);
    }),
    // A thin bright circle with light spilling to both sides.
    ring: canvasTexture(256, (ctx) => {
      const gradient = ctx.createRadialGradient(128, 128, 90, 128, 128, 128);
      gradient.addColorStop(0, 'rgba(255,255,255,0)');
      gradient.addColorStop(0.6, 'rgba(255,255,255,0.25)');
      gradient.addColorStop(0.76, 'rgba(255,255,255,1)');
      gradient.addColorStop(0.84, 'rgba(255,255,255,0.3)');
      gradient.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = gradient;
      ctx.fillRect(0, 0, 256, 256);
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
  /** Seconds before it appears. */
  delay?: number;
  tint?: number;
}

function createPool(cap: number) {
  const layer = new Container();
  const particles: Particle[] = [];
  let next = 0;
  return {
    layer,
    particles,
    /** A free particle, else a new one, else the oldest slot in turn. */
    take(kind: Kind): Particle {
      for (const p of particles) if (p.age >= p.life) return p;
      if (particles.length >= cap) return particles[next++ % cap]!;
      const sprite = new Sprite(Texture.EMPTY);
      sprite.anchor.set(0.5);
      layer.addChild(sprite);
      const particle = { sprite, kind, vx: 0, vy: 0, gravity: 0, spin: 0, wobble: 0, from: 0, to: 0, age: 0, life: 0 };
      particles.push(particle);
      return particle;
    },
  };
}

function step(p: Particle, dt: number) {
  p.age += dt;
  const { sprite } = p;
  if (p.age < 0) return;
  const t = Math.min(1, p.age / p.life);
  const out = 1 - (1 - t) * (1 - t);
  const size = p.from + (p.to - p.from) * out;
  p.vy += p.gravity * dt;
  sprite.x += p.vx * dt;
  sprite.y += p.vy * dt;
  sprite.rotation += p.spin * dt;
  sprite.visible = t < 1;
  if (p.kind === 'shard') {
    // Turning over in flight: the width closes and opens.
    sprite.width = size * (0.35 + 0.65 * Math.abs(Math.cos(p.wobble + p.age * p.spin)));
    sprite.height = size;
    sprite.alpha = Math.min(1, (1 - t) * 2.2);
    return;
  }
  if (p.kind === 'spark') {
    sprite.setSize(p.from * Math.sin(Math.PI * Math.min(1, t * 0.9 + 0.1)));
    sprite.alpha = 1 - t * t * t;
    return;
  }
  sprite.setSize(size);
  if (p.kind === 'bubble') sprite.x += Math.sin(p.wobble + p.age * 9) * p.from * dt * 2;
  if (p.kind === 'bubble') sprite.alpha = 1 - t * t;
  // The ring stays gentle, since it passes over tiles.
  else sprite.alpha = (1 - t) * (p.kind === 'ring' ? 0.65 : 1 - t * 0.4);
}

export function createEffects() {
  const solid = createPool(SOLID_CAP);
  const light = createPool(LIGHT_CAP);
  light.layer.blendMode = 'add';
  const art = textures();
  const pools = [solid, light];

  return {
    layer: solid.layer,
    /** Additive; draw it above `layer`. */
    lightLayer: light.layer,

    spawn(p: Spawn) {
      const particle = (LIGHT.includes(p.kind) ? light : solid).take(p.kind);
      const { sprite } = particle;
      const still = p.kind === 'ring' || p.kind === 'bloom' || p.kind === 'bubble';
      sprite.texture = art[p.kind];
      sprite.tint = p.tint ?? 0xffffff;
      sprite.position.set(p.x, p.y);
      sprite.rotation = still ? 0 : p.kind === 'spark' ? (Math.random() - 0.5) * 0.5 : Math.random() * Math.PI * 2;
      sprite.visible = false;
      particle.kind = p.kind;
      particle.vx = p.vx ?? 0;
      particle.vy = p.vy ?? 0;
      particle.gravity = p.gravity ?? 0;
      particle.spin = still || p.kind === 'spark' ? 0 : (Math.random() - 0.5) * 14;
      particle.wobble = Math.random() * Math.PI * 2;
      particle.from = p.from;
      particle.to = p.to ?? p.from * 0.4;
      particle.age = -(p.delay ?? 0);
      particle.life = p.life;
    },

    /** Advance by `dt` seconds. */
    update(dt: number) {
      for (const pool of pools) {
        for (const p of pool.particles) if (p.age < p.life) step(p, dt);
      }
    },

    clear() {
      for (const pool of pools) {
        for (const p of pool.particles) {
          p.age = p.life;
          p.sprite.visible = false;
        }
      }
    },

    get alive() {
      return pools.reduce((sum, pool) => sum + pool.particles.filter((p) => p.age < p.life).length, 0);
    },
  };
}
