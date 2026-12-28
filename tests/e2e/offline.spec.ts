import { expect, test } from '@playwright/test';
import { DRAWN_URL, open, watchErrors } from './helpers';

test('settings persist, and the game reloads offline', async ({ page, context }) => {
  const errors = watchErrors(page);
  await open(page, DRAWN_URL);
  await page.getByRole('button', { name: 'Settings' }).click();
  await page.getByRole('button', { name: 'High contrast: off' }).click();
  await page.getByRole('button', { name: 'Buttons: right-handed' }).click();
  await page.getByRole('slider', { name: 'Effects volume' }).fill('30');
  await page.getByRole('button', { name: 'Reset progress' }).click();
  await page.getByRole('button', { name: 'Keep them' }).click();
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => {}));

  await context.setOffline(true);
  await page.reload();
  await page.waitForFunction(() => !!window.__pokerCrash);
  expect(await page.evaluate(() => window.__pokerCrash.getSave().settings)).toMatchObject({
    highContrast: true,
    hand: 'left',
    effects: 30,
  });
  await page.getByRole('button', { name: 'Endless' }).click();
  expect(await page.evaluate(() => window.__pokerCrash.getScreen())).toBe('playing');
  expect(errors).toEqual([]);
});
