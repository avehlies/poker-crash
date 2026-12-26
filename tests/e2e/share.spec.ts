import { expect, test, type Page } from '@playwright/test';
import { addPad, finishTimed, open, press, screen, setDate, step, URL, watchErrors } from './helpers';

const BASE = 'http://localhost:4173/';

/** Keeps what is copied, or refuses every way of copying. */
const stubCopy = (page: Page, works = true) =>
  page.addInitScript((ok) => {
    const writeText = async (text: string) => {
      if (!ok) throw new Error('refused');
      Object.assign(window, { __copied: text });
    };
    Object.defineProperty(navigator, 'clipboard', { value: { writeText } });
    if (!ok) document.execCommand = () => false;
  }, works);

const copied = (page: Page) => page.evaluate(() => (window as unknown as { __copied?: string }).__copied);
const setScore = (page: Page, score: number) => page.evaluate((n) => (window.__pokerCrash.getState().score = n), score);
const pauseLoop = (page: Page) => page.evaluate(() => window.__pokerCrash.pauseLoop(true));
const tiles = (page: Page) =>
  page.evaluate(() => {
    const { board, nextRow } = window.__pokerCrash.getState();
    return [...board, ...nextRow].map((t) => (t ? `${t.rank}-${t.suit}` : ''));
  });

async function visit(page: Page, query: string) {
  await page.goto(`${BASE}?${query}&debug&draw=60000`);
  await page.waitForFunction(() => !!window.__pokerCrash);
}

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });

test('a daily run is copied with a controller, and a friend takes it on and beats it', async ({ page, browser }) => {
  const errors = watchErrors(page);
  await setDate(page, '2027-01-10');
  await stubCopy(page);
  await addPad(page);
  await open(page);
  await pauseLoop(page);
  await page.getByRole('button', { name: /^Daily Tide #16/ }).click();
  await press(page, 'a');
  expect(await screen(page)).toBe('playing');
  const dealt = await tiles(page);
  await setScore(page, 1200);
  await finishTimed(page);
  await expect(button(page, 'Share')).toBeFocused();
  // Without a share sheet, one button does both.
  await expect(button(page, 'Copy text')).toHaveCount(0);
  await press(page, 'a');
  await expect(page.locator('.panel[data-screen="over"] .shared')).toHaveText('Copied! Paste it in a text or Slack.');
  await expect(page.locator('#announce')).toHaveText('Copied! Paste it in a text or Slack.');
  const link = `${BASE}?c=1-daily-16-1200`;
  // The score was set by hand, so no stretch scored it.
  const text = `Poker Crash 🌊 Daily Tide #16\n💧💧💧💧💧💧\n1,200 points\nCan you beat it? ${link}`;
  expect(await copied(page)).toBe(text);

  // Another screen forgets it; the daily screen shares the same.
  await button(page, 'Calendar').click();
  await expect(page.locator('.shared:not(:empty)')).toHaveCount(0);
  await page.evaluate(() => Object.assign(window, { __copied: '' }));
  await button(page, 'Share').click();
  await expect(page.locator('.panel[data-screen="daily"] .shared')).toContainText('Copied');
  expect(await copied(page)).toBe(text);
  await page.getByRole('button', { name: /^January 9,/ }).click();
  await expect(page.locator('.shared:not(:empty)')).toHaveCount(0);
  await expect(button(page, 'Share')).toHaveCount(0);

  const context = await browser.newContext();
  const friend = await context.newPage();
  const friendErrors = watchErrors(friend);
  await setDate(friend, '2027-01-10');
  await visit(friend, link.split('?')[1]!);
  expect(await screen(friend)).toBe('challenge');
  expect(new globalThis.URL(friend.url()).search).toBe('?debug&draw=60000');
  await expect(friend.locator('#challenge-what')).toHaveText('Daily Tide #16');
  await expect(friend.locator('#challenge-target')).toHaveText('1,200');
  await expect(button(friend, 'Take it on')).toBeFocused();
  await button(friend, 'How to play').click();
  await button(friend, 'Back').click();
  expect(await screen(friend)).toBe('challenge');
  await pauseLoop(friend);
  await button(friend, 'Take it on').click();
  expect(await tiles(friend)).toEqual(dealt);
  await expect(friend.locator('.stat.best')).toHaveText('To beat1200');
  await setScore(friend, 1300);
  await step(friend, 1);
  await expect(friend.locator('#banner')).toHaveText('You’ve passed your friend!');
  await finishTimed(friend);
  await expect(friend.locator('#over-title')).toHaveText('You beat it!');
  await expect(friend.locator('#results')).toContainText('To beat1,200');
  await expect(button(friend, 'Send it back')).toBeFocused();
  await expect(button(friend, 'Calendar')).toBeVisible();

  // Opened again, the day is practice.
  await visit(friend, link.split('?')[1]!);
  await expect(friend.locator('#challenge-note')).toContainText('this run is practice');
  await stubCopy(friend);
  await visit(friend, link.split('?')[1]!);
  await pauseLoop(friend);
  await button(friend, 'Take it on').click();
  await setScore(friend, 1500);
  await finishTimed(friend);
  await button(friend, 'Send it back').click();
  expect(await copied(friend)).toContain('1,500 points in practice');
  expect(errors).toEqual([]);
  expect(friendErrors).toEqual([]);
  await context.close();
});

test('a sprint challenge keeps its seed and target, won or lost', async ({ page }) => {
  const errors = watchErrors(page);
  await stubCopy(page);
  // The link's seed wins over ?seed=.
  await visit(page, 'seed=7&c=1-sprint-4242-5000');
  await expect(page.locator('#challenge-what')).toHaveText('Sprint');
  expect(new globalThis.URL(page.url()).search).toBe('?seed=7&debug&draw=60000');
  await pauseLoop(page);
  await page.keyboard.press('Enter');
  const run = () => page.evaluate(() => [window.__pokerCrash.getReplay().seed, window.__pokerCrash.getMode()]);
  expect(await run()).toEqual([4242, 'sprint']);
  await page.keyboard.press('Escape');
  await button(page, 'Restart').click();
  await expect(page.locator('.stat.best')).toHaveText('To beat5000');
  await setScore(page, 4600);
  await finishTimed(page);
  await expect(page.locator('#over-title')).toHaveText('So close');
  await expect(page.locator('.panel[data-screen="over"] .pim-line')).toHaveText('400 short. The tide will be back.');
  await expect(button(page, 'Try again')).toBeFocused();
  await button(page, 'Send it back').click();
  await expect.poll(() => copied(page)).toContain(`Same tiles, your turn. Can you beat it? ${BASE}?c=1-sprint-4242-4600`);
  await button(page, 'Try again').click();
  expect(await run()).toEqual([4242, 'sprint']);
  await expect(page.locator('.stat.best')).toHaveText('To beat5000');
  expect(await page.evaluate(() => window.__pokerCrash.getSave().progress.bestSprint)).toBe(4600);

  // The title ends it.
  await page.keyboard.press('Escape');
  await button(page, 'Quit to title').click();
  await button(page, 'Sprint (3 min)').click();
  expect((await run())[0]).toBe(7);
  await expect(page.locator('.stat.best dt')).toHaveText('Best');
  await setScore(page, 100);
  await finishTimed(page);
  await expect(button(page, 'Play again')).toBeFocused();
  await expect(button(page, 'Challenge a friend')).toBeVisible();
  expect(errors).toEqual([]);
});

test('bad and early links land on the title; tomorrow’s tide can be taken on', async ({ page }) => {
  const errors = watchErrors(page);
  await setDate(page, '2027-01-31');
  const line = page.locator('.panel[data-screen="title"] .pim-line');
  await visit(page, 'c=9-sprint-1-1');
  expect(await screen(page)).toBe('title');
  await expect(line).toHaveText('That link’s been in the water too long. I can’t read it.');
  await visit(page, 'c=1-daily-39-500');
  expect(await screen(page)).toBe('title');
  await expect(line).toHaveText('That tide hasn’t come in yet.');

  // Day 38 is 1 February, a month the calendar has not reached.
  await visit(page, 'c=1-daily-38-500');
  await button(page, 'Take it on').click();
  await finishTimed(page);
  expect(await page.evaluate(() => window.__pokerCrash.getSave().progress.daily['38'])).toMatchObject({ late: false });
  await button(page, 'Calendar').click();
  await expect(page.locator('#month-name')).toHaveText('February 2027');
  await expect(page.getByRole('button', { name: /^February 1, Daily Tide 38, played/ })).toHaveAttribute('aria-pressed', 'true');
  await button(page, 'Previous month').click();
  await button(page, 'Next month').click();
  await expect(page.locator('#month-name')).toHaveText('February 2027');
  expect(errors).toEqual([]);
});

test('with no way to copy, the text is shown and does not trap the keys', async ({ page }) => {
  const errors = watchErrors(page);
  await stubCopy(page, false);
  await open(page);
  await button(page, 'Sprint (3 min)').click();
  await setScore(page, 800);
  await finishTimed(page);
  const field = page.getByRole('textbox', { name: 'Text to share' });
  const share = button(page, 'Challenge a friend');

  await share.focus();
  await page.keyboard.press('Enter');
  await expect(field).toHaveValue(/^Poker Crash 🌊 Sprint\n💧{6}\n800 points\n.*\?c=1-sprint-123-800$/u);
  await expect(share).toBeFocused();
  await field.focus();
  await page.keyboard.press('ArrowDown');
  await expect(field).not.toBeFocused();

  await share.click();
  await expect(field).toBeFocused();
  expect(await field.evaluate((e: HTMLTextAreaElement) => e.selectionEnd - e.selectionStart)).toBeGreaterThan(40);
  await button(page, 'Play again').click();
  await expect(field).toHaveCount(0);
  expect(errors).toEqual([]);
});

test.describe('on a phone', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  const stubSheet = (page: Page) =>
    page.addInitScript(() => {
      navigator.share = async (data) => void Object.assign(window, { __shared: data });
    });
  const shared = (page: Page) => page.evaluate(() => (window as unknown as { __shared?: ShareData }).__shared);

  test('Share opens the share sheet with the text alone, and Copy text copies', async ({ page }) => {
    const errors = watchErrors(page);
    await stubSheet(page);
    await stubCopy(page);
    await page.goto(URL);
    await page.waitForFunction(() => !!window.__pokerCrash);
    await button(page, 'Endless').tap();
    await setScore(page, 300);
    await page.evaluate(() => {
      for (let i = 0; i < 200 && window.__pokerCrash.getScreen() === 'playing'; i++) window.__pokerCrash.step(100);
    });
    await button(page, 'Challenge a friend').tap();
    const data = (await shared(page))!;
    expect(Object.keys(data)).toEqual(['text']);
    expect(data.text).toMatch(/^Poker Crash 🌊 Endless\n300 points\n.*\?c=1-endless-123-300$/u);
    await expect(page.locator('.shared:not(:empty)')).toHaveCount(0);
    expect(await copied(page)).toBeUndefined();
    await button(page, 'Copy text').tap();
    await expect(page.locator('.panel[data-screen="over"] .shared')).toHaveText('Copied! Paste it in a text or Slack.');
    expect(await copied(page)).toBe(data.text);
    expect(errors).toEqual([]);
  });

  test('a daily result has both buttons, on the results and on its screen', async ({ page }) => {
    const errors = watchErrors(page);
    await stubSheet(page);
    await stubCopy(page);
    await setDate(page, '2027-01-10');
    await page.goto(URL);
    await page.waitForFunction(() => !!window.__pokerCrash);
    await page.getByRole('button', { name: /^Daily Tide #16/ }).tap();
    await expect(button(page, 'Copy text')).toHaveCount(0);
    await button(page, 'Play').tap();
    await setScore(page, 1200);
    await finishTimed(page);
    await button(page, 'Share').tap();
    const { text } = (await shared(page))!;
    await button(page, 'Copy text').tap();
    expect(await copied(page)).toBe(text);

    // Yesterday counted too, so today's tide carries the streak and yesterday's none.
    await page.evaluate(() => {
      const { daily } = window.__pokerCrash.getSave().progress;
      daily['15'] = { ...daily['16']!, stretches: [5000, 0] };
    });
    await button(page, 'Calendar').tap();
    await button(page, 'Copy text').tap();
    await expect(page.locator('.panel[data-screen="daily"] .shared')).toContainText('Copied!');
    expect(await copied(page)).toContain('1,200 points · 2-day streak\n');
    await page.getByRole('button', { name: /^January 9,/ }).tap();
    await button(page, 'Share').tap();
    expect((await shared(page))!.text).toContain('Daily Tide #15\n🐳💧🏖️\n1,200 points\n');
    expect(errors).toEqual([]);
  });
});
