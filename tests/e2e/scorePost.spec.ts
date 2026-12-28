import { expect, test, type Page } from '@playwright/test';
import { createHandler, type DailyFinished } from '../../services/intake/handler';
import type { ScoreSubmission } from '../../src/app/scoreMessage';
import { finishTimed, screen, setDate, watchErrors } from './helpers';

/** The build with a scores address, and the address it was given (see playwright.config.ts). */
const SITE = 'http://localhost:4174/?seed=123&debug&draw=off';
const SCORES = 'https://scores.example.test/daily-scores';

test.use({ serviceWorkers: 'block' });

const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name, exact: true });

async function open(page: Page, url = SITE) {
  await page.goto(url);
  await page.waitForFunction(() => !!window.__pokerCrash);
}

/** Answers for the score service, and keeps what was posted to it. */
async function service(page: Page) {
  const posts: ScoreSubmission[] = [];
  await page.route(SCORES, async (route) => {
    posts.push(route.request().postDataJSON() as ScoreSubmission);
    await route.fulfill({
      status: 202,
      headers: { 'access-control-allow-origin': '*' },
      contentType: 'application/json',
      body: JSON.stringify({ ok: true, score: 0 }),
    });
  });
  return posts;
}

test('a run saved, reloaded and resumed posts by itself, and the score service accepts it', async ({ page }) => {
  const errors = watchErrors(page);
  const posts = await service(page);
  await setDate(page, '2027-01-10');
  await open(page);
  await page.evaluate(() => window.__pokerCrash.pauseLoop(true));
  await page.getByRole('button', { name: /^Daily Tide #16/ }).click();
  await button(page, 'Play').click();
  const play = (ticks: number) =>
    page.evaluate((n) => {
      for (let i = 0; i < n; i += 30) {
        window.__pokerCrash.step(30);
        dispatchEvent(new KeyboardEvent('keydown', { code: i % 60 ? 'KeyD' : 'KeyA' }));
        dispatchEvent(new KeyboardEvent('keydown', { code: 'ArrowRight' }));
      }
    }, ticks);
  await play(600);
  await page.keyboard.press('Escape');

  await open(page);
  await page.evaluate(() => window.__pokerCrash.pauseLoop(true));
  await page.getByRole('button', { name: /^Daily Tide #16/ }).click();
  await button(page, 'Resume').click();
  expect(await page.evaluate(() => window.__pokerCrash.getReplay().ticks)).toBe(600);
  // Played out for real, so that the inputs and the board agree.
  await play(600);
  await page.evaluate(() => window.__pokerCrash.step(20_000));
  await expect(page.locator('#over-title')).toBeVisible();
  const score = await page.evaluate(() => window.__pokerCrash.getState().score);

  expect(await screen(page)).toBe('over');
  await expect(button(page, 'Share')).toBeFocused();
  await expect.poll(() => posts.length).toBe(1);
  // Inputs from both sides of the reload.
  expect([posts[0]!.commands[0]!.tick < 600, posts[0]!.commands.at(-1)!.tick >= 600]).toEqual([true, true]);

  const published: DailyFinished[] = [];
  const handler = createHandler({
    now: () => new Date('2027-01-10T12:00:00'),
    store: { increment: async () => true, putNew: async () => true, delete: async () => {} },
    publish: async (message) => void published.push(message),
    limits: { attemptsPerIp: 1, postsPerDay: 1 },
    log: () => {},
  });
  const result = await handler({ body: JSON.stringify(posts[0]), requestContext: { http: { sourceIp: '203.0.113.7' } } });
  expect([result.statusCode, JSON.parse(result.body)]).toEqual([202, { ok: true, score }]);
  expect(published).toMatchObject([{ day: 16, score }]);

  // Practice is never posted.
  await button(page, 'Practice this tide').click();
  await finishTimed(page);
  await expect(page.locator('#over-title')).toBeVisible();
  expect(posts).toHaveLength(1);
  expect(errors).toEqual([]);
});
