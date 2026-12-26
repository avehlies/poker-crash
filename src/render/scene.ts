import { Application, Container, Graphics, Sprite, Text, Texture } from 'pixi.js';
import type { GameEvent, GameState, HandType, MatchedHand, Position } from '../core';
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

export async function createScene(host: HTMLElement, columns: number, rows: number) {
  const app = new Application();
  const ratio = () => Math.min(window.devicePixelRatio || 1, 2);
  await app.init({
    preference: 'webgl',
    antialias: true,
    autoDensity: true,
    resolution: ratio(),
    background: SEA.deep,
    width: Math.max(1, host.clientWidth),
    height: Math.max(1, host.clientHeight),
    autoStart: false,
  });
  host.append(app.canvas);

  const backdrop = new Graphics();
  const dangerTint = new Graphics();
  const tileLayer = new Container();
  const water = new Graphics();
  const glowLayer = new Container();
  const outline = new Graphics();
  const meter = new Graphics();
  const labelLayer = new Container();
  const boardMask = new Graphics();
  const masked = new Container();
  masked.addChild(tileLayer, water, glowLayer, outline);
  masked.mask = boardMask;
  app.stage.addChild(backdrop, dangerTint, boardMask, masked, meter, labelLayer);

  const motion = createMotion();
  const textures: Texture[] = [];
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
  let layout: Layout = computeLayout(1, 1, columns, rows);
  let resolution = 0;
  let cssWidth = 0;
  let cssHeight = 0;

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

  function buildTextures() {
    const size = Math.ceil(layout.cell * resolution);
    for (let rank = 0; rank < RANK_STYLES.length; rank++) {
      for (let suit = 0; suit < 4; suit++) {
        const canvas = document.createElement('canvas');
        drawTile(canvas, rank, suit, size);
        const i = rank * 4 + suit;
        const old = textures[i];
        textures[i] = Texture.from(canvas);
        old?.destroy(true);
      }
    }
  }

  function drawStatic() {
    const { cell, x, y, width, waterline } = layout;
    backdrop.clear();
    backdrop.roundRect(x - 3, y - 3, width + 6, layout.height + 6, 8).fill(SEA.board);
    for (let row = 0; row < rows; row++) {
      for (let col = 0; col < columns; col++) {
        backdrop.roundRect(x + col * cell + 1, y + row * cell + 1, cell - 2, cell - 2, cell * 0.16).fill(SEA.cell);
      }
    }
    boardMask.clear().rect(x - 3, y - 3, width + 6, layout.height + 6).fill(0xffffff);
    water.clear();
    water.rect(x, waterline, width, cell).fill({ color: SEA.water, alpha: 0.4 });
    const wave: number[] = [];
    for (let i = 0; i <= columns * 8; i++) wave.push(x + (i * cell) / 8, waterline + Math.sin((i * Math.PI) / 4) * 1.5);
    water.poly(wave, false).stroke({ color: SEA.foam, width: 2, alpha: 0.8 });
    outline.clear();
    outline.roundRect(-cell / 2, -cell / 2, cell, cell, cell * 0.2).stroke({ color: 0x000000, width: 5, alpha: 0.6 });
    outline.roundRect(-cell / 2, -cell / 2, cell, cell, cell * 0.2).stroke({ color: 0xffffff, width: 3 });
    dangerTint.clear();
    for (let row = 0; row < 3; row++) {
      dangerTint.rect(x, y + row * cell, width, cell).fill({ color: SEA.danger, alpha: 0.9 - row * 0.3 });
    }
  }

  /** Fits the canvas to the host; cheap to call every frame. */
  function resize() {
    const width = Math.max(1, host.clientWidth);
    const height = Math.max(1, host.clientHeight);
    if (width === cssWidth && height === cssHeight && ratio() === resolution) return;
    cssWidth = width;
    cssHeight = height;
    const rescaled = ratio() !== resolution;
    resolution = ratio();
    app.renderer.resize(width, height, resolution);
    const next = computeLayout(width, height, columns, rows);
    const rebuild = rescaled || next.cell !== layout.cell;
    layout = next;
    if (rebuild) buildTextures();
    drawStatic();
  }
  resize();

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
          fill: 0xffffff,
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

  return {
    canvas: app.canvas,
    resize,

    reset(state: GameState) {
      motion.reset(state);
      clearLabels();
    },

    /** Call after every game tick. */
    sync(state: GameState, events: readonly GameEvent[]) {
      motion.sync(state, events);
      // A label lives no longer than its locked tiles, so it never hides movable ones.
      for (const label of labels) if (label.ticks > 0 && --label.ticks === 0) label.text.visible = false;
      for (const event of events) {
        if (event.type !== 'matched') continue;
        for (const hand of event.hands) addLabel(hand, event.chain, state.config.lockTicks);
      }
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
      let used = 0;

      for (let i = 0; i < state.board.length; i++) {
        const tile = state.board[i];
        if (!tile || !motion.position(tile.id, alpha, position)) continue;
        const sprites = pool[used++];
        if (!sprites) break;
        const { tile: sprite, glow } = sprites;
        sprite.texture = textures[tile.rank * 4 + tile.suit] as Texture;
        sprite.position.set(centreX(position.col), centreY(position.row));
        let scale = 1;
        let opacity = 1;
        glow.visible = tile.phase === 'lock';
        if (tile.phase === 'lock') {
          const left = tile.timer - alpha;
          const dissolve = Math.max(0, Math.min(1, left / DISSOLVE_TICKS));
          scale = 0.6 + 0.4 * dissolve;
          opacity = dissolve;
          glow.position.copyFrom(sprite.position);
          glow.setSize(cell * 0.92 * scale);
          glow.alpha = 0.35 * Math.sin((Math.PI * Math.max(0, left)) / lockTicks);
        }
        sprite.setSize(cell * scale);
        sprite.alpha = opacity;
        sprite.visible = true;
      }
      for (let col = 0; col < state.nextRow.length; col++) {
        const card = state.nextRow[col];
        const sprites = pool[used++];
        if (!card || !sprites) continue;
        sprites.tile.texture = textures[card.rank * 4 + card.suit] as Texture;
        sprites.tile.position.set(centreX(col), centreY(-1));
        sprites.tile.setSize(cell);
        sprites.tile.alpha = 0.55;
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
      dangerTint.alpha = danger ? 0.7 + 0.25 * Math.sin(time / 110) : 0.35;
      meter.clear();
      if (state.danger !== null) {
        meter.rect(x, layout.y - 3, width * (state.danger / dangerTicks), 4).fill(SEA.danger);
      }
      app.render();
    },
  };
}

export type Scene = Awaited<ReturnType<typeof createScene>>;
