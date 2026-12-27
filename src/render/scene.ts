import { Application, Container, Graphics, NineSliceSprite, Sprite, Text, Texture } from 'pixi.js';
import type { GameEvent, GameState, HandType, MatchedHand, Position } from '../core';
import { createAmbient } from './ambient';
import { createCallout, createTally, timeBanner, type Banner } from './callout';
import { PAD, flatten, paintTheme, themeName, type Layer, type ThemeName } from './backgrounds';
import {
  INSET,
  PILL_END,
  SLAB,
  boardRadius,
  boardTexture,
  chargeTexture,
  cursorTexture,
  dangerTexture,
  foamTexture,
  glintTexture,
  pillTexture,
  rimTexture,
  shadeTexture,
  surfTexture,
  waterTexture,
} from './boardArt';
import { createEffects, type Spawn } from './effects';
import { computeLayout, type Layout } from './layout';
import { themeForLevel } from '../levels/themes';
import { createMotion } from './motion';
import { GLASS, RANK_STYLES, SEA, type GlassId } from './palette';
import { drawTile } from './tileArt';
import type { BoardGeometry } from '../input/drag';

export const HAND_NAMES: Record<HandType, string> = {
  kind: 'of a kind',
  flush: 'Flush',
  fullHouse: 'Full house',
  straight: 'Straight',
  royalFlush: 'Royal flush',
};

export function handName(hand: { type: HandType; cells: readonly Position[] }): string {
  if (hand.type !== 'kind') return HAND_NAMES[hand.type];
  const count = hand.cells.length;
  return `${count === 3 ? 'Three' : count === 4 ? 'Four' : 'Five'} ${HAND_NAMES.kind}`;
}

/** A hand name over its locked tiles: the words, and dark water behind them. */
interface Label {
  box: Container;
  shade: Sprite;
  name: Text;
  rest: Text;
  points: Text;
  chain: Text;
  /** Scale that keeps it within its hand's cells, overshoot included. */
  fit: number;
  /** Middle of the hand, in cells, so the words rise with their tiles. */
  row: number;
  age: number;
  ticks: number;
}

const DISSOLVE_TICKS = 16;
const CRASH_MS = 700;
const SHAKE_MS = 260;
const SQUASH_MS = 120;
const BUMP_MS = 220;
const POP_MS = 190;
/** A glint crosses the settled stack this often, and takes this long. */
const GLINT_EVERY_MS = 7000;
const GLINT_MS = 900;
/** How far past full size a label swells as it pops in. */
const OVERSHOOT = 1.1;
/** Points color by hand strength, 1 to 3. */
const GOLD = [0xffe08a, 0xffcb47, 0xffb224] as const;
const SHADE = [0x04202f, 0x06283a, 0x2a1530] as const;
const INK = 0x071a33;

/** Ease out past the target and settle back. */
function backOut(t: number): number {
  const u = t - 1;
  return 1 + u * u * (2.70158 * u + 1.70158);
}

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));

export type EffectName = 'clear' | 'crash' | 'break' | 'thaw' | 'untangle';

export interface EffectOptions {
  /** Board cells the effect starts from. */
  cells?: readonly Position[];
  /** 1 (small hand) to 3 (biggest hands), for 'clear'. */
  strength?: number;
}

/** Fields of events the core may add; all optional. */
interface LooseEvent {
  type: string;
  cells?: Position[];
  ids?: number[];
  col?: number;
  row?: number;
}

export async function createScene(host: HTMLElement, columns: number, rows: number) {
  const app = new Application();
  /** 0 draws everything; 1 holds the scenery still; 2 also draws fewer pixels. */
  let tier = 0;
  const ratio = () => Math.min(window.devicePixelRatio || 1, tier === 2 ? 1.25 : 2);
  await app.init({
    preference: 'webgl',
    // Smooths the few drawn edges. Dense screens do not need it, and on phones it
    // costs about a third of each frame.
    antialias: ratio() < 2,
    autoDensity: true,
    resolution: ratio(),
    background: SEA.deep,
    width: Math.max(1, window.innerWidth),
    height: Math.max(1, window.innerHeight),
    autoStart: false,
  });
  // The canvas covers the whole window, behind the interface; the board is drawn where its host sits.
  app.canvas.style.pointerEvents = 'none';
  app.canvas.style.zIndex = '-1';
  host.append(app.canvas);
  // A phone may take the graphics context away while the game is in the background. When it comes back
  // some pictures stay black unless they are made again, which the next resize() does.
  app.canvas.addEventListener('webglcontextrestored', () => {
    app.renderer.resetState();
  });

  const scenery = new Container();
  const world = new Container();
  const backdrop = new Sprite(Texture.EMPTY);
  // One warning light per column, so the eye goes to the stacks that are about to reach the top.
  const dangerArt = dangerTexture();
  const warnings = new Container();
  const columnWarnings = Array.from({ length: columns }, () => {
    const sprite = new Sprite(dangerArt);
    sprite.tint = SEA.danger;
    warnings.addChild(sprite);
    return sprite;
  });
  const effects = createEffects();
  const tileLayer = new Container();
  tileLayer.sortableChildren = true;
  const water = new Container();
  const waterBody = new Sprite(Texture.EMPTY);
  const foamBack = new Sprite(Texture.EMPTY);
  const foamFront = new Sprite(Texture.EMPTY);
  const bubbleLayer = new Container();
  water.addChild(waterBody, bubbleLayer, foamBack, foamFront);
  const crashBack = new Sprite(Texture.EMPTY);
  const crashFront = new Sprite(Texture.EMPTY);
  const glowLayer = new Container();
  glowLayer.blendMode = 'add';
  const cursorSprite = new Sprite(Texture.EMPTY);
  cursorSprite.anchor.set(0.5);
  const pill = (soft: boolean) =>
    new NineSliceSprite({
      texture: pillTexture(soft),
      leftWidth: PILL_END,
      rightWidth: PILL_END,
      topHeight: 0,
      bottomHeight: 0,
    });
  const meter = new Container();
  const meterTrack = pill(false);
  const meterGlow = pill(true);
  const meterFill = pill(false);
  meterTrack.tint = 0x041a26;
  meterGlow.tint = meterFill.tint = 0xff6a4d;
  meterGlow.blendMode = 'add';
  meter.addChild(meterTrack, meterGlow, meterFill);
  const labelLayer = new Container();
  const boardMask = new Graphics();
  const masked = new Container();
  masked.addChild(warnings, tileLayer, water, crashBack, crashFront, glowLayer, effects.layer, effects.lightLayer);
  masked.mask = boardMask;
  /** Two tiles worth swapping, pointed out when the player is stuck. */
  let hint: readonly Position[] | null = null;
  const hintArt = rimTexture();
  const hintGlows = [new Sprite(hintArt), new Sprite(hintArt)];
  for (const sprite of hintGlows) {
    sprite.anchor.set(0.5);
    sprite.visible = false;
  }
  world.addChild(backdrop, boardMask, masked, ...hintGlows, cursorSprite, meter, labelLayer);
  app.stage.addChild(scenery, world);

  const veilRoot = host.parentElement;
  const motion = createMotion();
  const textures = new Map<string, Texture>();
  const rimArt = rimTexture();
  const chargeArt = chargeTexture();
  const glintArt = glintTexture();
  const shadeArt = shadeTexture();

  let layout: Layout = computeLayout(1, 1, columns, rows);
  let resolution = 0;
  let cssWidth = 0;
  let cssHeight = 0;
  let screenWidth = 0;
  let screenHeight = 0;
  let hostX = 0;
  let hostY = 0;
  let theme: ThemeName = 'low-tide';
  let layers: { layer: Layer; sprite: Sprite }[] = [];
  const ambient = createAmbient();

  const motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
  let reducedChoice: boolean | null = null;
  let plainTiles = false;
  let glass: GlassId = 'shore';
  const rankColor = (rank: number) => parseInt(GLASS[glass][rank]?.fill.slice(1) ?? 'ffffff', 16);
  let reduced = motionQuery.matches;
  motionQuery.addEventListener('change', () => (reduced = reducedChoice ?? motionQuery.matches));

  // Effect timers, in milliseconds left.
  let slowFade = 0;
  let crashLeft = 0;
  let shakeLeft = 0;
  let flashLeft = 0;
  /** How long the game has been over. */
  let overFor = 0;
  let lastTime: number | null = null;
  let foamPhase = 0;
  /** Strength of the hand each locked tile belongs to, and where tiles last were. */
  const strengths = new Map<number, number>();
  const lastCells = new Map<number, Position & { rank: number }>();

  /** Time since a tile landed, and its place along the hand it is locked in (0 to 1). */
  const landed = new Map<number, number>();
  /** Tiles shoving against a way that is shut: which way, and for how long so far. */
  const bumps = new Map<number, { dir: -1 | 1; age: number }>();
  const order = new Map<number, number>();
  let glintClock = GLINT_MS;
  /** Where the cursor is drawn, in cells; it glides after the real one. */
  const glide = { col: 0, row: 0, shown: false };

  // Sprites are pooled: they are created once and then only retargeted.
  const pool: { tile: Sprite; glow: Sprite; charge: Sprite }[] = [];
  for (let i = 0; i < columns * (rows + 1); i++) {
    const tile = new Sprite(Texture.EMPTY);
    const glow = new Sprite(rimArt);
    const charge = new Sprite(chargeArt);
    tile.anchor.set(0.5);
    glow.anchor.set(0.5);
    charge.anchor.set(0.5);
    tile.visible = glow.visible = charge.visible = false;
    tileLayer.addChild(tile);
    glowLayer.addChild(glow, charge);
    pool.push({ tile, glow, charge });
  }
  // Small bubbles rising through the preview row.
  const bubbles = Array.from({ length: 9 }, () => {
    const sprite = new Sprite(Texture.EMPTY);
    sprite.anchor.set(0.5);
    bubbleLayer.addChild(sprite);
    return sprite;
  });
  const bubbleArt = (() => {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 24;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.strokeStyle = 'rgba(230,255,252,0.9)';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(12, 12, 9, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(7, 7, 4, 4);
    }
    return Texture.from(canvas);
  })();
  for (const sprite of bubbles) sprite.texture = bubbleArt;
  const labels: Label[] = [];
  const position = { col: 0, row: 0 };
  const tally = createTally();
  const callout = createCallout(shadeArt, words);
  world.addChild(callout.edge, callout.box);

  function tileTexture(rank: number, suit: number, coat?: string): Texture {
    const key = `${rank}.${suit}.${coat ?? ''}`;
    let texture = textures.get(key);
    if (!texture) {
      const canvas = document.createElement('canvas');
      drawTile(canvas, rank, suit, Math.ceil(layout.cell * resolution), coat, plainTiles, glass);
      textures.set(key, (texture = Texture.from(canvas)));
    }
    return texture;
  }

  function buildTextures() {
    for (const texture of textures.values()) texture.destroy(true);
    textures.clear();
    for (let rank = 0; rank < RANK_STYLES.length; rank++) {
      for (let suit = 0; suit < 4; suit++) tileTexture(rank, suit);
    }
  }

  function buildScenery() {
    for (const { sprite } of layers) sprite.destroy({ texture: true, textureSource: true });
    scenery.removeChildren();
    const scale = Math.min(resolution, 1.5);
    const painted = paintTheme(theme, screenWidth, screenHeight, scale);
    // A still picture is one layer, so each pixel behind the board is blended once.
    layers = (tier > 0 ? [flatten(painted, screenWidth, screenHeight, scale)] : painted).map((layer) => {
      const sprite = new Sprite(Texture.from(layer.canvas));
      sprite.scale.set(1 / scale);
      sprite.position.set(-PAD, layer.y);
      scenery.addChild(sprite);
      return { layer, sprite };
    });
    if (tier > 0) {
      ambient.clear();
      return;
    }
    ambient.build(theme, screenWidth, screenHeight);
    // Behind everything but the sky, and over everything.
    scenery.addChildAt(ambient.back, 1);
    scenery.addChild(ambient.layer);
  }

  function drawStatic() {
    const { cell, x, y, width, height, waterline } = layout;
    for (const sprite of [backdrop, waterBody, foamBack, foamFront, crashBack, crashFront, cursorSprite]) {
      if (sprite.texture !== Texture.EMPTY) sprite.texture.destroy(true);
    }
    const board = boardTexture(cell, columns, height / cell, resolution);
    backdrop.texture = board.texture;
    backdrop.scale.set(1 / resolution);
    backdrop.position.set(x - board.margin, y - board.margin);
    boardMask
      .clear()
      .roundRect(x - INSET, y - INSET, width + INSET * 2, height + INSET * 2, boardRadius(cell))
      .fill(0xffffff);

    const depth = y + height + INSET - waterline;
    waterBody.texture = waterTexture(depth, resolution);
    waterBody.position.set(x - INSET, waterline);
    waterBody.setSize(width + INSET * 2, depth);
    const wide = width + cell * 4;
    foamBack.texture = foamTexture(wide, cell * 0.45, 5, cell * 1.3, 0.45, resolution);
    foamFront.texture = foamTexture(wide, cell * 0.45, 3.5, cell * 0.9, 1, resolution);
    crashBack.texture = surfTexture(wide, cell * 5, cell * 0.55, cell * 2.2, 1, resolution);
    crashFront.texture = surfTexture(wide, cell * 2.2, cell * 0.4, cell * 1.7, 0.55, resolution);
    for (const sprite of [foamBack, foamFront, crashBack, crashFront]) {
      sprite.scale.set(1 / resolution);
    }
    crashBack.visible = crashFront.visible = false;
    cursorSprite.texture = cursorTexture(cell, resolution);

    columnWarnings.forEach((sprite, col) => {
      sprite.position.set(x + col * cell, y - INSET);
      sprite.setSize(cell, cell * 4.5);
    });
  }

  /** Fits the canvas to the window and the board to the host; cheap to call every frame. True if anything changed. */
  function resize(): boolean {
    const box = host.getBoundingClientRect();
    const width = Math.max(1, Math.round(box.width));
    const height = Math.max(1, Math.round(box.height));
    const fullWidth = Math.max(1, window.innerWidth);
    const fullHeight = Math.max(1, window.innerHeight);
    const rescaled = ratio() !== resolution;
    const screenChanged = rescaled || fullWidth !== screenWidth || fullHeight !== screenHeight;
    const moved = box.left !== hostX || box.top !== hostY;
    const sized = width !== cssWidth || height !== cssHeight;
    if (!screenChanged && !moved && !sized) return false;
    cssWidth = width;
    cssHeight = height;
    screenWidth = fullWidth;
    screenHeight = fullHeight;
    hostX = box.left;
    hostY = box.top;
    resolution = ratio();
    if (screenChanged) {
      app.renderer.resize(fullWidth, fullHeight, resolution);
      buildScenery();
    }
    app.canvas.style.left = `${-hostX}px`;
    app.canvas.style.top = `${-hostY}px`;
    app.canvas.style.width = `${fullWidth}px`;
    app.canvas.style.height = `${fullHeight}px`;
    const next = computeLayout(width, height, columns, rows);
    const rebuild = rescaled || next.cell !== layout.cell;
    const redraw = rebuild || next.x !== layout.x || next.y !== layout.y;
    layout = next;
    if (redraw) callout.clear();
    if (rebuild) {
      buildTextures();
      effects.clear();
    }
    if (redraw) drawStatic();
    return true;
  }
  resize();

  const cellX = (col: number) => layout.x + (col + 0.5) * layout.cell;
  const cellY = (row: number, offset = motion.offset(1)) => layout.waterline - (row + offset + 0.5) * layout.cell;

  /** Loose pieces thrown from cells: shards of the tiles' colors, or one color for all. */
  function burst(cells: readonly Position[], kind: 'shard' | 'leaf', tint: number | null, count: number) {
    const { cell } = layout;
    if (reduced) {
      flashLeft = 220;
      return;
    }
    cells.forEach((c, n) => {
      const color = tint ?? shardColor(c);
      for (let i = 0; i < count; i++) {
        const angle = ((i + Math.random() * 0.8) / count) * Math.PI * 2;
        const speed = cell * (1.4 + Math.random() * 2.6);
        effects.spawn({
          kind,
          x: cellX(c.col) + Math.cos(angle) * cell * 0.2,
          y: cellY(c.row) + Math.sin(angle) * cell * 0.2,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed - cell * 1.8,
          gravity: cell * 9,
          from: cell * (0.28 + Math.random() * 0.24),
          to: cell * 0.16,
          life: 0.45 + Math.random() * 0.3,
          delay: n * 0.02,
          tint: color,
        });
      }
    });
  }

  /** The color of the tile last seen in a cell, lifted so dark ranks still shine on the water. */
  function shardColor(at: Position): number {
    for (const last of lastCells.values()) {
      if (last.col === at.col && last.row === at.row) return mix(rankColor(last.rank), 0xffffff, 0.18);
    }
    return 0xbdf0e4;
  }

  function sparkle(x: number, y: number, spread: number, delay: number, tint: number) {
    const { cell } = layout;
    effects.spawn({
      kind: 'spark',
      x: x + (Math.random() - 0.5) * spread,
      y: y + (Math.random() - 0.5) * spread,
      vy: -cell * Math.random() * 0.6,
      from: cell * (0.3 + Math.random() * 0.35),
      life: 0.35 + Math.random() * 0.35,
      delay: delay + Math.random() * 0.15,
      tint,
    });
  }

  function bubble(x: number, y: number, delay: number) {
    const { cell } = layout;
    effects.spawn({
      kind: 'bubble',
      x: x + (Math.random() - 0.5) * cell * 0.8,
      y: y + (Math.random() - 0.5) * cell * 0.4,
      vy: -cell * (1 + Math.random() * 1.6),
      from: cell * (0.08 + Math.random() * 0.1),
      to: cell * (0.16 + Math.random() * 0.1),
      life: 0.6 + Math.random() * 0.4,
      delay,
    });
  }

  /** A cleared hand bursts: light in each cell, its glass, sparkles, and a ring of water light. */
  function wave(cells: readonly Position[], strength: number) {
    if (cells.length === 0) return;
    const { cell } = layout;
    const col = cells.reduce((sum, c) => sum + c.col, 0) / cells.length;
    const row = cells.reduce((sum, c) => sum + c.row, 0) / cells.length;
    const reach = cell * (cells.length * 0.45 + strength);
    const rings = reduced || strength < 3 ? 1 : 2;
    for (let i = 0; i < rings; i++) {
      effects.spawn({
        kind: 'ring',
        x: cellX(col),
        y: cellY(row),
        from: reduced ? reach * 0.8 : cell,
        to: reduced ? reach * 0.8 : reach * (1 + i * 0.35),
        life: 0.4 + strength * 0.08,
        delay: i * 0.12,
        tint: i ? 0xffe2a0 : 0xa8fff0,
      });
    }
    cells.forEach((c, n) => {
      const x = cellX(c.col);
      const y = cellY(c.row);
      const color = mix(shardColor(c), 0xffffff, 0.35);
      const size = cell * (1.5 + strength * 0.25);
      effects.spawn({
        kind: 'bloom',
        x,
        y,
        from: reduced ? size : cell,
        to: reduced ? size : size * 1.3,
        life: 0.4,
        delay: reduced ? 0 : n * 0.02,
        tint: color,
      });
      if (reduced) return;
      for (let i = 0; i < strength; i++) sparkle(x, y, cell * 1.3, n * 0.02, i % 2 ? color : 0xfff6d0);
      if (n % 2 === 0) bubble(x, y, n * 0.03);
      // The biggest hands send a column of bubbles up from the middle.
      if (strength >= 3 && n === cells.length >> 1) for (let i = 0; i < 14; i++) bubble(x, y + cell * 0.3, i * 0.045);
    });
    burst(cells, 'shard', null, 3 + strength * 2);
    if (strength >= 3 && !reduced) shakeLeft = SHAKE_MS;
  }

  /** Nine-slice ends keep their shape when the whole sprite is scaled to its height. */
  function stretch(part: NineSliceSprite, x: number, y: number, width: number, height: number) {
    const scale = height / 32;
    part.position.set(x, y);
    part.scale.set(scale);
    part.width = width / scale;
    part.height = 32;
  }

  // Reused, so the spray allocates nothing per frame.
  const drop: Spawn = { kind: 'bubble', x: 0, y: 0, from: 0, life: 0 };

  /** Drops flung off the crest of the crash wave. */
  function spray(crest: number) {
    const { cell, x, width } = layout;
    for (let i = 0; i < 3; i++) {
      drop.kind = i === 0 ? 'spark' : 'bubble';
      drop.x = x + Math.random() * width;
      drop.y = crest + Math.random() * cell * 0.3;
      drop.vx = (Math.random() - 0.5) * cell * 3;
      drop.vy = -cell * (2 + Math.random() * 4);
      drop.gravity = cell * 10;
      drop.from = cell * (i === 0 ? 0.4 : 0.1 + Math.random() * 0.14);
      drop.to = cell * 0.08;
      drop.life = 0.3 + Math.random() * 0.25;
      effects.spawn(drop);
    }
  }

  /** Bursts of light across the top of the board, one after another, for the rare moments. */
  function fireworks(bursts: number) {
    if (reduced) return;
    const { cell, x, y, width } = layout;
    const tints = [0xffe08a, 0xff8fb0, 0xa8fff0];
    for (let n = 0; n < bursts; n++) {
      const cx = x + width * (0.15 + ((n * 0.618) % 1) * 0.7);
      const cy = y + cell * (1 + ((n * 0.382) % 1) * 3);
      const tint = tints[n % tints.length]!;
      effects.spawn({ kind: 'ring', x: cx, y: cy, from: cell * 0.4, to: cell * 2.4, life: 0.5, delay: n * 0.16, tint });
      for (let i = 0; i < 7; i++) sparkle(cx, cy, cell * 1.8, n * 0.16, tint);
    }
  }

  function playEffect(name: string, options: EffectOptions = {}) {
    const cells = options.cells ?? [];
    if (name === 'clear') wave(cells, Math.max(1, Math.min(3, options.strength ?? 1)));
    else if (name === 'crash') {
      crashLeft = CRASH_MS;
      if (!reduced) shakeLeft = SHAKE_MS;
    } else if (name === 'break') {
      burst(cells, 'shard', null, 7);
      if (cells.length === 0) flashLeft = 220;
    } else if (name === 'thaw') burst(cells, 'shard', 0xcfeeff, 6);
    else if (name === 'untangle') burst(cells, 'leaf', 0xffffff, 4);
  }

  function words(color: number): Text {
    const text = new Text({
      text: '',
      style: {
        fontFamily: 'system-ui, sans-serif',
        fontWeight: '900',
        fontSize: 16,
        fill: color,
        stroke: { color: INK, width: 4, join: 'round' },
        dropShadow: { color: INK, alpha: 0.8, blur: 3, distance: 2, angle: Math.PI / 2 },
        padding: 4,
      },
    });
    text.anchor.set(0.5);
    return text;
  }

  function createLabel(): Label {
    const box = new Container();
    const shade = new Sprite(shadeArt);
    shade.anchor.set(0.5);
    const name = words(0xffffff);
    const rest = words(0xffffff);
    const points = words(GOLD[0]);
    const chain = words(0xff8f66);
    box.addChild(shade, name, rest, points, chain);
    labelLayer.addChild(box);
    return { box, shade, name, rest, points, chain, fit: 1, row: 0, age: 0, ticks: 0 };
  }

  function addLabel(hand: MatchedHand, chain: number, lockTicks: number, strength: number) {
    const { cell, x } = layout;
    let label = labels.find((l) => l.ticks <= 0);
    if (!label) labels.push((label = createLabel()));
    const cols = hand.cells.map((c) => c.col);
    const cellRows = hand.cells.map((c) => c.row);
    const wide = Math.max(...cols) - Math.min(...cols) + 1;
    const tall = Math.max(...cellRows) - Math.min(...cellRows) + 1;
    const name = handName(hand);
    // Vertical hands are one tile wide, so stack the words to stay inside them.
    const space = wide === 1 ? name.indexOf(' ') : -1;
    const lines: [Text, string, number][] = [
      [label.name, space < 0 ? name : name.slice(0, space), 0.34],
      [label.rest, space < 0 ? '' : name.slice(space + 1), 0.27],
      [label.points, `+${hand.points}`, 0.42],
      [label.chain, chain > 1 && hand.multiplier > 1 ? `chain ×${chain}` : '', 0.36],
    ];
    label.points.style.fill = GOLD[strength - 1] ?? GOLD[0];
    // A wide hand is only one cell tall, so its points and chain share a line.
    const beside = wide >= 3 && lines[3]![1] !== '';
    let height = 0;
    let across = 0;
    for (const [text, value, size] of lines) {
      text.visible = value !== '';
      text.position.set(0, 0);
      if (!text.visible) continue;
      const font = Math.max(11, Math.round(cell * size * (1 + (strength - 1) * 0.08)));
      text.style.fontSize = font;
      text.text = value;
      if (beside && text === label.chain) {
        // The text's own width includes room for the shadow.
        const points = label.points.width - 8;
        const chained = text.width - 8;
        text.position.set((points + 6) / 2, label.points.position.y);
        label.points.position.x = -(chained + 6) / 2;
        across = Math.max(across, points + chained + 6);
        continue;
      }
      text.position.y = height + font * 0.54;
      height += font * 1.08;
      across = Math.max(across, text.width - 8);
    }
    for (const [text] of lines) text.position.y -= height / 2;
    label.fit = Math.min(1.15, (wide * cell) / (across * OVERSHOOT), (tall * cell) / (height * OVERSHOOT));
    label.shade.tint = SHADE[strength - 1] ?? SHADE[0];
    label.shade.alpha = 0.72;
    label.shade.setSize(across * 1.35, height * 1.3);
    label.row = (Math.min(...cellRows) + Math.max(...cellRows)) / 2;
    // Placed on the next draw.
    label.box.position.x = x + ((Math.min(...cols) + Math.max(...cols) + 1) / 2) * cell;
    label.box.scale.set(reduced ? label.fit : label.fit * 0.4);
    label.box.alpha = 1;
    label.age = 0;
    label.ticks = lockTicks;
    label.box.visible = true;
  }

  function clearLabels() {
    for (const label of labels) {
      label.ticks = 0;
      label.box.visible = false;
    }
  }

  function eventCells(event: LooseEvent): Position[] {
    if (event.cells) return event.cells;
    if (event.ids) return event.ids.flatMap((id) => lastCells.get(id) ?? []);
    return event.col === undefined || event.row === undefined ? [] : [{ col: event.col, row: event.row }];
  }

  function remember(state: GameState) {
    lastCells.clear();
    state.board.forEach((tile, i) => {
      if (tile) lastCells.set(tile.id, { col: i % columns, row: Math.floor(i / columns), rank: tile.rank });
    });
  }

  function reactTo(event: GameEvent, lockTicks: number) {
    if (event.type === 'matched') {
      for (const hand of event.hands) {
        const base = hand.points / Math.max(1, hand.multiplier);
        const strength = Math.min(3, (base >= 1500 ? 3 : base >= 400 ? 2 : 1) + (event.chain > 2 ? 1 : 0));
        addLabel(hand, event.chain, lockTicks, strength);
        if (hand.type === 'royalFlush') fireworks(7);
        else if (hand.type === 'straight') fireworks(3);
        hand.ids.forEach((id, i) => {
          strengths.set(id, Math.max(strength, strengths.get(id) ?? 0));
          order.set(id, hand.ids.length > 1 ? i / (hand.ids.length - 1) : 0);
        });
      }
      return;
    }
    if (event.type === 'cleared') {
      const strength = Math.max(1, ...event.ids.map((id) => strengths.get(id) ?? 1));
      for (const id of event.ids) {
        strengths.delete(id);
        order.delete(id);
      }
      playEffect('clear', { cells: event.cells, strength });
      return;
    }
    if (event.type === 'landed') {
      if (!reduced) landed.set(event.id, 0);
      return;
    }
    // Events the core may add later, matched by name.
    const loose = event as unknown as LooseEvent;
    const effect = { broken: 'break', crashed: 'crash', thawed: 'thaw', untangled: 'untangle' }[loose.type];
    if (effect) playEffect(effect, { cells: eventCells(loose) });
  }

  return {
    canvas: app.canvas,
    resize,
    playEffect,

    /** A moment that is not on the board itself, such as passing your best. */
    setHint(cells: readonly Position[] | null) {
      hint = cells;
    },

    get announcing() {
      return callout.busy;
    },

    celebrate(banner: Banner) {
      callout.show(banner, layout);
      fireworks(4);
    },

    /** A move that could not be made: the tile leans that way and springs back. */
    bump(id: number, dir: -1 | 1) {
      bumps.set(id, { dir, age: 0 });
    },

    /** 'low-tide' | 'kelp-market' | 'storm-drain' | 'ice-shelf'; unknown names fall back to Low Tide. */
    setTheme(name: string) {
      const next = themeName(name);
      if (next === theme) return;
      theme = next;
      buildScenery();
    },

    /** Overrides the system's reduced-motion preference; null follows it again. */
    setReducedMotion(value: boolean | null) {
      reducedChoice = value;
      reduced = value ?? motionQuery.matches;
    },

    /** Which colors of glass the tiles are cut from. */
    setGlass(next: GlassId) {
      if (next === glass) return;
      glass = next;
      // Sprites are retargeted on the next draw.
      buildTextures();
    },

    /** See `tier`. The next resize() rebuilds what changed. */
    setQuality(next: 0 | 1 | 2) {
      if (next === tier) return;
      tier = next;
      resolution = 0;
    },

    /** Flat tiles with larger glyphs. */
    setHighContrast(value: boolean) {
      if (value === plainTiles) return;
      plainTiles = value;
      // Sprites are retargeted on the next draw.
      buildTextures();
    },

    reset(state: GameState) {
      hint = null;
      motion.reset(state);
      clearLabels();
      callout.clear();
      tally.reset();
      effects.clear();
      strengths.clear();
      order.clear();
      landed.clear();
      bumps.clear();
      glide.shown = false;
      glintClock = GLINT_MS;
      slowFade = crashLeft = shakeLeft = flashLeft = overFor = 0;
      remember(state);
    },

    /** Call after every game tick. Returns what was just called out on the board, if anything. */
    sync(state: GameState, events: readonly GameEvent[]) {
      motion.sync(state, events);
      // A label lives no longer than its locked tiles, so it never hides movable ones.
      for (const label of labels) if (label.ticks > 0 && --label.ticks === 0) label.box.visible = false;
      // A new row lifts everything, the drawn cursor too.
      if (events.some((e) => e.type === 'rowAdded')) {
        glide.row++;
        for (const label of labels) label.row++;
      }
      for (const event of events) reactTo(event, state.config.lockTicks);
      const { mode, timeLimit } = state.config;
      // In Endless a level that brings a new place is already announced by name.
      const news = events.filter(
        (e) => !(e.type === 'levelUp' && mode === 'endless' && themeForLevel(e.level).firstLevel === e.level),
      );
      const banner = tally.read(news, state.chain) ?? (mode === 'sprint' ? timeBanner(timeLimit - state.tick) : null);
      if (banner) callout.show(banner, layout);
      if (!reduced && events.some((e) => e.type === 'gameOver')) shakeLeft = SHAKE_MS * 2;
      remember(state);
      return banner;
    },

    geometry(alpha: number): BoardGeometry {
      return { x: layout.x, waterline: layout.waterline, cell: layout.cell, offset: motion.offset(alpha) };
    },

    draw(state: GameState, alpha: number, cursor: Position | null, time: number) {
      const { cell, x, waterline, width } = layout;
      const { lockTicks, dangerTicks } = state.config;
      const offset = motion.offset(alpha);
      const centreX = (col: number) => x + (col + 0.5) * cell;
      const centreY = (row: number) => waterline - (row + offset + 0.5) * cell;
      const elapsed = lastTime === null ? 0 : Math.max(0, Math.min(50, time - lastTime));
      lastTime = time;
      crashLeft = Math.max(0, crashLeft - elapsed);
      shakeLeft = Math.max(0, shakeLeft - elapsed);
      flashLeft = Math.max(0, flashLeft - elapsed);
      overFor = state.finished === 'tide' ? overFor + elapsed : 0;
      // From the game state, so a pause holds the slow tide.
      slowFade += ((state.slow > 0 ? 1 : 0) - slowFade) * Math.min(1, elapsed / 200);
      let used = 0;

      glintClock = (glintClock + elapsed) % GLINT_EVERY_MS;
      // The diagonal the glint has reached; off the board for most of the time.
      const glintAt = reduced || plainTiles || glintClock > GLINT_MS ? -9 : (glintClock / GLINT_MS) * (columns + rows + 4) - 2;

      // How near each column is to the top: 0 is clear of the last three rows, 3 is in the top one.
      const nearTop = columnWarnings.map((_, col) => {
        for (let row = rows - 1; row >= rows - 3; row--) {
          if (state.board[row * columns + col]) return row - (rows - 4);
        }
        return 0;
      });

      for (let i = 0; i < state.board.length; i++) {
        const tile = state.board[i];
        if (!tile || !motion.position(tile.id, alpha, position)) continue;
        const sprites = pool[used++];
        if (!sprites) break;
        const { tile: sprite, glow, charge } = sprites;
        sprite.texture = tileTexture(tile.rank, tile.suit, (tile as { coat?: string }).coat);
        const px = centreX(position.col);
        let py = centreY(position.row);
        let sx = 1;
        let sy = 1;
        let opacity = 1;
        glow.visible = charge.visible = false;
        if (tile.phase === 'lock') {
          const left = tile.timer - alpha;
          const dissolve = clamp01(left / DISSOLVE_TICKS);
          // Starts a little later along the hand; all finish together.
          const late = reduced ? 0 : (order.get(tile.id) ?? 0) * 0.12;
          const u = clamp01((1 - left / lockTicks - late) / (1 - late));
          const gone = 1 - DISSOLVE_TICKS / lockTicks;
          const d = clamp01((u - gone) / (1 - gone));
          const heat = clamp01(u / gone);
          if (!reduced) {
            sx = sy = (1 + 0.1 * backOut(clamp01(u * 4)) + 0.03 * heat * heat) * (1 - 0.45 * d * d);
          }
          opacity = reduced ? dissolve : 1 - d * d;
          const light = mix(rankColor(tile.rank), 0xffffff, 0.45);
          glow.visible = charge.visible = true;
          glow.texture = rimArt;
          glow.position.set(px, py);
          glow.setSize((cell * sx) / SLAB);
          glow.tint = light;
          glow.alpha = clamp01(u * 6) * (0.6 + 0.4 * heat) * (1 - d * d * d);
          charge.position.set(px, py);
          charge.setSize((cell * 0.94 * sx) / SLAB);
          charge.tint = light;
          charge.alpha = (reduced ? 0.12 : 0.04 + 0.22 * heat * heat) * (1 - d * d);
        } else if (tile.phase === 'move' && !reduced) {
          const done = clamp01(1 - (tile.timer - alpha) / state.config.moveTicks);
          sx = sy = 1 + 0.09 * Math.sin(Math.PI * done);
        } else if (tile.phase === 'settled') {
          const near = 1 - Math.abs(position.col - position.row + rows - glintAt) / 2.5;
          if (near > 0) {
            glow.visible = true;
            glow.texture = glintArt;
            glow.position.set(px, py);
            glow.setSize(cell / SLAB);
            glow.tint = 0xffffff;
            glow.alpha = 0.5 * near;
          }
        }
        let since = landed.get(tile.id);
        if (since !== undefined) {
          since += elapsed;
          if (since >= SQUASH_MS || reduced) landed.delete(tile.id);
          else {
            landed.set(tile.id, since);
            const t = since / SQUASH_MS;
            // Flattens, springs a touch tall and settles, keeping its area and its footing.
            sy *= 1 - 0.18 * Math.sin(t * Math.PI * 2) * (1 - t);
            sx /= sy;
            py += (cell * (1 - sy)) / 2;
          }
        }
        // A stack near the top fidgets, more the nearer it is.
        const near = nearTop[i % columns] ?? 0;
        if (near > 0 && tile.phase === 'settled' && !reduced) {
          py -= Math.abs(Math.sin(time / (150 - near * 25) + (i % columns))) * cell * 0.03 * near;
        }
        let shove = 0;
        const bump = bumps.get(tile.id);
        if (bump) {
          bump.age += elapsed;
          if (bump.age >= BUMP_MS) bumps.delete(tile.id);
          else {
            const t = bump.age / BUMP_MS;
            // Still shown with reduced motion, as a single small lean.
            shove = bump.dir * cell * (reduced ? 0.06 : 0.16 * Math.abs(Math.sin(t * Math.PI * 2)) * (1 - t * 0.6));
          }
        }
        sprite.position.set(px + shove, py);
        sprite.setSize(cell * sx, cell * sy);
        sprite.alpha = opacity;
        // The stack that is in the top row, and about to lose the game, flushes red.
        // A lost board goes under, a row at a time from the bottom.
        const drowned = reduced ? Number(overFor > 0) : clamp01((overFor - position.row * 55) / 220);
        sprite.tint =
          drowned > 0
            ? mix(0xffffff, 0x4d7f99, drowned)
            : near === 3 && state.danger !== null && tile.phase !== 'lock'
              ? mix(0xffffff, 0xff7a66, reduced ? 0.6 : 0.45 + 0.45 * Math.sin(time / 140))
              : 0xffffff;
        // Lifted tiles pass over their neighbors.
        sprite.zIndex = tile.phase === 'lock' || tile.phase === 'move' ? 1 : 0;
        sprite.visible = true;
      }
      // Without a tide there is no preview row.
      for (let col = 0; col < state.nextRow.length; col++) {
        const card = state.nextRow[col];
        const sprites = pool[used++];
        if (!card || !sprites) continue;
        sprites.tile.texture = tileTexture(card.rank, card.suit, (card as { coat?: string }).coat);
        sprites.tile.position.set(centreX(col), centreY(-1));
        sprites.tile.setSize(cell);
        // Under water: cooler and a little faded.
        sprites.tile.tint = 0xb4dde8;
        sprites.tile.alpha = 0.84;
        sprites.tile.zIndex = 0;
        sprites.tile.visible = true;
        sprites.glow.visible = sprites.charge.visible = false;
      }
      for (; used < pool.length; used++) {
        const sprites = pool[used] as (typeof pool)[number];
        sprites.tile.visible = sprites.glow.visible = sprites.charge.visible = false;
      }

      cursorSprite.visible = cursor !== null;
      if (cursor) {
        const k = reduced || !glide.shown ? 1 : 1 - Math.exp(-elapsed / 22);
        glide.col += (cursor.col - glide.col) * k;
        glide.row += (cursor.row - glide.row) * k;
        const breath = reduced ? 0.5 : 0.5 + 0.5 * Math.sin((time / 1000) * Math.PI * 2);
        cursorSprite.position.set(centreX(glide.col), centreY(glide.row));
        cursorSprite.setSize(cell * 2 * (0.985 + 0.045 * breath));
        cursorSprite.alpha = 0.88 + 0.12 * breath;
      }
      glide.shown = cursor !== null;

      hintGlows.forEach((sprite, i) => {
        const at = hint?.[i];
        sprite.visible = !!at;
        if (!at) return;
        sprite.position.set(centreX(at.col), centreY(at.row));
        sprite.setSize(cell / SLAB);
        // A slow breath; steady with reduced motion.
        sprite.alpha = reduced ? 1 : 0.8 + 0.2 * Math.sin(time / 190);
      });
      for (const label of labels) {
        if (label.ticks <= 0) continue;
        label.age += elapsed;
        label.box.position.y = centreY(label.row);
        label.box.scale.set(reduced ? label.fit : label.fit * (0.4 + 0.6 * backOut(clamp01(label.age / POP_MS))));
        label.box.alpha = Math.min(1, label.ticks / 6);
      }

      const danger = state.danger !== null;
      // A slow swell of light, about once a second.
      const pulse = reduced ? 0.5 : 0.5 + 0.5 * Math.sin((time / 1000) * Math.PI * 2 * 1.1);
      columnWarnings.forEach((sprite, col) => {
        const near = nearTop[col] ?? 0;
        sprite.visible = near > 0;
        sprite.alpha = danger && near === 3 ? 0.75 + 0.25 * pulse : 0.35 + 0.2 * near;
      });
      meter.visible = state.danger !== null;
      if (state.danger !== null) {
        const long = Math.max(8, width * (state.danger / dangerTicks));
        stretch(meterTrack, x - 1, layout.y - 7, width + 2, 8);
        stretch(meterFill, x, layout.y - 6, long, 6);
        stretch(meterGlow, x - 6, layout.y - 13, long + 12, 20);
        meterGlow.alpha = 0.45 + 0.4 * pulse;
      }

      // The tide line: two strips of foam sliding past each other, slower when the tide is slowed.
      if (!reduced) foamPhase += (elapsed / 1000) * (1 - slowFade * 0.75);
      const roll = (period: number, speed: number) => (((foamPhase * speed) % period) + period) % period;
      const bob = reduced ? 0 : Math.sin(foamPhase * 1.7) * 1.5;
      foamBack.position.set(x - cell * 2.6 + roll(cell * 1.3, cell * 0.22), waterline - 6 - bob);
      foamFront.position.set(x - roll(cell * 0.9, cell * 0.3) - cell * 0.5, waterline - 3 + bob);
      for (let i = 0; i < bubbles.length; i++) {
        const sprite = bubbles[i]!;
        const t = (foamPhase * (0.16 + (i % 3) * 0.05) + i * 0.37) % 1;
        sprite.position.set(
          x + (((i * 0.618) % 1) * 0.94 + 0.03) * width + Math.sin(t * 9 + i) * 2,
          waterline + (1 - t) * cell * 0.95,
        );
        sprite.setSize(cell * (0.06 + (i % 4) * 0.022));
        sprite.alpha = Math.min(1, t * 4, (1 - t) * 3) * 0.75;
      }
      waterBody.tint = slowFade > 0.5 ? SEA.slowWater : SEA.water;
      foamBack.tint = foamFront.tint = slowFade > 0.5 ? 0xbcd4ff : 0xffffff;
      waterBody.alpha = 0.78 + slowFade * 0.2;
      backdrop.tint = slowFade > 0.01 ? mix(0xffffff, 0x9fc0ff, slowFade) : 0xffffff;

      crashBack.visible = crashFront.visible = crashLeft > 0;
      if (crashLeft > 0) {
        const t = 1 - crashLeft / CRASH_MS;
        const fade = Math.min(1, (1 - t) * 3, t * 8);
        const rise = reduced ? 0.5 : 1 - (1 - t) * (1 - t);
        const top = waterline - rise * (layout.height + cell);
        crashBack.position.set(x - cell * 2 + (reduced ? 0 : Math.sin(t * 5) * cell * 0.5), top);
        crashFront.position.set(x - cell * 2 - (reduced ? 0 : Math.sin(t * 6) * cell * 0.5), top - cell * 0.35);
        crashBack.alpha = fade * (reduced ? 0.5 : 1);
        crashFront.alpha = fade * (reduced ? 0.4 : 0.85);
        if (!reduced && t < 0.85) spray(top + cell * 0.2);
      }
      effects.update(elapsed / 1000);
      callout.update(elapsed, reduced);
      if (flashLeft > 0) backdrop.tint = mix(0xffffff, 0x8ef0dc, flashLeft / 220);

      // The board stays out of sight for the whole pause, so it is not a planning tool.
      // Menus show scenery only.
      world.visible = !veilRoot?.classList.contains('veiled');

      const shake = shakeLeft > 0 && !reduced ? 3 * (shakeLeft / SHAKE_MS) : 0;
      world.position.set(hostX + Math.sin(time / 17) * shake, hostY + Math.cos(time / 23) * shake * 0.6);

      const seconds = reduced ? 0 : time / 1000;
      for (const { layer, sprite } of layers) {
        sprite.x = -PAD + Math.sin((seconds / layer.period) * Math.PI * 2) * layer.drift;
        sprite.y = layer.y + Math.sin((seconds / 5.5) * Math.PI * 2) * layer.bob;
      }
      ambient.update(seconds);
      app.render();
    },
  };
}

function mix(a: number, b: number, t: number): number {
  const channel = (shift: number) => {
    const from = (a >> shift) & 255;
    return Math.round(from + (((b >> shift) & 255) - from) * t) << shift;
  };
  return channel(16) | channel(8) | channel(0);
}

export type Scene = Awaited<ReturnType<typeof createScene>>;
