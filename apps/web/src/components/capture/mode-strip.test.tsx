/**
 * The mode strip on a narrow phone: one row that scrolls sideways, the chosen mode in view, and a
 * fade at the edge with more behind it. jsdom has no layout, so the widths are given: five chips
 * of 90 px in a strip of `width`.
 */
import type { CaptureMode } from '@kept/shared';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { expectLogicalOnly, renderUI } from '@/test/render';
import { ModeStrip } from './mode-strip';

const CHIP = 90;
const CHIPS = 5 * CHIP;

function layout(width: number, rtl = false) {
  const isStrip = (el: Element) => el.getAttribute('role') === 'radiogroup';
  vi.spyOn(Element.prototype, 'clientWidth', 'get').mockImplementation(function (this: Element) {
    return isStrip(this) ? width : 0;
  });
  vi.spyOn(Element.prototype, 'scrollWidth', 'get').mockImplementation(function (this: Element) {
    return isStrip(this) ? Math.max(width, CHIPS) : 0;
  });
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
    const strip = this.parentElement;
    if (!strip || !isStrip(strip)) return new DOMRect(0, 0, width, 56);
    const from = [...strip.children].indexOf(this) * CHIP;
    const x = (rtl ? width - from - CHIP : from) - strip.scrollLeft;
    return new DOMRect(x, 0, CHIP, 44);
  });
}

async function show(value: CaptureMode, locale: 'en' | 'ar' = 'en') {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  await renderUI(
    <QueryClientProvider client={qc}>
      <ModeStrip value={value} onChange={vi.fn()} />
    </QueryClientProvider>,
    { locale },
  );
  return screen.getByRole('radiogroup');
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('the mode strip', () => {
  it('scrolls sideways in one row: a chip never shrinks or wraps', async () => {
    const strip = await show('thing');
    expect(strip).toHaveClass('overflow-x-auto');
    expect(strip.children).toHaveLength(5);
    for (const chip of strip.children) expect(chip).toHaveClass('shrink-0', 'whitespace-nowrap');
    expectLogicalOnly(document.body);
  });

  it('has no fade and stays put while every mode fits', async () => {
    layout(600);
    const strip = await show('room');
    expect(strip.scrollLeft).toBe(0);
    expect(strip.style.maskImage).toBe('');
  });

  it('fades the edge with more modes behind it, as it scrolls', async () => {
    layout(300);
    const strip = await show('thing');
    expect(strip.scrollLeft).toBe(0);
    expect(strip.style.maskImage).toBe('linear-gradient(to right, black, black 92%, transparent)');
    strip.scrollLeft = CHIPS - 300;
    fireEvent.scroll(strip);
    expect(strip.style.maskImage).toBe('linear-gradient(to right, transparent, black 8%, black)');
  });

  it('brings the chosen mode into view', async () => {
    layout(300);
    const strip = await show('room');
    const chip = strip.querySelector('[data-selected]') as HTMLElement;
    expect(chip).toHaveTextContent('Room');
    expect(chip.getBoundingClientRect().right).toBeLessThanOrEqual(300);
  });

  it('mirrors in Arabic', async () => {
    layout(300, true);
    const strip = await show('room', 'ar');
    expect(strip.scrollLeft).toBeLessThan(0);
    expect(strip.style.maskImage).toBe('linear-gradient(to left, transparent, black 8%, black)');
  });
});
