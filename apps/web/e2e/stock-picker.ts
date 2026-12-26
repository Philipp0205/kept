/** The label builder's stock picker, for the specs that choose or read a stock on /labels. */
import type { Page } from '@playwright/test';

/**
 * Opens the "Label stock" list if it is collapsed, and returns it. The picker starts on the stock
 * in use alone, with "Change" beside it, and collapses again once another stock is picked
 * (components/labels/stock-picker.tsx).
 */
export async function openStockList(page: Page) {
  const stocks = page.getByRole('radiogroup', { name: 'Label stock' });
  const change = page.getByRole('button', { name: 'Change', exact: true });
  // One or the other, once the builder has loaded (within the test's own timeout).
  await stocks.or(change).waitFor();
  if (!(await stocks.isVisible())) await change.click();
  await stocks.waitFor();
  return stocks;
}

/**
 * Collapses the "Label stock" list with "Done" if it is still open, keeping the stock in use:
 * checking the stock already chosen changes nothing, so the list stays open after it.
 */
export async function closeStockList(page: Page) {
  const stocks = page.getByRole('radiogroup', { name: 'Label stock' });
  if (await stocks.isVisible())
    await page.getByRole('button', { name: 'Done', exact: true }).click();
  await stocks.waitFor({ state: 'hidden' });
}
