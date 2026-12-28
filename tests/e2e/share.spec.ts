import { expect, test, type Page } from '@playwright/test';
import { finishTimed, open, screen, step, URL, watchErrors } from './helpers';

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
  await page.goto(`${BASE}?${query}&debug&draw=off`);
  await page.waitForFunction(() => !!window.__pokerCrash);
}

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });

test('a sprint is shared, and a friend takes it on and beats it', async ({ page, browser }) => {
  const errors = watchErrors(page);
  await stubCopy(page);
  await open(page);
  await pauseLoop(page);
  await button(page, 'Sprint (3 min)').click();
  const dealt = await tiles(page);
  await setScore(page, 1200);
  await finishTimed(page);
  await button(page, 'Challenge a friend').click();
  const link = `${BASE}?c=1-sprint-123-1200`;
  await expect.poll(() => copied(page)).toContain(`Can you beat it? ${link}`);

  const context = await browser.newContext();
  const friend = await context.newPage();
  const friendErrors = watchErrors(friend);
  await visit(friend, link.split('?')[1]!);
  expect(await screen(friend)).toBe('challenge');
  expect(new globalThis.URL(friend.url()).search).toBe('?debug&draw=off');
  await expect(friend.locator('#challenge-what')).toHaveText('Sprint');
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
  expect(errors).toEqual([]);
  expect(friendErrors).toEqual([]);
  await context.close();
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
  await expect(field).toHaveValue(/^Poker Crash 🌊 Sprint\n💧{6}\n800 points\n.*\?c=1-sprint-123-800(&p=[0-9a-z.]+)?$/u);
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
    expect(data.text).toMatch(/^Poker Crash 🌊 Endless\n300 points\n.*\?c=1-endless-123-300(&p=[0-9a-z.]+)?$/u);
    await expect(page.locator('.shared:not(:empty)')).toHaveCount(0);
    expect(await copied(page)).toBeUndefined();
    await button(page, 'Copy text').tap();
    await expect(page.locator('.panel[data-screen="over"] .shared')).toHaveText('Copied! Paste it in a text or Slack.');
    expect(await copied(page)).toBe(data.text);
    expect(errors).toEqual([]);
  });

});
