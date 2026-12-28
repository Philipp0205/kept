/**
 * The phone's bottom bar with the box-first layout (components/app-shell.tsx ActionBar), on the
 * seeded `homebox` instance (e2e/instances.ts), behind HTTPS. It changes nothing on the server.
 *
 * - Find opens Search, Scan the scanner, and More a sheet with Home, Capture, Inbox and More; Back
 *   from where a row went is one press.
 * - With the layout off, the five tabs are back.
 * - A field that takes focus under either bar scrolls clear of it (the sheet template's Gap down).
 *
 *   KEPT_E2E_INSTANCES=homebox pnpm --filter @kept/web exec playwright test phone-bar.spec.ts
 */
import { type Page, test } from '@playwright/test';
import { HOMEBOX_INSTANCE } from './instances';
import { axe, expect, IBRAHIM, onlyOn, people } from './tls-people';

const { BASE, person } = people(HOMEBOX_INSTANCE);

test.use({ baseURL: BASE, ignoreHTTPSErrors: true });

const bar = (page: Page) => page.getByRole('navigation', { name: 'Main' });
const boxFirstOff = () => localStorage.setItem('kept.boxFirst', 'off');

test('Find, Scan and More: the sheet has the rest, and Home goes home', async ({ browser }) => {
  onlyOn('phone');
  const { context, page } = await person(browser, IBRAHIM);
  await page.goto('/inbox');
  await expect(page.getByRole('heading', { name: 'Inbox', level: 1 })).toBeVisible();
  await expect(bar(page).getByRole('link')).toHaveText(['Find', 'Scan']);

  await bar(page).getByRole('link', { name: 'Find' }).click();
  await expect(page).toHaveURL(/\/search$/);
  await expect(bar(page).getByRole('link', { name: 'Find' })).toHaveAttribute(
    'aria-current',
    'page',
  );

  await bar(page).getByRole('button', { name: 'More' }).click();
  const sheet = page.getByRole('dialog', { name: 'More' });
  await expect(sheet.getByRole('link')).toHaveText(['Home', 'Capture', 'Inbox', 'More']);
  await axe(page, 'the More sheet');
  await sheet.getByRole('link', { name: 'Home' }).click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole('heading', { name: 'Home', level: 1 })).toBeVisible();
  await expect(sheet).toBeHidden();
  await axe(page, 'Home, with the bar');
  await page.goBack();
  await expect(page).toHaveURL(/\/search$/);
  await page.goBack();
  await expect(page).toHaveURL(/\/inbox$/);

  await bar(page).getByRole('link', { name: 'Scan' }).click();
  await expect(page).toHaveURL(/\/scan$/);
  await expect(page.getByRole('heading', { name: 'Scan', level: 1 })).toBeVisible();
  await context.close();
});

test('with the box-first layout off, the tab bar is back', async ({ browser }) => {
  onlyOn('phone');
  const { context, page } = await person(browser, IBRAHIM, boxFirstOff);
  await page.goto('/');
  await expect(bar(page).getByRole('link')).toHaveText([
    'Home',
    'Search',
    'Capture',
    'Inbox',
    'More',
  ]);
  await expect(bar(page).getByRole('button')).toHaveCount(0);
  await bar(page).getByRole('link', { name: 'Search' }).click();
  await expect(page).toHaveURL(/\/search$/);
  await context.close();
});

for (const [name, init] of [
  ['the box-first bar', undefined],
  ['the tab bar', boxFirstOff],
] as const) {
  test(`a field that takes focus under ${name} scrolls clear of it`, async ({ browser }) => {
    onlyOn('phone');
    const { context, page } = await person(browser, IBRAHIM, init);
    await page.goto('/settings/account/labels');
    await page.getByRole('button', { name: 'New sheet template' }).click();
    await page.getByRole('button', { name: 'Advanced' }).click();
    const field = page.getByRole('textbox', { name: 'Gap down' });
    await expect(field).toBeVisible();
    // The field at the very bottom of the screen, under the bar.
    await field.evaluate((el) => {
      window.scrollBy(0, el.getBoundingClientRect().bottom - window.innerHeight + 4);
    });
    const top = await bar(page).evaluate((el) => el.getBoundingClientRect().top);
    const bottom = () => field.evaluate((el) => el.getBoundingClientRect().bottom);
    expect(await bottom()).toBeGreaterThan(top);
    await field.focus();
    await expect.poll(bottom).toBeLessThanOrEqual(top);
    await context.close();
  });
}
