/*
 * The big words high on the board: a chain as it grows, and the grand hands.
 * They sit above the usual stack, so the labels on the tiles stay readable.
 */
import { Container, Graphics, Sprite, Text, type Texture } from 'pixi.js';
import type { GameEvent, HandType } from '../core';
import type { Layout } from './layout';

const HOLD_MS = 1500;
/** The last word stays up behind the results. */
const END_MS = 60_000;
const FADE_MS = 280;
const POP_MS = 240;
const EDGE_MS = 520;
/** Gold, then coral, then pink as a chain climbs. */
const HEAT = [0xffe08a, 0xffb224, 0xff8f66, 0xff6f9c] as const;

export interface Banner {
  title: string;
  detail: string;
  /** 0 to 3: how much of a fuss to make. */
  heat: number;
  /** How long it stays, if not the usual time. */
  hold?: number;
}

/** Ticks left in a timed game at which the time is called: ten seconds, then three, two and one. */
const COUNTDOWN = new Map<number, Banner>([
  [600, { title: '10 seconds', detail: '', heat: 1 }],
  [180, { title: '3', detail: '', heat: 2, hold: 700 }],
  [120, { title: '2', detail: '', heat: 2, hold: 700 }],
  [60, { title: '1', detail: '', heat: 3, hold: 700 }],
]);

export function timeBanner(ticksLeft: number): Banner | null {
  return COUNTDOWN.get(ticksLeft) ?? null;
}

/** A banner as a screen reader says it. */
export const spokenBanner = ({ title, detail }: Banner) => `${title} ${detail}`.trim();

/** A hand worth naming on its own, or null. Points are before any chain multiplier. */
function grand(type: HandType, cards: number): { title: string; heat: number } | null {
  if (type === 'royalFlush') return { title: 'Royal flush!', heat: 3 };
  if (type === 'straight') return { title: 'Straight!', heat: 2 };
  if (type === 'fullHouse') return { title: 'Full house!', heat: 1 };
  if (type === 'kind' && cards >= 5) return { title: 'Five of a kind!', heat: 2 };
  if (type === 'kind' && cards === 4) return { title: 'Four of a kind!', heat: 1 };
  if (type === 'flush' && cards >= 5) return { title: 'Big flush!', heat: 1 };
  return null;
}

/**
 * Follows a chain across ticks and says what deserves a callout. Points are
 * those of every hand since the chain began.
 */
export function createTally() {
  let points = 0;
  return {
    reset() {
      points = 0;
    },
    read(events: readonly GameEvent[], chain: number): Banner | null {
      // How the game ended is the only news once it has.
      for (const event of events) {
        if (event.type === 'gameOver') return { title: 'Swamped!', detail: '', heat: 3, hold: END_MS };
        if (event.type === 'finished' && event.reason === 'time') return { title: 'Time!', detail: '', heat: 1, hold: END_MS };
        if (event.type === 'finished' && event.reason === 'solved') return { title: 'Solved!', detail: '', heat: 0, hold: END_MS };
      }
      let banner: Banner | null = null;
      for (const event of events) {
        if (event.type === 'matched') {
          if (event.chain === 1) points = 0;
          let best: ReturnType<typeof grand> = null;
          for (const hand of event.hands) {
            points += hand.points;
            const named = grand(hand.type, hand.cells.length);
            if (named && (!best || named.heat > best.heat)) best = named;
          }
          if (event.chain > 1) {
            banner = { title: `Chain ×${event.chain}`, detail: `+${points}`, heat: Math.min(3, event.chain - 2) };
          } else if (best) {
            banner = { ...best, detail: `+${points}` };
          }
        }
      }
      // News of the tide, when no hand has anything bigger to say.
      for (const event of events) {
        if (banner) break;
        if (event.type === 'surgeWarning') banner = { title: 'Surge coming!', detail: `${event.rows} rows`, heat: 2 };
        else if (event.type === 'levelUp') banner = { title: `Level ${event.level}`, detail: 'The tide quickens', heat: 0 };
      }
      // A first match leaves the last chain's points behind.
      if (chain === 1 && events.some((e) => e.type === 'chainEnded')) points = 0;
      return banner;
    },
  };
}

export function createCallout(glow: Texture, words: (color: number) => Text) {
  const box = new Container();
  const halo = new Sprite(glow);
  halo.anchor.set(0.5);
  halo.blendMode = 'add';
  const title = words(0xffffff);
  const detail = words(0xffffff);
  box.addChild(halo, title, detail);
  box.visible = false;
  /** A lit frame around the board. */
  const edge = new Graphics();
  edge.blendMode = 'add';
  edge.visible = false;

  let age = 0;
  let left = 0;
  let flash = 0;
  let size = 1;

  return {
    box,
    edge,

    show(banner: Banner, layout: Layout) {
      const { cell, x, y, width, height } = layout;
      const color = HEAT[banner.heat] ?? HEAT[0];
      title.text = banner.title;
      title.style.fontSize = Math.round(cell * (0.72 + banner.heat * 0.08));
      title.style.fill = color;
      detail.text = banner.detail;
      detail.style.fontSize = Math.round(cell * 0.46);
      detail.visible = banner.detail !== '';
      title.position.set(0, -cell * 0.22);
      detail.position.set(0, cell * 0.44);
      halo.tint = color;
      halo.setSize(width * 1.2, cell * 2.6);
      box.position.set(x + width / 2, y + cell * 2.1);
      // Never wider than the board.
      size = Math.min(1, (width * 0.94) / Math.max(1, title.width));
      edge
        .clear()
        .roundRect(x, y, width, height, cell * 0.3)
        .stroke({ color, width: cell * (0.1 + banner.heat * 0.03) });
      age = 0;
      left = banner.hold ?? HOLD_MS;
      flash = EDGE_MS;
    },

    /** Still saying something. */
    get busy() {
      return left > 0;
    },

    clear() {
      left = flash = 0;
      box.visible = edge.visible = false;
    },

    update(elapsed: number, reduced: boolean) {
      age += elapsed;
      left = Math.max(0, left - elapsed);
      flash = Math.max(0, flash - elapsed);
      box.visible = left > 0;
      edge.visible = flash > 0;
      edge.alpha = (flash / EDGE_MS) * (reduced ? 0.4 : 0.9);
      if (!box.visible) return;
      const t = Math.min(1, age / POP_MS);
      const pop = reduced ? 1 : 1 + 0.45 * (1 - t) * (1 - t) - 0.5 * Math.max(0, 1 - t * 4);
      box.scale.set(size * pop);
      box.alpha = Math.min(1, left / FADE_MS);
      halo.alpha = 0.16 + 0.3 * (1 - t);
    },
  };
}
