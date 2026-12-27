import { expect, test, type Browser, type Page } from '@playwright/test';
import { addPad, open, padFocus, press, screen, URL, watchErrors } from './helpers';

const player = async (browser: Browser, errors: string[][]): Promise<Page> => {
  const page = await (await browser.newContext()).newPage();
  errors.push(watchErrors(page));
  return page;
};

/** Makes a room and returns its code. */
async function host(page: Page) {
  await open(page);
  await page.getByRole('button', { name: /^Versus/ }).click();
  await page.getByRole('button', { name: 'Create a room' }).click();
  await expect(page.locator('#room-code')).toHaveText(/^[A-Z]{4}$/);
  return page.locator('#room-code').textContent() as Promise<string>;
}

const coming = (page: Page) => page.evaluate(() => window.__pokerCrash.getState().incoming?.waiting.length ?? 0);
const inPlay = (page: Page) => expect.poll(() => page.evaluate(() => window.__pokerCrash.getState().tick)).toBeGreaterThan(0);

test('two players join by code, one tops out, and they play again', async ({ browser }) => {
  const errors: string[][] = [];
  const [a, b] = [await player(browser, errors), await player(browser, errors)];
  const code = await host(a);
  await open(b);
  await b.getByRole('button', { name: /^Versus/ }).click();
  await b.getByRole('button', { name: 'Join a room' }).click();
  await b.keyboard.type(code.toLowerCase());
  await b.keyboard.press('Enter');
  await expect.poll(() => screen(a)).toBe('playing');
  await expect.poll(() => screen(b)).toBe('playing');
  await inPlay(a);
  await inPlay(b);

  // The same rows rise for both, and each sees the other's board.
  const next = (page: Page) => page.evaluate(() => window.__pokerCrash.getReplay().seed);
  expect(await next(a)).toBe(await next(b));

  // The tide is not held by a menu: run one board until it tops out.
  await a.keyboard.press('Escape');
  await expect(a.getByText('The tide keeps rising while this is open.')).toBeVisible();
  await a.evaluate(() => window.__pokerCrash.step(20_000));
  await expect.poll(() => screen(a)).toBe('over');
  await expect.poll(() => screen(b)).toBe('over');
  await expect(a.locator('#over-title')).toHaveText('You lose');
  await expect(b.locator('#over-title')).toHaveText('You win!');

  await a.getByRole('button', { name: 'Rematch' }).click();
  await b.getByRole('button', { name: 'Rematch' }).click();
  await expect.poll(() => screen(a)).toBe('playing');
  await expect.poll(() => screen(b)).toBe('playing');

  // Leaving hands the other the match.
  await a.keyboard.press('Escape');
  await a.getByRole('button', { name: 'Leave match' }).click();
  await expect(b.locator('#over-title')).toHaveText('You win!');
  expect(await coming(b)).toBe(0);
  expect(errors.flat()).toEqual([]);
});

test('an invite link fills the code, and a wrong one is explained', async ({ browser }) => {
  const errors: string[][] = [];
  const [a, b] = [await player(browser, errors), await player(browser, errors)];
  const code = await host(a);
  const wrong = code === 'BBBB' ? 'CCCC' : 'BBBB';
  await b.goto(`${URL}&room=${wrong}`);
  await b.getByRole('button', { name: 'Join', exact: true }).click();
  await expect(b.getByRole('alert')).toHaveText('No room has that code. Check it with your friend.');
  await b.goto(`${URL}&room=${code}`);
  await expect(b.locator('#join-slots')).toHaveText(code);
  await b.getByRole('button', { name: 'Join', exact: true }).click();
  await expect.poll(() => screen(a)).toBe('playing');
  expect(errors.flat()).toEqual([]);
});

test('a controller can type a code', async ({ page }) => {
  await addPad(page);
  await open(page);
  await padFocus(page, 'Versus Play a friend');
  await press(page, 'a');
  await padFocus(page, 'Join a room');
  await press(page, 'a');
  for (let i = 0; i < 4; i++) await press(page, 'a');
  await expect(page.locator('#join-slots')).toHaveText(/^[A-Z]{4}$/);
  await press(page, 'b');
  await expect(page.locator('#join-slots')).toHaveText(/^[A-Z]{3}$/);
});
