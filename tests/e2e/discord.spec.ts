import { expect, test, type Page } from '@playwright/test';
import { createHandler, type DailyFinished } from '../../services/intake/handler';
import type { ScoreSubmission } from '../../src/app/scoreMessage';
import { addPad, finishTimed, overflow, padFocus, press, screen, setDate, watchErrors } from './helpers';

/** The build with a scores address, and the address it was given (see playwright.config.ts). */
const SITE = 'http://localhost:4174/?seed=123&debug&draw=60000';
const SCORES = 'https://scores.example.test/daily-scores';

test.use({ serviceWorkers: 'block' });

const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name, exact: true });
const status = (page: Page) => page.locator('#post-status');
const settings = (page: Page) => page.evaluate(() => window.__pokerCrash.getSave().settings);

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

const notice = (page: Page) => page.locator('#daily-post');
const NOTICE = 'Your score will post to our Discord, with no name.';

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

  await expect(status(page)).toHaveText('Posted to Discord.');
  expect(await screen(page)).toBe('over');
  await expect(button(page, 'Share')).toBeFocused();
  expect(posts).toHaveLength(1);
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
  await expect(status(page)).toHaveText('');
  expect(posts).toHaveLength(1);
  expect(errors).toEqual([]);
});

test('the first run is announced and posts with no prompt, and the next day does too', async ({ page }) => {
  const errors = watchErrors(page);
  const { posts } = await service(page);
  await setDate(page, '2027-01-10');
  await addPad(page);
  await open(page);
  await page.evaluate(() => window.__pokerCrash.pauseLoop(true));
  expect(posts).toEqual([]);
  await page.getByRole('button', { name: /^Daily Tide #/ }).click();
  await expect(notice(page)).toHaveText(NOTICE);
  await button(page, 'Play').click();
  await finishTimed(page);
  await expect(status(page)).toHaveText('Posted to Discord.');
  await expect(page.getByRole('button', { name: /Post to Discord/ })).toHaveCount(0);
  expect(posts.map((p) => p.day)).toEqual([16]);
  // Nothing to say of a played day, or a missed one.
  await padFocus(page, 'Calendar');
  await press(page, 'a');
  await expect(notice(page)).toBeHidden();
  await page.getByRole('button', { name: /^January 9,/ }).click();
  await expect(notice(page)).toBeHidden();

  await setDate(page, '2027-01-11');
  await open(page);
  await playToday(page);
  await expect(status(page)).toHaveText('Posted to Discord.');
  expect(posts.map((p) => p.day)).toEqual([16, 17]);
  expect(errors).toEqual([]);
});

test('a friend’s link announces it too, as no Daily Tide screen is passed', async ({ page }) => {
  await service(page);
  await setDate(page, '2027-01-10');
  await open(page, `${SITE}&c=1-daily-16-500`);
  await expect(page.locator('#challenge-post')).toHaveText(NOTICE);
  await open(page, `${SITE}&c=1-daily-15-500`);
  await expect(page.locator('#challenge-post')).toBeHidden();
});

test('a failure can be tried again, and Settings turns it off and on', async ({ page }) => {
  const { posts, answer } = await service(page);
  await setDate(page, '2027-01-10');
  answer.status = 503;
  await open(page);
  await playToday(page);
  await expect(status(page)).toHaveText('Couldn’t get through, so it isn’t posted yet.');
  // It arrived without taking the focus.
  // Nothing was scored, so there is nothing to share.
  await expect(button(page, 'Calendar')).toBeFocused();
  let release = () => {};
  answer.hold = new Promise<void>((done) => (release = done));
  answer.status = 202;
  await button(page, 'Try again').click();
  await expect(status(page)).toHaveText('Posting to Discord…');
  await expect(button(page, 'Calendar')).toBeFocused();
  await expect(button(page, 'Try again')).toHaveCount(0);
  await button(page, 'Practice this tide').focus();
  release();
  await expect(status(page)).toHaveText('Posted to Discord.');
  await expect(button(page, 'Practice this tide')).toBeFocused();
  expect(posts).toHaveLength(2);
  expect(posts[1]).toEqual(posts[0]);

  // A late answer says nothing about the next game.
  await setDate(page, '2027-01-11');
  await open(page);
  answer.hold = new Promise<void>((done) => (release = done));
  answer.status = 429;
  await playToday(page);
  await button(page, 'Practice this tide').click();
  await finishTimed(page);
  const answered = page.waitForResponse(SCORES);
  release();
  await answered;
  await expect(status(page)).toHaveText('');

  await button(page, 'Title').click();
  await button(page, 'Settings').click();
  await button(page, 'Daily scores to Discord: on').click();
  await expect(button(page, 'Daily scores to Discord: off')).toBeFocused();
  expect(await settings(page)).toMatchObject({ discord: false });
  await button(page, 'Back').click();
  await setDate(page, '2027-01-12');
  await open(page);
  await page.getByRole('button', { name: /^Daily Tide #/ }).click();
  await expect(notice(page)).toBeHidden();
  await button(page, 'Play').click();
  await finishTimed(page);
  await expect(page.locator('#over-title')).toBeVisible();
  await expect(status(page)).toHaveText('');
  expect(posts).toHaveLength(3);

  await button(page, 'Title').click();
  await button(page, 'Settings').click();
  await page.keyboard.press('Enter');
  await button(page, 'Daily scores to Discord: off').click();
  await expect(button(page, 'Daily scores to Discord: on')).toBeFocused();
});

for (const [width, height] of [[375, 667], [390, 844], [844, 390]] as const) {
  test(`the notice and the results fit at ${width}x${height}`, async ({ page }) => {
    await service(page);
    await page.setViewportSize({ width, height });
    await setDate(page, '2027-01-27');
    await open(page);
    await page.getByRole('button', { name: /^Daily Tide #/ }).click();
    await expect(notice(page)).toBeInViewport({ ratio: 1 });
    await expect(button(page, 'Play')).toBeInViewport({ ratio: 1 });
    expect(await overflow(page)).toEqual([]);
    await button(page, 'Play').click();
    await finishTimed(page);
    await expect(status(page)).toContainText('Posted');
    expect(await overflow(page)).toEqual([]);
  });
}

test('a build with no scores address has no trace of it', async ({ page }) => {
  const errors = watchErrors(page);
  const requests: string[] = [];
  page.on('request', (request) => {
    if (request.method() !== 'GET' || !request.url().startsWith('http://localhost:4173/')) requests.push(request.url());
  });
  await setDate(page, '2027-01-10');
  // Even for someone who had it on.
  await page.addInitScript(() => {
    localStorage.setItem('pokerCrash.save', JSON.stringify({ settings: { discord: true } }));
  });
  await open(page, './?debug&draw=60000');
  await button(page, 'Settings').click();
  await expect(page.getByRole('button', { name: /Discord/ })).toHaveCount(0);
  await button(page, 'Back').click();
  await page.getByRole('button', { name: /^Daily Tide #/ }).click();
  await expect(notice(page)).toBeHidden();
  await button(page, 'Play').click();
  await finishTimed(page);
  await expect(page.locator('#over-title')).toBeVisible();
  await expect(page.getByRole('button', { name: /Discord/ })).toHaveCount(0);
  await expect(status(page)).toHaveText('');
  expect(requests).toEqual([]);
  expect(errors).toEqual([]);
});
