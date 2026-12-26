import { expect, test, type Page } from '@playwright/test';
import { createHandler, type DailyFinished } from '../../services/intake/handler';
import type { ScoreSubmission } from '../../src/app/scoreMessage';
import { finishTimed, screen, setDate, watchErrors } from './helpers';

/** The build with a scores address, and the address it was given (see playwright.config.ts). */
const SITE = 'http://localhost:4174/?seed=123&debug&draw=60000';
const SCORES = 'https://scores.example.test/daily-scores';

test.use({ serviceWorkers: 'block' });

const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name, exact: true });

async function open(page: Page, url = SITE) {
  await page.goto(url);
  await page.waitForFunction(() => !!window.__pokerCrash);
}

/** Answers for the score service; `answer` may be changed as the test goes. */
async function service(page: Page) {
  const posts: ScoreSubmission[] = [];
  const answer = { status: 202, hold: undefined as Promise<void> | undefined };
  await page.route(SCORES, async (route) => {
    posts.push(route.request().postDataJSON() as ScoreSubmission);
    await answer.hold;
    await route.fulfill({
      status: answer.status,
      headers: { 'access-control-allow-origin': '*' },
      contentType: 'application/json',
      body: JSON.stringify(answer.status < 300 ? { ok: true, score: 0 } : { ok: false, error: 'no' }),
    });
  });
  return { posts, answer };
}

async function playToday(page: Page) {
  await page.getByRole('button', { name: /^Daily Tide #/ }).click();
  await button(page, 'Play').click();
  await finishTimed(page);
}


test('a run saved, reloaded and resumed posts by itself, and the score service accepts it', async ({ page }) => {
  const errors = watchErrors(page);
  const { posts } = await service(page);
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

test('each day posts once, in the background, and the game says nothing of it', async ({ page }) => {
  const errors = watchErrors(page);
  const { posts, answer } = await service(page);
  const silent = async () => expect(await page.locator('body').evaluate((body) => body.outerHTML)).not.toMatch(/discord/i);
  await setDate(page, '2027-01-10');
  await open(page);
  await page.getByRole('button', { name: /^Daily Tide #/ }).click();
  await silent();
  await button(page, 'Play').click();
  // The first try fails; another follows by itself.
  answer.status = 503;
  await finishTimed(page);
  await expect(page.locator('#over-title')).toBeVisible();
  await expect.poll(() => posts.length).toBe(1);
  await silent();
  answer.status = 202;
  await button(page, 'Title').click();
  await expect.poll(() => posts.length, { timeout: 10_000 }).toBe(2);
  expect(posts[1]).toEqual(posts[0]);
  await button(page, 'Settings').click();
  await silent();

  await setDate(page, '2027-01-11');
  await open(page);
  await playToday(page);
  await expect.poll(() => posts.map((p) => p.day)).toEqual([16, 16, 17]);
  // The browser's own note of the first try.
  expect(errors).toEqual([expect.stringContaining('503')]);
});

test('a build with no scores address sends nothing', async ({ page }) => {
  const errors = watchErrors(page);
  const requests: string[] = [];
  page.on('request', (request) => {
    if (request.method() !== 'GET' || !request.url().startsWith('http://localhost:4173/')) requests.push(request.url());
  });
  await setDate(page, '2027-01-10');
  await open(page, './?debug&draw=60000');
  await playToday(page);
  await expect(page.locator('#over-title')).toBeVisible();
  expect(requests).toEqual([]);
  expect(errors).toEqual([]);
});
