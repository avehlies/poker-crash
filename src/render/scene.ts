import { Application, Container, Graphics, Sprite, Text, Texture, TilingSprite } from 'pixi.js';
import type { GameEvent, GameState, HandType, MatchedHand, Position } from '../core';
import { PAD, paintTheme, themeName, type Layer, type ThemeName } from './backgrounds';
import { createEffects } from './effects';
import { computeLayout, type Layout } from './layout';
import { createMotion } from './motion';
import { RANK_STYLES, SEA } from './palette';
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

interface Label {
  text: Text;
  ticks: number;
}

const DISSOLVE_TICKS = 16;
const CRASH_MS = 700;
const SHAKE_MS = 260;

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
  const ratio = () => Math.min(window.devicePixelRatio || 1, 2);
  await app.init({
    preference: 'webgl',
    antialias: true,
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

  const scenery = new Container();
  const world = new Container();
  const backdrop = new Graphics();
  const dangerTint = new Graphics();
  const effects = createEffects();
  const tileLayer = new Container();
  const water = new Container();
  const waterBody = new Sprite(Texture.WHITE);
  const foamBack = new Sprite(Texture.EMPTY);
  const foamFront = new Sprite(Texture.EMPTY);
  water.addChild(waterBody, foamBack, foamFront);
  const crashBack = new Sprite(Texture.EMPTY);
  const crashFront = new Sprite(Texture.EMPTY);
  const glowLayer = new Container();
  const outline = new Graphics();
  const meter = new Graphics();
  const labelLayer = new Container();
  const boardMask = new Graphics();
  const masked = new Container();
  masked.addChild(dangerTint, effects.layer, crashBack, tileLayer, water, crashFront, glowLayer, outline);
  masked.mask = boardMask;
  world.addChild(backdrop, boardMask, masked, meter, labelLayer);
  app.stage.addChild(scenery, world);

  const veilRoot = host.parentElement;
  const motion = createMotion();
  const textures = new Map<string, Texture>();
  const glowCanvas = document.createElement('canvas');
  glowCanvas.width = glowCanvas.height = 64;
  const glowContext = glowCanvas.getContext('2d');
  if (glowContext) {
    glowContext.beginPath();
    glowContext.roundRect(0, 0, 64, 64, 12);
    glowContext.fillStyle = '#ffffff';
    glowContext.fill();
  }
  const glowTexture = Texture.from(glowCanvas);

  /** A strip of rolling foam, two cells wider than the board. */
  function waveTexture(width: number, height: number, crest: number, fill: string, line: string, period: number) {
    const canvas = document.createElement('canvas');
    canvas.width = Math.ceil(width * resolution);
    canvas.height = Math.ceil(height * resolution);
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.scale(resolution, resolution);
      // Rolling crests that lean one way.
      const y = (x: number) => {
        const a = (x / period) * Math.PI * 2;
        return 2 + (crest / 2) * (1 - Math.sin(a - 0.7 * Math.cos(a)));
      };
      ctx.beginPath();
      for (let x = 0; x <= width; x += 2) ctx.lineTo(x, y(x));
      ctx.lineTo(width, height);
      ctx.lineTo(0, height);
      ctx.fillStyle = fill;
      ctx.fill();
      // Thin out toward the bottom, so a tall wave has no hard lower edge.
      const fade = ctx.createLinearGradient(0, height * 0.3, 0, height);
      fade.addColorStop(0, 'rgba(0,0,0,0)');
      fade.addColorStop(1, 'rgba(0,0,0,1)');
      if (height > layout.cell * 2) {
        ctx.globalCompositeOperation = 'destination-out';
        ctx.fillStyle = fade;
        ctx.fillRect(0, 0, width, height);
        ctx.globalCompositeOperation = 'source-over';
      }
      ctx.beginPath();
      for (let x = 0; x <= width; x += 2) ctx.lineTo(x, y(x));
      ctx.strokeStyle = line;
      ctx.lineWidth = 2.5;
      ctx.stroke();
      // Flecks of foam just under the line.
      ctx.fillStyle = line;
      for (let x = period * 0.3; x < width; x += period * 0.73) {
        ctx.beginPath();
        ctx.arc(x, y(x) + 6 + (x % 5), 1.3, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    return Texture.from(canvas);
  }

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
  let rain: TilingSprite | null = null;

  const motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
  let reducedChoice: boolean | null = null;
  let plainTiles = false;
  let reduced = motionQuery.matches;
  motionQuery.addEventListener('change', () => (reduced = reducedChoice ?? motionQuery.matches));

  // Effect timers, in milliseconds left.
  let slowFade = 0;
  let crashLeft = 0;
  let shakeLeft = 0;
  let flashLeft = 0;
  let lastTime: number | null = null;
  let foamPhase = 0;
  /** Strength of the hand each locked tile belongs to, and where tiles last were. */
  const strengths = new Map<number, number>();
  const lastCells = new Map<number, Position>();

  // Sprites are pooled: they are created once and then only retargeted.
  const pool: { tile: Sprite; glow: Sprite }[] = [];
  for (let i = 0; i < columns * (rows + 1); i++) {
    const tile = new Sprite(Texture.EMPTY);
    const glow = new Sprite(glowTexture);
    tile.anchor.set(0.5);
    glow.anchor.set(0.5);
    glow.blendMode = 'add';
    tile.visible = glow.visible = false;
    tileLayer.addChild(tile);
    glowLayer.addChild(glow);
    pool.push({ tile, glow });
  }
  const labels: Label[] = [];
  const position = { col: 0, row: 0 };

  function tileTexture(rank: number, suit: number, coat?: string): Texture {
    const key = `${rank}.${suit}.${coat ?? ''}`;
    let texture = textures.get(key);
    if (!texture) {
      const canvas = document.createElement('canvas');
      drawTile(canvas, rank, suit, Math.ceil(layout.cell * resolution), coat, plainTiles);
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
    rain?.destroy({ texture: true, textureSource: true });
    rain = null;
    const scale = Math.min(resolution, 1.5);
    layers = paintTheme(theme, screenWidth, screenHeight, scale).map((layer) => {
      const sprite = new Sprite(Texture.from(layer.canvas));
      sprite.scale.set(1 / scale);
      sprite.position.set(-PAD, layer.y);
      scenery.addChild(sprite);
      return { layer, sprite };
    });
    if (theme === 'storm-drain') {
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = 128;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.strokeStyle = 'rgba(214,232,240,0.32)';
        ctx.lineWidth = 1.5;
        for (let i = 0; i < 9; i++) {
          const x = (i * 47) % 116;
          const y = (i * 71) % 104;
          ctx.beginPath();
          ctx.moveTo(x + 8, y);
          ctx.lineTo(x, y + 22);
          ctx.stroke();
        }
      }
      rain = new TilingSprite({ texture: Texture.from(canvas), width: screenWidth, height: screenHeight });
      scenery.addChild(rain);
    }
  }

  function drawStatic() {
    const { cell, x, y, width, waterline } = layout;
    backdrop.clear();
    backdrop.roundRect(x - 5, y - 5, width + 10, layout.height + 10, 12).fill({ color: SEA.board, alpha: 0.9 });
    backdrop.roundRect(x - 5, y - 5, width + 10, layout.height + 10, 12).stroke({ color: SEA.foam, width: 1.5, alpha: 0.45 });
    for (let row = 0; row < rows; row++) {
      for (let col = 0; col < columns; col++) {
        backdrop
          .roundRect(x + col * cell + 1.5, y + row * cell + 1.5, cell - 3, cell - 3, cell * 0.18)
          .fill({ color: SEA.cell, alpha: 0.5 });
      }
    }
    boardMask.clear().rect(x - 4, y - 4, width + 8, layout.height + 8).fill(0xffffff);

    waterBody.position.set(x - 4, waterline + cell * 0.42);
    waterBody.setSize(width + 8, cell);
    waterBody.alpha = 0.34;
    for (const sprite of [foamBack, foamFront, crashBack, crashFront]) {
      if (sprite.texture !== Texture.EMPTY) sprite.texture.destroy(true);
    }
    const wide = width + cell * 4;
    foamBack.texture = waveTexture(wide, cell * 0.8, 5, 'rgba(120,200,205,0.16)', 'rgba(190,235,232,0.6)', cell * 1.3);
    foamFront.texture = waveTexture(wide, cell * 0.7, 4, 'rgba(255,255,255,0.08)', 'rgba(240,253,249,0.95)', cell * 0.9);
    crashBack.texture = waveTexture(wide, cell * 5, cell * 0.55, 'rgba(120,196,204,0.8)', '#f4fffc', cell * 2.2);
    crashFront.texture = waveTexture(wide, cell * 1.4, cell * 0.4, 'rgba(200,238,238,0.28)', 'rgba(255,255,255,0.75)', cell * 1.7);
    for (const sprite of [foamBack, foamFront, crashBack, crashFront]) {
      sprite.scale.set(1 / resolution);
    }
    crashBack.visible = crashFront.visible = false;

    outline.clear();
    outline.roundRect(-cell / 2, -cell / 2, cell, cell, cell * 0.22).stroke({ color: 0x03141c, width: 6, alpha: 0.8 });
    outline.roundRect(-cell / 2, -cell / 2, cell, cell, cell * 0.22).stroke({ color: 0xffffff, width: 3 });
    dangerTint.clear();
    for (let row = 0; row < 3; row++) {
      dangerTint.rect(x, y + row * cell, width, cell).fill({ color: SEA.danger, alpha: 0.9 - row * 0.3 });
    }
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

  function burst(cells: readonly Position[], kind: 'chip' | 'leaf', tint: number, count: number) {
    const { cell } = layout;
    if (reduced) {
      flashLeft = 220;
      return;
    }
    for (const c of cells) {
      for (let i = 0; i < count; i++) {
        const angle = Math.random() * Math.PI * 2;
        const speed = cell * (1.2 + Math.random() * 2.4);
        effects.spawn({
          kind: i % 3 === 2 ? 'foam' : kind,
          x: cellX(c.col),
          y: cellY(c.row),
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed - cell,
          gravity: cell * 5,
          from: cell * (0.2 + Math.random() * 0.16),
          life: 0.45 + Math.random() * 0.35,
          tint: i % 3 === 2 ? 0xffffff : tint,
        });
      }
    }
  }

  /** A cleared hand breaks into a small wave that travels outward. */
  function wave(cells: readonly Position[], strength: number) {
    if (cells.length === 0) return;
    const { cell } = layout;
    const col = cells.reduce((sum, c) => sum + c.col, 0) / cells.length;
    const row = cells.reduce((sum, c) => sum + c.row, 0) / cells.length;
    const reach = cell * (cells.length * 0.55 + strength * 1.7);
    effects.spawn({
      kind: 'ring',
      x: cellX(col),
      y: cellY(row),
      from: reduced ? reach * 0.8 : cell * 1.4,
      to: reduced ? reach * 0.8 : reach,
      life: 0.45 + strength * 0.1,
    });
    burst(cells, 'chip', 0xbdf0e4, 2 + strength);
    if (!reduced) {
      // A line of foam left where the glass was.
      for (const c of cells) {
        effects.spawn({ kind: 'foam', x: cellX(c.col), y: cellY(c.row), from: cell * 0.85, to: cell * 0.2, life: 0.5 });
      }
    }
    if (strength >= 3 && !reduced) shakeLeft = SHAKE_MS;
  }

  function playEffect(name: string, options: EffectOptions = {}) {
    const cells = options.cells ?? [];
    if (name === 'clear') wave(cells, Math.max(1, Math.min(3, options.strength ?? 1)));
    else if (name === 'crash') {
      crashLeft = CRASH_MS;
      if (!reduced) shakeLeft = SHAKE_MS;
    } else if (name === 'break') {
      burst(cells, 'chip', 0xffffff, 6);
      if (cells.length === 0) flashLeft = 220;
    } else if (name === 'thaw') burst(cells, 'chip', 0xcfeeff, 5);
    else if (name === 'untangle') burst(cells, 'leaf', 0xffffff, 4);
  }

  function addLabel(hand: MatchedHand, chain: number, lockTicks: number) {
    const { cell, x, waterline } = layout;
    let label = labels.find((l) => l.ticks <= 0);
    if (!label) {
      const text = new Text({
        text: '',
        style: {
          fontFamily: 'system-ui, sans-serif',
          fontWeight: '800',
          fontSize: 16,
          fill: 0xfffbea,
          align: 'center',
          stroke: { color: 0x04161e, width: 4, join: 'round' },
        },
      });
      text.anchor.set(0.5);
      labelLayer.addChild(text);
      label = { text, ticks: 0 };
      labels.push(label);
    }
    const cols = hand.cells.map((c) => c.col);
    const cellRows = hand.cells.map((c) => c.row);
    const wide = Math.max(...cols) - Math.min(...cols) + 1;
    const tall = Math.max(...cellRows) - Math.min(...cellRows) + 1;
    const name = handName(hand);
    const chained = chain > 1 && hand.multiplier > 1;
    // Vertical hands are one tile wide, so stack the words to stay inside them.
    const words = name.split(' ');
    const head = words.length > 2 ? 2 : 1;
    const lines = wide === 1 && words.length > 1 ? [words.slice(0, head).join(' '), words.slice(head).join(' ')] : [name];
    lines.push(`+${hand.points}`);
    if (chained) lines.push(`chain ×${chain}`);
    label.text.style.fontSize = Math.max(11, Math.round(cell * 0.32));
    label.text.text = lines.join('\n');
    label.text.scale.set(1);
    label.text.scale.set(Math.min(1, (wide * cell) / label.text.width, (tall * cell) / label.text.height));
    label.text.position.set(
      x + ((Math.min(...cols) + Math.max(...cols) + 1) / 2) * cell,
      waterline - ((Math.min(...cellRows) + Math.max(...cellRows) + 1) / 2 + motion.offset(1)) * cell,
    );
    label.ticks = lockTicks;
    label.text.visible = true;
  }

  function clearLabels() {
    for (const label of labels) {
      label.ticks = 0;
      label.text.visible = false;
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
      if (tile) lastCells.set(tile.id, { col: i % columns, row: Math.floor(i / columns) });
    });
  }

  function reactTo(event: GameEvent, lockTicks: number) {
    if (event.type === 'matched') {
      for (const hand of event.hands) {
        addLabel(hand, event.chain, lockTicks);
        const base = hand.points / Math.max(1, hand.multiplier);
        const strength = Math.min(3, (base >= 1500 ? 3 : base >= 400 ? 2 : 1) + (event.chain > 2 ? 1 : 0));
        for (const id of hand.ids) strengths.set(id, Math.max(strength, strengths.get(id) ?? 0));
      }
      return;
    }
    if (event.type === 'cleared') {
      const strength = Math.max(1, ...event.ids.map((id) => strengths.get(id) ?? 1));
      for (const id of event.ids) strengths.delete(id);
      playEffect('clear', { cells: event.cells, strength });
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

    /** Flat tiles with larger glyphs. */
    setHighContrast(value: boolean) {
      if (value === plainTiles) return;
      plainTiles = value;
      // Sprites are retargeted on the next draw.
      buildTextures();
    },

    reset(state: GameState) {
      motion.reset(state);
      clearLabels();
      effects.clear();
      strengths.clear();
      slowFade = crashLeft = shakeLeft = flashLeft = 0;
      remember(state);
    },

    /** Call after every game tick. */
    sync(state: GameState, events: readonly GameEvent[]) {
      motion.sync(state, events);
      // A label lives no longer than its locked tiles, so it never hides movable ones.
      for (const label of labels) if (label.ticks > 0 && --label.ticks === 0) label.text.visible = false;
      for (const event of events) reactTo(event, state.config.lockTicks);
      remember(state);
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
      // From the game state, so a pause holds the slow tide.
      slowFade += ((state.slow > 0 ? 1 : 0) - slowFade) * Math.min(1, elapsed / 200);
      let used = 0;

      for (let i = 0; i < state.board.length; i++) {
        const tile = state.board[i];
        if (!tile || !motion.position(tile.id, alpha, position)) continue;
        const sprites = pool[used++];
        if (!sprites) break;
        const { tile: sprite, glow } = sprites;
        sprite.texture = tileTexture(tile.rank, tile.suit, (tile as { coat?: string }).coat);
        sprite.position.set(centreX(position.col), centreY(position.row));
        let scale = 1;
        let opacity = 1;
        glow.visible = tile.phase === 'lock';
        if (tile.phase === 'lock') {
          const left = tile.timer - alpha;
          const dissolve = Math.max(0, Math.min(1, left / DISSOLVE_TICKS));
          scale = reduced ? 1 : 0.6 + 0.4 * dissolve;
          opacity = dissolve;
          glow.position.copyFrom(sprite.position);
          glow.setSize(cell * 0.92 * scale);
          glow.alpha = 0.35 * Math.sin((Math.PI * Math.max(0, left)) / lockTicks);
        }
        sprite.setSize(cell * scale);
        sprite.alpha = opacity;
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
        sprites.tile.alpha = 0.72;
        sprites.tile.visible = true;
        sprites.glow.visible = false;
      }
      for (; used < pool.length; used++) {
        const sprites = pool[used] as (typeof pool)[number];
        sprites.tile.visible = sprites.glow.visible = false;
      }

      outline.visible = cursor !== null;
      if (cursor) outline.position.set(centreX(cursor.col), centreY(cursor.row));

      const high = state.board.slice(-state.config.columns * 3).some(Boolean);
      const danger = state.danger !== null;
      dangerTint.visible = high || danger;
      dangerTint.alpha = danger ? 0.7 + (reduced ? 0 : 0.25 * Math.sin(time / 110)) : 0.35;
      meter.clear();
      if (state.danger !== null) {
        meter.rect(x, layout.y - 4, width * (state.danger / dangerTicks), 5).fill(SEA.danger);
      }

      // The tide line: two strips of foam sliding past each other, slower when the tide is slowed.
      if (!reduced) foamPhase += (elapsed / 1000) * (1 - slowFade * 0.75);
      const roll = (period: number, speed: number) => (((foamPhase * speed) % period) + period) % period;
      const bob = reduced ? 0 : Math.sin(foamPhase * 1.7) * 1.5;
      foamBack.position.set(x - cell * 2.6 + roll(cell * 1.3, cell * 0.22), waterline - 4 - bob);
      foamFront.position.set(x - roll(cell * 0.9, cell * 0.3) - cell * 0.5, waterline - 1 + bob);
      waterBody.tint = slowFade > 0.5 ? SEA.slowWater : SEA.water;
      foamBack.tint = foamFront.tint = slowFade > 0.5 ? 0xbcd4ff : 0xffffff;
      waterBody.alpha = 0.34 + slowFade * 0.14;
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
        crashFront.alpha = fade * 0.6;
      }
      effects.update(elapsed / 1000);
      if (flashLeft > 0) backdrop.tint = mix(0xffffff, 0x8ef0dc, flashLeft / 220);

      // The board stays out of sight for the whole pause, so it is not a planning tool.
      // Menus show scenery only.
      world.visible = !veilRoot?.classList.contains('veiled');

      const shake = shakeLeft > 0 && !reduced ? 3 * (shakeLeft / SHAKE_MS) : 0;
      world.position.set(hostX + Math.sin(time / 17) * shake, hostY + Math.cos(time / 23) * shake * 0.6);

      const seconds = reduced ? 0 : time / 1000;
      for (const { layer, sprite } of layers) {
        sprite.x = -PAD + Math.sin((seconds / layer.period) * Math.PI * 2) * layer.drift;
      }
      if (rain) {
        rain.tilePosition.set(-seconds * 90, seconds * 250);
      }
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
