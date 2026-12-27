/**
 * The phone's bottom chrome (found on an iPhone): the bar (Find, Scan and ⋯ with the box-first
 * layout; the tab bar with its Capture button raised 24 px above it without) and the home indicator.
 * What scrolls must end clear of all three. The geometry itself is checked in Chromium's iPhone
 * emulation (the phone pass, e2e/phone-bar.spec.ts); this holds the classes that make it.
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ownerScenario } from '@/api/mock/fixtures';
import { setBoxFirst } from '@/lib/prefs';
import { findHeading, pathOf, renderApp } from '@/test/app';
import { expectLogicalOnly } from '@/test/render';

// Whole-app renders under a parallel run can pass the 5 s default.
vi.setConfig({ testTimeout: 15_000 });

afterEach(() => setBoxFirst(true));

const bar = () => {
  const found = document.querySelector<HTMLElement>('[data-tab-bar]');
  if (!found) throw new Error('no bottom bar');
  return found;
};
const labels = (el: HTMLElement) =>
  within(el)
    .getAllByRole('link')
    .map((l) => l.textContent);

describe("the phone's bottom edge", () => {
  it('pads every page past the raised Capture button and the safe area', async () => {
    await renderApp('/inbox');
    await findHeading('Inbox');
    const body = document.querySelector('[data-slot="page-body"]');
    expect(body?.className).toContain('pb-[calc(6rem+env(safe-area-inset-bottom))]');
    expect(body?.className).toContain('md:pb-10');
    // The tab bar is what the bottom strip (iOS Liquid Glass) looks for.
    const bar = screen
      .getAllByRole('navigation', { name: 'Main' })
      .find((n) => n.hasAttribute('data-tab-bar'));
    expect(bar).toBeDefined();
  });

  it('stops a focused control clear of the bar, on a phone only', () => {
    // Read from disk: vitest hands CSS imports back empty (styles/status-bar.test.ts).
    const here = dirname(fileURLToPath(import.meta.url));
    const css = readFileSync(join(here, '../../styles/index.css'), 'utf8');
    expect(css).toMatch(
      /@media \(max-width: 767\.98px\) \{\s+html:has\(\[data-tab-bar\]\) \{\s+scroll-padding-block-end: calc\(6rem \+ env\(safe-area-inset-bottom\)\);/,
    );
  });
});

describe('the box-first bar', () => {
  it('has Find, Scan and ⋯, and marks the one you are on', async () => {
    const { user, router } = await renderApp('/inbox');
    await findHeading('Inbox');
    expect(labels(bar())).toEqual(['Find', 'Scan']);
    const find = within(bar()).getByRole('link', { name: 'Find' });
    const more = within(bar()).getByRole('button', { name: 'More' });
    expect(find).toHaveAttribute('href', '/search');
    expect(within(bar()).getByRole('link', { name: 'Scan' })).toHaveAttribute('href', '/scan');
    // The Inbox is behind ⋯.
    expect(more).toHaveAttribute('aria-current', 'true');
    expect(find).not.toHaveAttribute('aria-current');

    await user.click(find);
    await waitFor(() => expect(pathOf(router)).toBe('/search'));
    expect(within(bar()).getByRole('link', { name: 'Find' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    expect(within(bar()).getByRole('button', { name: 'More' })).not.toHaveAttribute('aria-current');
    expectLogicalOnly();
  });

  it('keeps the rest in the ⋯ sheet, Home first, and a row closes it and goes there', async () => {
    const { user, router } = await renderApp('/inbox');
    await findHeading('Inbox');
    await user.click(within(bar()).getByRole('button', { name: 'More' }));
    const sheet = await screen.findByRole('dialog', { name: 'More' });
    expect(
      within(sheet)
        .getAllByRole('link')
        .map((l) => [l.textContent, l.getAttribute('href')]),
    ).toEqual([
      ['Home', '/'],
      ['Capture', '/capture'],
      ['Inbox', '/inbox'],
      ['More', '/more'],
    ]);
    expect(within(sheet).getByRole('link', { name: 'Inbox' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    expect(within(sheet).getByRole('link', { name: 'Home' })).not.toHaveAttribute('aria-current');

    await user.click(within(sheet).getByRole('link', { name: 'Home' }));
    await waitFor(() => expect(pathOf(router)).toBe('/'));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(await findHeading('Home')).toBeInTheDocument();
  });

  it('has no Inbox for someone who only views', async () => {
    const state = ownerScenario();
    for (const l of state.locations) l.role = 'viewer';
    const { user } = await renderApp('/more', { state });
    await findHeading('More');
    await user.click(within(bar()).getByRole('button', { name: 'More' }));
    const sheet = await screen.findByRole('dialog', { name: 'More' });
    await waitFor(() => expect(labels(sheet)).toEqual(['Home', 'Capture', 'More']));
  });

  it('with the layout off, the tab bar is as it was', async () => {
    setBoxFirst(false);
    await renderApp('/inbox');
    await findHeading('Inbox');
    expect(labels(bar())).toEqual(['Home', 'Search', 'Capture', 'Inbox', 'More']);
    expect(within(bar()).queryByRole('button')).toBeNull();
    // Not `flat`: the map leaves room for the raised Capture button.
    expect(bar()).toHaveAttribute('data-tab-bar', '');
  });
});
