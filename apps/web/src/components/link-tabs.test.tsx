/**
 * A tab strip on a narrow phone: one row that scrolls sideways, the current tab in view with the
 * row opening just before a tab, and a fade at the edge with more behind it. jsdom has no layout,
 * so the widths are given: tabs of `widths`, 4 px apart, in a strip of `width`.
 */
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router';
import { act, fireEvent, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { expectLogicalOnly, renderUI } from '@/test/render';
import { LinkTabs } from './link-tabs';

const GAP = 4;
/** The tabs start at 0, 74, 178, 262, 356, 460, 524, 618 and 712; the row is 842 long. */
const WIDTHS = [70, 100, 80, 90, 100, 60, 90, 90, 130];
const PHONE = 358;

const startOf = (widths: number[], i: number) =>
  widths.slice(0, i).reduce((sum, w) => sum + w + GAP, 0);

function layout(width: number, { widths = WIDTHS, rtl = false } = {}) {
  const row = startOf(widths, widths.length) - GAP;
  const isStrip = (el: Element | null) => el?.parentElement?.tagName === 'NAV';
  vi.spyOn(Element.prototype, 'clientWidth', 'get').mockImplementation(function (this: Element) {
    return isStrip(this) ? width : 0;
  });
  vi.spyOn(Element.prototype, 'scrollWidth', 'get').mockImplementation(function (this: Element) {
    return isStrip(this) ? Math.max(width, row) : 0;
  });
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
    const strip = this.parentElement;
    if (!strip || !isStrip(strip)) return new DOMRect(0, 0, width, 44);
    const i = [...strip.children].indexOf(this);
    const w = widths[i] ?? 0;
    const from = startOf(widths, i);
    return new DOMRect((rtl ? width - from - w : from) - strip.scrollLeft, 0, w, 44);
  });
}

async function show(current: number, { count = WIDTHS.length, locale = 'en' as 'en' | 'ar' } = {}) {
  const tabs = Array.from({ length: count }, (_, i) => ({
    key: String(i),
    label: `Tab ${i}`,
    link: { to: `/${i}` } as never,
  }));
  const root = createRootRoute();
  const page = createRoute({
    getParentRoute: () => root,
    path: '/$tab',
    component: () => <LinkTabs label="Account" tabs={tabs} />,
  });
  const router = createRouter({
    routeTree: root.addChildren([page]),
    history: createMemoryHistory({ initialEntries: [`/${current}`] }),
  });
  await renderUI(<RouterProvider router={router as never} />, { locale });
  const nav = await screen.findByRole('navigation', { name: 'Account' });
  const go = (i: number) => act(() => router.navigate({ to: `/${i}` } as never));
  return { nav, strip: nav.firstElementChild as HTMLElement, go };
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('a tab strip', () => {
  it('scrolls sideways in one row: a tab never shrinks or wraps', async () => {
    const { nav, strip } = await show(0);
    expect(nav).toHaveClass('min-w-0');
    expect(strip).toHaveClass('overflow-x-auto');
    expect(strip.children).toHaveLength(WIDTHS.length);
    for (const tab of strip.children) expect(tab).toHaveClass('shrink-0', 'whitespace-nowrap');
    expectLogicalOnly(document.body);
  });

  it('has no fade and stays put while every tab fits', async () => {
    layout(1000);
    const { strip } = await show(8);
    expect(strip.scrollLeft).toBe(0);
    expect(strip.style.maskImage).toBe('');
  });

  it('fades the edge with more tabs behind it, as it scrolls', async () => {
    layout(PHONE);
    const { strip } = await show(0);
    expect(strip.scrollLeft).toBe(0);
    expect(strip.style.maskImage).toBe('linear-gradient(to right, black, black 92%, transparent)');
    strip.scrollLeft = 200;
    fireEvent.scroll(strip);
    expect(strip.style.maskImage).toBe(
      'linear-gradient(to right, transparent, black 8%, black 92%, transparent)',
    );
    strip.scrollLeft = 842 - PHONE;
    fireEvent.scroll(strip);
    expect(strip.style.maskImage).toBe('linear-gradient(to right, transparent, black 8%, black)');
  });

  it('opens just before a tab, not on a sliver of one, with the current tab whole', async () => {
    layout(PHONE);
    const { strip } = await show(7);
    // 374 would do for the current tab, but cuts through the fifth; the sixth starts at 460.
    expect(strip.scrollLeft).toBe(460 - 12);
    const tab = strip.querySelector('[aria-current=page]') as HTMLElement;
    expect(tab).toHaveTextContent('Tab 7');
    expect(tab.getBoundingClientRect().right).toBeLessThanOrEqual(PHONE - 24);
  });

  it('goes back to just before an earlier tab, and stays put for one in view', async () => {
    layout(PHONE);
    const { strip, go } = await show(7);
    await go(5);
    expect(strip.scrollLeft).toBe(460 - 12);
    await go(4);
    expect(strip.scrollLeft).toBe(356 - 12);
    await go(0);
    expect(strip.scrollLeft).toBe(0);
  });

  describe('when the font loads late and narrows the tabs', () => {
    const narrower = WIDTHS.map((w) => w - 4);
    let loaded = () => {};

    beforeEach(() => {
      const ready = new Promise<void>((resolve) => {
        loaded = resolve;
      });
      Object.defineProperty(document, 'fonts', {
        configurable: true,
        value: { status: 'loading', ready },
      });
    });

    afterEach(() => {
      Reflect.deleteProperty(document, 'fonts');
    });

    it('lines up again', async () => {
      layout(PHONE);
      const { strip } = await show(7);
      expect(strip.scrollLeft).toBe(460 - 12);
      layout(PHONE, { widths: narrower });
      await act(async () => loaded());
      expect(strip.scrollLeft).toBe(startOf(narrower, 5) - 12);
    });

    it('leaves the row where the reader scrolled it', async () => {
      layout(PHONE);
      const { strip } = await show(7);
      strip.scrollLeft = 100;
      layout(PHONE, { widths: narrower });
      await act(async () => loaded());
      expect(strip.scrollLeft).toBe(100);
    });
  });

  it('stops at the end of the row for the last tab', async () => {
    layout(PHONE);
    const { strip } = await show(8);
    expect(strip.scrollLeft).toBe(842 - PHONE);
  });

  it('shows the end of a tab wider than the strip', async () => {
    const widths = [70, 400, 90];
    layout(PHONE, { widths });
    const { strip } = await show(1, { count: widths.length });
    expect(strip.scrollLeft).toBe(74 + 400 - PHONE + 24);
  });

  it('mirrors in Arabic', async () => {
    layout(PHONE, { rtl: true });
    const { strip, go } = await show(7, { locale: 'ar' });
    expect(strip.scrollLeft).toBe(-(460 - 12));
    expect(strip.style.maskImage).toBe(
      'linear-gradient(to left, transparent, black 8%, black 92%, transparent)',
    );
    await go(4);
    expect(strip.scrollLeft).toBe(-(356 - 12));
  });
});
