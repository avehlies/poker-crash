import { expect, test } from '@playwright/test';
import { screen, watchErrors } from './helpers';

// The other specs draw each screen once, because CI has no graphics card.
// This one leaves drawing at full speed, on a small screen, for a few frames.
test.use({ viewport: { width: 375, height: 667 } });

test('the board is drawn on every frame during play', async ({ page }) => {
  const errors = watchErrors(page);
  await page.addInitScript(() => {
    // Count draw calls that reach WebGL, frame by frame.
    const draws = { calls: 0 };
    Object.assign(window, { __draws: draws });
    const real = WebGL2RenderingContext.prototype.drawElements;
    WebGL2RenderingContext.prototype.drawElements = function (...args) {
      draws.calls++;
      return real.apply(this, args);
    };
  });
  await page.goto('./?seed=123&debug');
  await page.waitForFunction(() => !!window.__pokerCrash);
  await page.getByRole('button', { name: 'Endless' }).click();
  expect(await screen(page)).toBe('playing');

  const perFrame = await page.evaluate(async () => {
    const draws = (window as unknown as { __draws: { calls: number } }).__draws;
    const counts: number[] = [];
    for (let i = 0; i < 8; i++) {
      const before = draws.calls;
      await new Promise(requestAnimationFrame);
      counts.push(draws.calls - before);
    }
    return counts.slice(1);
  });
  for (const count of perFrame) expect(count).toBeGreaterThan(0);
  expect(errors).toEqual([]);
});
