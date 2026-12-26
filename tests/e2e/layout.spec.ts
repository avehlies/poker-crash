import { expect, test, type Page } from '@playwright/test';
import { open, overflow, watchErrors } from './helpers';

const SIZES = [
  [375, 667],
  [390, 844],
  [844, 390],
  [1280, 720],
] as const;

const click = (page: Page, name: string) => page.getByRole('button', { name, exact: true }).click();

for (const [width, height] of SIZES) {
  test.describe(`${width}x${height}`, () => {
    test.use({ viewport: { width, height }, hasTouch: width < 1000, isMobile: width < 1000 });

    test('no overflow and no console errors on any screen', async ({ page }) => {
      const errors = watchErrors(page);
      await open(page);
      const check = async (where: string) => expect(await overflow(page), where).toEqual([]);
      await check('title');
      await click(page, 'How to play');
      await check('how to play');
      await click(page, 'Back');
      await click(page, 'Settings');
      await check('settings');
      await click(page, 'Back');
      await click(page, 'Puzzles');
      await check('puzzles');
      await page.getByRole('button', { name: /^Puzzle 1:/ }).click();
      await check('puzzle');
      await page.locator('#pause').click();
      await check('paused');
      await click(page, 'Quit to title');
      for (const name of ['Learn', 'Endless']) {
        await click(page, name);
        await check(name);
        const button = await page.locator('#pause').boundingBox();
        expect(button!.height).toBeGreaterThanOrEqual(44);
        expect(button!.y + button!.height).toBeLessThanOrEqual(height + 0.5);
        await page.locator('#pause').click();
        await click(page, 'Quit to title');
      }
      expect(errors).toEqual([]);
    });
  });
}
