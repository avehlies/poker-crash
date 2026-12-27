import { expect, test } from '@playwright/test';
import { TUTORIAL } from '../../src/levels/tutorial';
import { addPad, open, padTo, press, screen, step, watchErrors } from './helpers';

test('the tutorial can be finished with a controller only', async ({ page }) => {
  const errors = watchErrors(page);
  await addPad(page);
  await open(page);
  await press(page, 'a'); // Learn has the focus on a first launch.
  expect(await screen(page)).toBe('playing');
  const tutorial = () => page.evaluate(() => window.__pokerCrash.getTutorial());

  for (const [index, lesson] of TUTORIAL.entries()) {
    expect((await tutorial()).index, lesson.id).toBe(index);
    await expect(page.locator('#coach-title')).toContainText(lesson.title);
    await expect(page.locator('#guide')).toBeVisible();
    if (lesson.swellTarget) {
      await expect(page.locator('#coach-text')).toContainText('press Y');
      // Sliding is off on this step.
      await padTo(page, lesson.swellTarget.col, lesson.swellTarget.row);
      await press(page, 'x');
      expect(await page.evaluate(() => window.__pokerCrash.getState().moves)).toBe(0);
      await press(page, 'y');
    } else {
      for (const move of lesson.solution) {
        await padTo(page, move.col, move.row);
        await press(page, move.dir < 0 ? 'x' : 'b');
        await step(page, 90);
      }
    }
    await step(page, 400);
  }
  await expect(page.locator('#over-title')).toContainText('ready');
  expect(await page.evaluate(() => window.__pokerCrash.getSave().progress.tutorialDone)).toBe(true);
  expect(errors).toEqual([]);
});
