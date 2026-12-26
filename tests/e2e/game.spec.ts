import { expect, test, type Page } from '@playwright/test';
import type { DebugApi } from '../../src/app/app';

declare global {
  interface Window {
    __pokerCrash: DebugApi;
  }
}

const URL = '/?seed=123&debug';

async function open(page: Page) {
  await page.goto(URL);
  await page.waitForFunction(() => !!window.__pokerCrash);
}

const boardIds = (page: Page) => page.evaluate(() => window.__pokerCrash.getState().board.map((t) => t?.id ?? 0));
const screen = (page: Page) => page.evaluate(() => window.__pokerCrash.getScreen());
const moves = (page: Page) =>
  page.evaluate(
    () => window.__pokerCrash.getReplay().commands.flatMap((c) => c.commands).filter((c) => c.type === 'move').length,
  );

test('desktop: start with the keyboard and slide a tile', async ({ page }) => {
  await open(page);
  await page.keyboard.press('Enter');
  expect(await screen(page)).toBe('playing');
  const before = await boardIds(page);
  await page.keyboard.press('d');
  await expect.poll(() => moves(page)).toBe(1);
  expect(await boardIds(page)).not.toEqual(before);
  expect(await page.evaluate(() => window.__pokerCrash.getCursor())).toEqual({ col: 3, row: 2 });
  await page.keyboard.press('Escape');
  expect(await screen(page)).toBe('paused');
});

test.describe('phone', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 3 });

  test('touch: start, drag, tile moved', async ({ page }) => {
    await open(page);
    await page.getByRole('button', { name: 'Play', exact: true }).tap();
    expect(await screen(page)).toBe('playing');
    const before = await boardIds(page);
    const { from, to } = await page.evaluate(() => {
      const g = window.__pokerCrash.getGeometry();
      const box = document.querySelector('#board')!.getBoundingClientRect();
      const y = box.top + g.waterline - (2.5 + g.offset) * g.cell;
      return {
        from: { x: box.left + g.x + 1.5 * g.cell, y },
        to: { x: box.left + g.x + 3.5 * g.cell, y },
      };
    });
    const touch = await page.context().newCDPSession(page);
    await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [from] });
    for (let i = 1; i <= 4; i++) {
      const x = from.x + ((to.x - from.x) * i) / 4;
      await touch.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: from.y }] });
    }
    await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await expect.poll(() => moves(page)).toBeGreaterThanOrEqual(1);
    expect(await boardIds(page)).not.toEqual(before);
    await expect(page.locator('.controls .hint')).toContainText('Drag a tile');
  });
});

test('controller only: title, move, slide, pause, resume, game over, restart', async ({ page }) => {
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
  await open(page);

  // Press for one frame, then release for one.
  const press = (button: number) =>
    page.evaluate(async (i) => {
      const frame = () => new Promise(requestAnimationFrame);
      const state = (window as unknown as { __pad: { buttons: { pressed: boolean; value: number }[] } }).__pad;
      state.buttons[i] = { pressed: true, value: 1 };
      await frame();
      state.buttons[i] = { pressed: false, value: 0 };
      await frame();
    }, button);
  const flick = (axis: number, value: number) =>
    page.evaluate(
      async ([i, v]) => {
        const frame = () => new Promise(requestAnimationFrame);
        const state = (window as unknown as { __pad: { axes: number[] } }).__pad;
        state.axes[i as number] = v as number;
        await frame();
        state.axes[i as number] = 0;
        await frame();
      },
      [axis, value],
    );

  await press(0); // A on "Play"
  await expect.poll(() => screen(page)).toBe('playing');
  await press(12); // d-pad up
  expect(await page.evaluate(() => window.__pokerCrash.getCursor())).toEqual({ col: 2, row: 3 });
  await flick(2, 1); // right stick
  await expect.poll(() => moves(page)).toBe(1);
  await expect(page.locator('.controls .hint')).toContainText('Right stick');

  await press(9); // Start
  expect(await screen(page)).toBe('paused');
  await press(13);
  await expect(page.getByRole('button', { name: 'How to play' })).toBeFocused();
  await press(0);
  expect(await screen(page)).toBe('howto');
  await press(1); // B
  expect(await screen(page)).toBe('paused');
  await press(9);
  expect(await screen(page)).toBe('playing');

  // Let the tide win without playing.
  await page.evaluate(() => {
    for (let i = 0; i < 200 && window.__pokerCrash.getScreen() === 'playing'; i++) window.__pokerCrash.step(100);
  });
  expect(await screen(page)).toBe('over');
  await expect(page.locator('#announce')).toContainText('Game over');
  await expect(page.getByRole('button', { name: 'Play again' })).toBeFocused();
  await press(0);
  expect(await screen(page)).toBe('playing');
  expect(await page.evaluate(() => window.__pokerCrash.getState().score)).toBe(0);
});

test.describe('small phone', () => {
  test.use({ viewport: { width: 375, height: 667 }, hasTouch: true, isMobile: true });

  test('no console errors and no horizontal overflow', async ({ page }) => {
    const errors: string[] = [];
    page.on('console', (message) => {
      if (message.type() === 'error') errors.push(message.text());
    });
    page.on('pageerror', (error) => errors.push(String(error)));
    await open(page);
    const overflow = () =>
      page.evaluate(() => {
        const all = [...document.querySelectorAll('body *:not(.sr-only)')];
        return all.filter((e) => e.getBoundingClientRect().right > innerWidth + 0.5).map((e) => e.outerHTML.slice(0, 80));
      });
    expect(await overflow()).toEqual([]);
    await page.getByRole('button', { name: 'How to play' }).tap();
    expect(await overflow()).toEqual([]);
    await page.getByRole('button', { name: 'Back' }).tap();
    await page.getByRole('button', { name: 'Play', exact: true }).tap();
    expect(await overflow()).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
    const button = await page.getByRole('button', { name: 'Raise' }).boundingBox();
    expect(button!.height).toBeGreaterThanOrEqual(44);
    expect(errors).toEqual([]);
  });
});
