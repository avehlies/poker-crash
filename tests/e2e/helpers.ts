import { expect, type Page } from '@playwright/test';
import type { DebugApi } from '../../src/app/app';

declare global {
  interface Window {
    __pokerCrash: DebugApi;
  }
}

/** Test machines have no GPU and drawing is slow there, so most tests draw nothing. */
export const URL = './?seed=123&debug&draw=off';
/** For a test that should notice a drawing error: each screen is drawn when it opens. */
export const DRAWN_URL = './?seed=123&debug&draw=60000';

/** Collects console errors and page errors; assert it is empty at the end. */
export function watchErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  page.on('pageerror', (error) => errors.push(String(error)));
  return errors;
}

export async function open(page: Page, url = URL) {
  await page.goto(url);
  await page.waitForFunction(() => !!window.__pokerCrash);
}

export const screen = (page: Page) => page.evaluate(() => window.__pokerCrash.getScreen());
export const step = (page: Page, ticks: number) => page.evaluate((n) => window.__pokerCrash.step(n), ticks);
export const cursor = (page: Page) => page.evaluate(() => window.__pokerCrash.getCursor());
export const boardIds = (page: Page) => page.evaluate(() => window.__pokerCrash.getState().board.map((t) => t?.id ?? 0));
export const moves = (page: Page) =>
  page.evaluate(
    () => window.__pokerCrash.getReplay().commands.flatMap((c) => c.commands).filter((c) => c.type === 'move').length,
  );

/** The middle of a board cell, in page pixels. */
export const cellPoint = (page: Page, col: number, row: number) =>
  page.evaluate(
    ([c, r]) => {
      const g = window.__pokerCrash.getGeometry();
      const box = document.querySelector('#board')!.getBoundingClientRect();
      return { x: box.left + g.x + (c! + 0.5) * g.cell, y: box.top + g.waterline - (r! + 0.5 + g.offset) * g.cell };
    },
    [col, row],
  );

/** A fake standard controller, the only one the page will see. */
export async function addPad(page: Page) {
  await page.addInitScript(() => {
    const pad = {
      index: 0,
      connected: true,
      mapping: 'standard',
      axes: [0, 0, 0, 0],
      buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })),
    };
    Object.assign(window, { __pad: pad });
    navigator.getGamepads = () => [pad as unknown as Gamepad];
  });
}

export const BUTTON = { a: 0, b: 1, x: 2, y: 3, start: 9, up: 12, down: 13, left: 14, right: 15 } as const;

/** Press for one 16 ms frame, then release. Frames are simulated, so a slow machine never holds a button too long. */
export const press = (page: Page, button: keyof typeof BUTTON) =>
  page.evaluate((i) => {
    const pad = (window as unknown as { __pad: { buttons: { pressed: boolean; value: number }[] } }).__pad;
    const now = performance.now();
    pad.buttons[i] = { pressed: false, value: 0 };
    window.__pokerCrash.pollPads(now);
    pad.buttons[i] = { pressed: true, value: 1 };
    window.__pokerCrash.pollPads(now + 16);
    pad.buttons[i] = { pressed: false, value: 0 };
    window.__pokerCrash.pollPads(now + 32);
  }, BUTTON[button]);

/** Steps through a menu until the button has the focus. */
export async function padFocus(page: Page, name: string) {
  const button = page.getByRole('button', { name, exact: true });
  for (let i = 0; i < 12; i++) {
    if (await button.evaluate((e) => e === document.activeElement)) return;
    await press(page, 'right');
  }
  await expect(button).toBeFocused();
}

/** Walks the cursor to a cell with the d-pad. */
export async function padTo(page: Page, col: number, row: number) {
  for (let i = 0; i < 30; i++) {
    const at = await cursor(page);
    if (at.col === col && at.row === row) return;
    await press(page, at.col < col ? 'right' : at.col > col ? 'left' : at.row < row ? 'up' : 'down');
  }
  expect(await cursor(page)).toEqual({ col, row });
}

/** Elements sticking out to the right of the window, and page scroll. */
export const overflow = (page: Page) =>
  page.evaluate(() => {
    const out = [...document.querySelectorAll('body *:not(.sr-only)')]
      .filter((e) => e.getBoundingClientRect().right > innerWidth + 0.5)
      .map((e) => e.outerHTML.slice(0, 80));
    if (document.documentElement.scrollWidth > innerWidth) out.push('page scrolls');
    for (const panel of document.querySelectorAll('.panel:not([hidden])')) {
      if (panel.scrollWidth > panel.clientWidth + 1) out.push('panel scrolls sideways');
    }
    return out;
  });

/** Fixes the date, and nothing else about the clock, before the page loads. */
export const setDate = (page: Page, date: string) => page.clock.setFixedTime(new Date(`${date}T12:00:00`));

/** Puts a sprint's clock at its last tick and plays it out. */
export const finishTimed = (page: Page) =>
  page.evaluate(() => {
    window.__pokerCrash.getState().tick = 10799;
    window.__pokerCrash.step(600);
  });
