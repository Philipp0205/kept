/**
 * The labels screens: the labels screen and its recent batches (what each holds, printed or
 * not, confirmed or set aside from the list), the batch builder with its stock, its label options
 * behind one summary, and its start cell, its preview (the printed label itself), names too long
 * for a label, the offer of a sheet already made for the same things, one create per print, the print view's sheets, "Printed OK?" for the
 * batch just printed with the first-print hint, Arabic names on labels, codes kept left to right,
 * nothing cut short anywhere, and a location with the module off.
 */
import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { LabelBatch } from '@/api/capture/types';
import { INV_IDS } from '@/api/inventory/mock/fixtures';
import { IDS, ownerScenario } from '@/api/mock/fixtures';
import { resetCutLines } from '@/components/labels/cut-lines';
import { resetLabelLook } from '@/components/labels/label-look';
import { resetPrintPlace } from '@/components/labels/print-place';
import { setQrContent } from '@/components/labels/qr';
import { FSI, PDI } from '@/lib/bidi';
import { PHONE } from '@/lib/media';
import { expectLogicalOnly } from '@/test/render';
import { findHeading, pathOf, renderApp } from '../app';

const T = INV_IDS.thing;

/** Anything that would cut text short: a truncate or line-clamp class, or an ellipsis style. */
function cutters(root: ParentNode = document.body): string[] {
  const out: string[] = [];
  for (const el of root.querySelectorAll<HTMLElement>('*')) {
    const cls = el.getAttribute('class') ?? '';
    if (/(^|\s)(truncate|line-clamp-\S+|text-ellipsis)(\s|$)/.test(cls))
      out.push(`${el.tagName}.${cls}`);
    if (el.style.textOverflow === 'ellipsis') out.push(`${el.tagName}[style]`);
  }
  return out;
}

/** The POSTs to /labels/batches the app sends from now on, real creates and dry runs apart. */
function batchPosts() {
  const spy = vi.spyOn(globalThis, 'fetch');
  return () =>
    spy.mock.calls
      .filter(
        ([url, init]) => String(url).endsWith('/api/v1/labels/batches') && init?.method === 'POST',
      )
      .map(([, init]) => (JSON.parse(String(init?.body ?? '{}')).dryRun ? 'dry run' : 'create'));
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  // "Print the place" is remembered on this browser: each test starts with it on.
  localStorage.removeItem('kept.labels.place');
  resetPrintPlace();
  // And "What the label shows": each test starts with the whole label.
  localStorage.removeItem('kept.labels.look');
  resetLabelLook();
  // "Print cut lines" is each stock's own: none remembered between tests.
  localStorage.removeItem('kept.labels.cutLines.a4_8_105x74');
  resetCutLines();
});

type User = Awaited<ReturnType<typeof renderApp>>['user'];

/** The stock picker starts collapsed: open it with Change, then pick the stock. */
async function pickStock(user: User, name: RegExp) {
  await user.click(screen.getByRole('button', { name: 'Change' }));
  await user.click(screen.getByRole('radio', { name }));
}

/** The label options start collapsed too: open them with their own Change. */
async function openLabelOptions(user: User) {
  await user.click(screen.getByRole('button', { name: 'Change label options' }));
}

const printPlace = () => screen.queryByRole('checkbox', { name: /Print the place/ });

describe('the labels screen', () => {
  it('offers each location its unprinted labels and a blank sheet, and lists recent batches', async () => {
    await renderApp('/labels');
    expect(await findHeading('Labels')).toBeInTheDocument();
    expect(await screen.findByRole('heading', { name: 'Home' })).toBeInTheDocument();
    expect(screen.getAllByRole('link', { name: /Blank sheet \(24\)/ }).length).toBeGreaterThan(0);
    expect(
      await screen.findAllByRole('link', { name: /Label everything unprinted/ }),
    ).not.toHaveLength(0);
    expect(await screen.findByRole('heading', { name: 'Recent batches' })).toBeInTheDocument();
    expect(within(screen.getByRole('main')).queryByText('Coming soon')).toBeNull();
  });

  it('a location with Labels off says so, with Turn on for its admin', async () => {
    const state = ownerScenario();
    state.locations = state.locations.map((l) =>
      l.id === IDS.garage ? { ...l, modules: [], effectiveModules: [] } : l,
    );
    await renderApp(`/labels?loc=${IDS.garage}&blank=24`, { state });
    expect(await screen.findByText('Off in this location')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Turn on' })).toHaveAttribute(
      'href',
      `/settings/location/${IDS.garage}/track`,
    );
    expect(screen.queryByRole('button', { name: /^Print/ })).toBeNull();
  });
});

describe('the batch builder', () => {
  it('prints a selection from start cell 20, then asks "Printed OK?" and shows the first-print hint', async () => {
    const print = vi.spyOn(window, 'print').mockImplementation(() => {});
    const { user, router } = await renderApp(
      `/labels?loc=${IDS.home}&things=${T.hdmiCable},${T.box3},${T.draft}`,
    );
    expect(await findHeading('Print labels')).toBeInTheDocument();
    // What prints is the server's dry run: the draft has no ID yet, so it's left out.
    expect(await screen.findByRole('img', { name: '7KQ4MZ' })).toBeInTheDocument();
    expect(screen.getByRole('img', { name: 'B0X3AA' })).toBeInTheDocument();
    expect(screen.getByText('1 thing was left out: its ID is still pending.')).toBeInTheDocument();

    expect(screen.getByText('A4 sheet, 24 labels')).toBeInTheDocument();
    await user.click(screen.getByRole('radio', { name: 'Label 20, row 7, column 2' }));
    expect(
      screen.getByText('Start at label 20 (row 7, column 2). Tap any cell to start there.'),
    ).toBeInTheDocument();
    expect(screen.getByText('19 already used')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Print 2 labels' }));
    await waitFor(() => expect(pathOf(router)).toMatch(/^\/labels\/[\w-]+$/));
    // The builder's Print opens the print dialog by itself, then asks.
    const ask = await screen.findByRole('dialog', { name: 'Printed OK?' });
    expect(print).toHaveBeenCalledTimes(1);
    const sheet = screen.getByRole('region', { name: 'Sheet 1 of 1', hidden: true });
    expect(sheet.querySelector('[data-cell="20"]')).not.toBeNull();
    expect(sheet.querySelector('[data-cell="21"]')).not.toBeNull();
    expect(sheet.querySelectorAll('[data-slot="label"]')).toHaveLength(2);
    // No app shell around the paper.
    expect(screen.queryByRole('navigation', { name: 'Main', hidden: true })).toBeNull();

    await user.click(within(ask).getByRole('button', { name: 'Yes, printed OK' }));
    const tip = await screen.findByRole('dialog', { name: 'Now stick one on and scan it' });
    await user.click(within(tip).getByRole('button', { name: 'Got it' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(await screen.findByText(/^Printed on /)).toBeInTheDocument();
  });

  it('a batch with nothing left to label since the preview says why (400 with excluded)', async () => {
    const state = ownerScenario();
    const { user } = await renderApp(`/labels?loc=${IDS.home}&things=${T.hdmiCable},${T.draft}`, {
      state,
    });
    expect(await screen.findByRole('img', { name: '7KQ4MZ' })).toBeInTheDocument();
    // Trashed on another phone after the preview.
    const cable = state.inventory.things.find((x) => x.id === T.hdmiCable);
    if (!cable) throw new Error('no cable');
    cable.deletedAt = new Date().toISOString();
    await user.click(screen.getByRole('button', { name: 'Print 1 label' }));
    expect(await screen.findByText('Nothing here can be labelled now')).toBeInTheDocument();
    expect(screen.getByText('1 is waiting to sync: its ID is still pending.')).toBeInTheDocument();
    expect(
      screen.getByText("1 can't be labelled here: it is in the trash or in another location."),
    ).toBeInTheDocument();
    // The list is read again, as it is now.
    await waitFor(() => expect(screen.queryByRole('img', { name: '7KQ4MZ' })).toBeNull());
  });

  it('the sheet preview draws each label with what it prints: QR, name and code, or QR and code', async () => {
    const { user } = await renderApp(`/labels?loc=${IDS.home}&things=${T.hdmiCable},${T.box3}`);
    const first = await screen.findByRole('radio', {
      name: `Label 1, row 1, column 1: ${FSI}HDMI cable, 2 m${PDI}, 7KQ4MZ`,
    });
    const cell = first.closest('[data-slot="preview-cell"]') as HTMLElement;
    expect(cell.querySelector('[data-slot="label-qr"] path')).not.toBeNull();
    expect(within(cell).getByText('HDMI cable, 2 m')).toBeInTheDocument();
    expect(within(cell).getByText('7KQ‑4MZ')).toBeInTheDocument();
    expect(cell.querySelector('[data-slot="label-place"]')).not.toBeNull();
    expect(
      screen.getByText('Each label: QR code, name, where it is and short ID'),
    ).toBeInTheDocument();

    await pickStock(user, /A4 sheet, 65 labels/);
    const compact = screen.getByRole('radio', { name: 'Label 1, row 1, column 1: 7KQ4MZ' });
    const small = compact.closest('[data-slot="preview-cell"]') as HTMLElement;
    expect(small.querySelector('[data-slot="label-qr"] path')).not.toBeNull();
    expect(within(small).getByText('7KQ‑4MZ')).toBeInTheDocument();
    expect(small.querySelector('[data-slot="label-name"]')).toBeNull();
    expect(screen.getByText('Each label: QR code and short ID')).toBeInTheDocument();
  });

  it('a roll has no start cell, and a blank sheet counts its labels', async () => {
    const { user } = await renderApp(`/labels?loc=${IDS.home}&blank=24`);
    expect(await findHeading('Print labels')).toBeInTheDocument();
    expect(await screen.findByRole('button', { name: 'Print 24 labels' })).toBeEnabled();
    // The count's own More; the phone's bottom bar has one too.
    await user.click(within(screen.getByRole('main')).getByRole('button', { name: 'More' }));
    expect(screen.getByRole('button', { name: 'Print 25 labels' })).toBeInTheDocument();
    await pickStock(user, /40 × 30 mm roll/);
    expect(screen.queryByRole('radio', { name: /^Label 1,/ })).toBeNull();
    expect(screen.getByText('Label preview')).toBeInTheDocument();
    // Customised, so the stock switch leaves it.
    expect(screen.getByRole('button', { name: 'Print 25 labels' })).toBeInTheDocument();
  });

  it('switching stock on a blank sheet follows the default count until it is customised', async () => {
    const { user } = await renderApp(`/labels?loc=${IDS.home}&blank=24`);
    expect(await screen.findByRole('button', { name: 'Print 24 labels' })).toBeEnabled();
    await pickStock(user, /A4 sheet, 65 labels/);
    expect(screen.getByRole('button', { name: 'Print 65 labels' })).toBeInTheDocument();
    await pickStock(user, /40 × 30 mm roll/);
    expect(screen.getByRole('button', { name: 'Print 10 labels' })).toBeInTheDocument();
  });

  it('on a partly used blank sheet, "Rest of sheet" counts the labels left', async () => {
    const { user } = await renderApp(`/labels?loc=${IDS.home}&blank=24`);
    expect(await screen.findByRole('button', { name: 'Print 24 labels' })).toBeEnabled();
    await user.click(await screen.findByRole('radio', { name: /^Label 20,/ }));
    await user.click(screen.getByRole('button', { name: 'Rest of sheet (5)' }));
    expect(screen.getByRole('button', { name: 'Print 5 labels' })).toBeInTheDocument();
  });

  it('on start cell 1, "1 sheet" resets the count to the labels on a sheet', async () => {
    const { user } = await renderApp(`/labels?loc=${IDS.home}&blank=24`);
    expect(await screen.findByRole('button', { name: 'Print 24 labels' })).toBeEnabled();
    // The count's own More; the phone's bottom bar has one too.
    await user.click(within(screen.getByRole('main')).getByRole('button', { name: 'More' }));
    expect(screen.getByRole('button', { name: 'Print 25 labels' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: '1 sheet (24)' }));
    expect(screen.getByRole('button', { name: 'Print 24 labels' })).toBeInTheDocument();
  });

  /** True when `a` comes before `b` in the document (reading and tab order). */
  const comesBefore = (a: HTMLElement, b: HTMLElement) =>
    Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);

  it('reads stock, then the sheet preview and start cell, then cut lines and Print (phone order)', async () => {
    stubPhone(true);
    const { user } = await renderApp(`/labels?loc=${IDS.home}&things=${T.hdmiCable},${T.box3}`);
    expect(await screen.findByRole('img', { name: '7KQ4MZ' })).toBeInTheDocument();
    await pickStock(user, /A4 sheet, 8 labels/);
    const printButton = screen.getByRole('button', { name: 'Print 2 labels' });
    const stockChange = screen.getByRole('button', { name: 'Change' });
    const cell = screen.getByRole('radio', { name: 'Label 5, row 3, column 1' });
    const cutLines = screen.getByRole('checkbox', { name: /Print cut lines/ });
    expect(comesBefore(stockChange, cell)).toBe(true);
    expect(comesBefore(cell, cutLines)).toBe(true);
    expect(comesBefore(cutLines, printButton)).toBe(true);
    // The start cell still works from its new place.
    await user.click(cell);
    expect(screen.getByText(/^Start at label 5/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Print 2 labels' })).toBeEnabled();
  });

  /** A phone (or not) for `useMediaQuery(PHONE)`; undone by `vi.unstubAllGlobals()` in afterEach. */
  const stubPhone = (phone: boolean) =>
    vi.stubGlobal('matchMedia', (query: string) => ({
      matches: phone && query === PHONE,
      media: query,
      addEventListener: () => {},
      removeEventListener: () => {},
    }));

  it('a roll shows its label preview before Print, and a blank roll too', async () => {
    stubPhone(true);
    const { user } = await renderApp(`/labels?loc=${IDS.home}&blank=24`);
    expect(await screen.findByRole('button', { name: 'Print 24 labels' })).toBeEnabled();
    await pickStock(user, /40 × 30 mm roll/);
    expect(
      comesBefore(
        screen.getByText('Label preview'),
        screen.getByRole('button', { name: /^Print/ }),
      ),
    ).toBe(true);
  });

  it('keeps the desktop order: options and actions in the left column, then the preview', async () => {
    // Desktop by matchMedia saying "not a phone", and by there being no matchMedia at all.
    for (const stub of [false, true]) {
      if (stub) stubPhone(false);
      const view = await renderApp(`/labels?loc=${IDS.home}&things=${T.hdmiCable}`);
      const cell = await screen.findByRole('radio', { name: /^Label 1,/ });
      const cutLines = screen.getByRole('checkbox', { name: /Print cut lines/ });
      const print = screen.getByRole('button', { name: 'Print 1 label' });
      expect(comesBefore(cutLines, print)).toBe(true);
      expect(comesBefore(print, cell)).toBe(true);
      view.unmount();
    }
  });

  it('offers "Print the place" only on a stock that prints the place (#695)', async () => {
    const { user } = await renderApp(`/labels?loc=${IDS.home}&things=${T.hdmiCable}`);
    expect(await screen.findByRole('img', { name: '7KQ4MZ' })).toBeInTheDocument();
    expect(screen.getByText('A4 sheet, 24 labels')).toBeInTheDocument();
    await openLabelOptions(user);
    expect(printPlace()).toBeChecked();
    // The compact sheet prints the QR and the code only.
    await pickStock(user, /A4 sheet, 65 labels/);
    expect(printPlace()).toBeNull();
    // Tape never prints the place.
    await pickStock(user, /12 mm tape/);
    expect(printPlace()).toBeNull();
    await pickStock(user, /A4 sheet, 24 labels/);
    expect(printPlace()).toBeChecked();
  });

  it('offers "Print cut lines" before Print on a sheet, remembered per stock, and not on a roll', async () => {
    const print = vi.spyOn(window, 'print').mockImplementation(() => {});
    const cutLines = () => screen.queryByRole('checkbox', { name: /Print cut lines/ });
    const { user, router } = await renderApp(`/labels?loc=${IDS.home}&things=${T.hdmiCable}`);
    expect(await screen.findByRole('img', { name: '7KQ4MZ' })).toBeInTheDocument();
    await pickStock(user, /A4 sheet, 8 labels/);
    expect(cutLines()).not.toBeChecked();
    // Just above the print actions.
    const printButton = screen.getByRole('button', { name: 'Print 1 label' });
    expect(
      (cutLines() as HTMLElement).compareDocumentPosition(printButton) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    await user.click(cutLines() as HTMLElement);
    expect(localStorage.getItem('kept.labels.cutLines.a4_8_105x74')).toBe('on');

    // Another stock shows its own choice; a roll has none.
    await pickStock(user, /A4 sheet, 24 labels/);
    expect(cutLines()).not.toBeChecked();
    await pickStock(user, /40 × 30 mm roll/);
    expect(cutLines()).toBeNull();
    await pickStock(user, /12 mm tape/);
    expect(cutLines()).toBeNull();
    await pickStock(user, /A4 sheet, 8 labels/);
    expect(cutLines()).toBeChecked();

    await user.click(screen.getByRole('button', { name: 'Print 1 label' }));
    await waitFor(() => expect(pathOf(router)).toMatch(/^\/labels\/[\w-]+$/));
    await screen.findByRole('dialog', { name: 'Printed OK?' });
    expect(print).toHaveBeenCalledTimes(1);
    const sheet = screen.getByRole('region', { name: 'Sheet 1 of 1', hidden: true });
    expect(sheet.querySelectorAll('[data-slot="cut-line"]')).toHaveLength(8);
    expect(screen.getByRole('checkbox', { name: /Print cut lines/, hidden: true })).toBeChecked();
  });

  it('a blank sheet has no "Print the place": no names, no places (#695)', async () => {
    const { user } = await renderApp(`/labels?loc=${IDS.home}&blank=24`);
    expect(await screen.findByRole('button', { name: 'Print 24 labels' })).toBeEnabled();
    expect(screen.getByText('A4 sheet, 24 labels')).toBeInTheDocument();
    await openLabelOptions(user);
    expect(screen.getByRole('radiogroup', { name: 'What the label shows' })).toBeInTheDocument();
    expect(printPlace()).toBeNull();
  });

  it('"What the label shows" changes the preview, and hides what no longer applies', async () => {
    const state = ownerScenario();
    const box = state.inventory.things.find((x) => x.id === T.box3);
    if (!box) throw new Error('no box');
    box.name = 'Storage box for the winter clothes '.repeat(6).trim();
    const { user } = await renderApp(`/labels?loc=${IDS.home}&things=${T.box3}`, { state });
    await screen.findByRole('button', { name: 'Print 1 label' });
    await pickStock(user, /40 × 30 mm roll/);
    const tooLong = () => screen.queryByRole('region', { name: /too long for this label/ });
    const label = () => document.querySelector('div[data-slot="label"]') as HTMLElement;
    await waitFor(() => expect(tooLong()).not.toBeNull());
    await openLabelOptions(user);
    expect(printPlace()).toBeChecked();

    await user.click(screen.getByRole('radio', { name: /^QR code and writing space/ }));
    expect(tooLong()).toBeNull();
    expect(printPlace()).toBeNull();
    expect(label().querySelector('[data-slot="label-qr"] path')).not.toBeNull();
    expect(label().textContent).toBe('');

    await user.click(screen.getByRole('radio', { name: /^Blank/ }));
    expect(label()).toBeEmptyDOMElement();

    await user.click(screen.getByRole('radio', { name: /^Everything/ }));
    expect(tooLong()).not.toBeNull();
    expect(printPlace()).toBeChecked();
  });
});

describe('the stock picker', () => {
  const path = `/labels?loc=${IDS.home}&things=${T.hdmiCable}`;
  const roll = /40 × 30 mm roll/;

  it('starts collapsed on the selected stock, with the others behind Change', async () => {
    const { user } = await renderApp(path);
    const change = await screen.findByRole('button', { name: 'Change' });
    expect(change).toHaveAttribute('aria-expanded', 'false');
    expect(screen.getByText('A4 sheet, 24 labels')).toBeInTheDocument();
    expect(screen.getByText('3 × 8, each 70 × 37 mm, any office printer')).toBeInTheDocument();
    expect(screen.queryByRole('radio', { name: roll })).toBeNull();
    expect(screen.queryByRole('radiogroup', { name: 'Label stock' })).toBeNull();
    await user.click(change);
    expect(screen.getByRole('radio', { name: /A4 sheet, 24 labels/ })).toBeChecked();
    expect(screen.getByRole('radio', { name: roll })).toBeInTheDocument();
  });

  it('Change lists every stock; picking one is remembered and collapses back', async () => {
    const { user } = await renderApp(path);
    await screen.findByRole('button', { name: 'Change' });
    await pickStock(user, roll);
    expect(localStorage.getItem('kept.labels.stock')).toBe('thermal_40x30');
    expect(screen.queryByRole('radio', { name: roll })).toBeNull();
    expect(screen.getByText('40 × 30 mm roll')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Change' })).toHaveAttribute(
      'aria-expanded',
      'false',
    );
    expect(screen.getByText('Label preview')).toBeInTheDocument();
  });

  it('lists the sheet for 20 L Euroboxes; picking it is remembered, one sheet being 8 labels', async () => {
    const detail = '2 × 4, each 105 × 74 mm, any office printer, for 20 L Euroboxes';
    const { user, unmount } = await renderApp(`/labels?loc=${IDS.home}&blank=24`);
    await user.click(await screen.findByRole('button', { name: 'Change' }));
    const sheet = screen.getByRole('radio', { name: /A4 sheet, 8 labels/ });
    expect(screen.getByText(detail)).toBeInTheDocument();
    await user.click(sheet);
    expect(localStorage.getItem('kept.labels.stock')).toBe('a4_8_105x74');
    // Collapsed again: the summary says what the sheet is for too.
    expect(screen.queryByRole('radiogroup', { name: 'Label stock' })).toBeNull();
    expect(screen.getByText('A4 sheet, 8 labels')).toBeInTheDocument();
    expect(screen.getByText(detail)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Print 8 labels' })).toBeInTheDocument();

    // A new page on this browser starts on it, and prints the name and the place.
    unmount();
    await renderApp(path);
    expect(await screen.findByText('A4 sheet, 8 labels')).toBeInTheDocument();
    expect(
      await screen.findByText('Each label: QR code, name, where it is and short ID'),
    ).toBeInTheDocument();
  });

  it('Done collapses without changing the stock', async () => {
    const { user } = await renderApp(path);
    await user.click(await screen.findByRole('button', { name: 'Change' }));
    await user.click(screen.getByRole('button', { name: 'Done' }));
    expect(screen.queryByRole('radio', { name: roll })).toBeNull();
    expect(screen.getByText('A4 sheet, 24 labels')).toBeInTheDocument();
    expect(localStorage.getItem('kept.labels.stock')).toBeNull();
  });
});

describe('the label options', () => {
  const path = `/labels?loc=${IDS.home}&things=${T.hdmiCable}`;
  const change = () => screen.getByRole('button', { name: 'Change label options' });
  const qrHolds = () => screen.queryByRole('radiogroup', { name: 'The QR code holds' });
  const shows = () => screen.queryByRole('radiogroup', { name: 'What the label shows' });
  const done = (user: User) =>
    user.click(screen.getByRole('button', { name: 'Done with label options' }));

  // Each test starts with the link (qr.ts keeps the choice made on the page).
  afterEach(() => {
    setQrContent('link');
    localStorage.removeItem('kept.labels.qr');
  });

  it('start collapsed on the choices in use, with every control behind Change', async () => {
    const { user } = await renderApp(path);
    await screen.findByRole('button', { name: 'Print 1 label' });
    expect(screen.getByText('Label options')).toBeInTheDocument();
    expect(screen.getByText('The link, Everything, Print the place')).toBeInTheDocument();
    expect(change()).toHaveAttribute('aria-expanded', 'false');
    expect(qrHolds()).toBeNull();
    expect(shows()).toBeNull();
    expect(printPlace()).toBeNull();

    await user.click(change());
    expect(qrHolds()).toBeInTheDocument();
    expect(shows()).toBeInTheDocument();
    expect(printPlace()).toBeChecked();
    expect(screen.getByRole('button', { name: 'Done with label options' })).toHaveAttribute(
      'aria-expanded',
      'true',
    );
    // Focus stays with the options: the next Tab is their first control.
    expect(screen.getByRole('region', { name: 'Label options' })).toHaveFocus();
    await user.tab();
    expect(screen.getByRole('radio', { name: /^The link/ })).toHaveFocus();
  });

  it('Done collapses to the new choices, remembered on this browser, with focus on Change', async () => {
    const { user } = await renderApp(path);
    await screen.findByRole('button', { name: 'Print 1 label' });
    await openLabelOptions(user);
    await user.click(screen.getByRole('radio', { name: /^The code only/ }));
    await user.click(printPlace() as HTMLElement);
    await done(user);
    expect(qrHolds()).toBeNull();
    expect(shows()).toBeNull();
    expect(printPlace()).toBeNull();
    expect(screen.getByText('The code only, Everything, Without the place')).toBeInTheDocument();
    expect(change()).toHaveFocus();
    expect(localStorage.getItem('kept.labels.qr')).toBe('code');
    expect(localStorage.getItem('kept.labels.place')).toBe('off');

    // Without names on the label there is no place to print or leave out.
    await openLabelOptions(user);
    await user.click(screen.getByRole('radio', { name: /^QR code and writing space/ }));
    await done(user);
    expect(screen.getByText('The code only, QR code and writing space')).toBeInTheDocument();
    expect(localStorage.getItem('kept.labels.look')).toBe('qr');
  });

  it('the summary starts from the choices this browser remembers', async () => {
    localStorage.setItem('kept.labels.look', 'blank');
    await renderApp(path);
    await screen.findByRole('button', { name: 'Print 1 label' });
    expect(screen.getByText('The link, Blank')).toBeInTheDocument();
  });

  it('the summary leaves out what does not apply: no place on a blank sheet, no QR on narrow tape', async () => {
    const { user } = await renderApp(`/labels?loc=${IDS.home}&blank=24`);
    await screen.findByRole('button', { name: 'Print 24 labels' });
    expect(screen.getByText('The link, Everything')).toBeInTheDocument();
    await pickStock(user, /12 mm tape/);
    expect(screen.getByText('Everything')).toBeInTheDocument();
    await openLabelOptions(user);
    expect(qrHolds()).toBeNull();
    expect(shows()).toBeInTheDocument();
  });
});

describe('choosing which labels print', () => {
  const tickOf = (name: RegExp) => screen.getByRole('checkbox', { name });
  const which = () => screen.findByRole('radiogroup', { name: 'Which things' });
  /** The body of the real create (not a dry run) among the app's POSTs. */
  const created = () =>
    vi
      .mocked(globalThis.fetch)
      .mock.calls.filter(([url]) => String(url).endsWith('/api/v1/labels/batches'))
      .map(([, init]) => JSON.parse(String(init?.body ?? '{}')))
      .find((b) => !b.dryRun);
  // The cable is inside the cable box; Box 3 is in a place.
  const path = `/labels?loc=${IDS.home}&things=${T.hdmiCable},${T.cableBox},${T.box3}`;

  it('leaves an unticked label out of the count, the preview and the batch', async () => {
    vi.spyOn(window, 'print').mockImplementation(() => {});
    const { user, router } = await renderApp(path);
    await screen.findByRole('button', { name: 'Print 3 labels' });
    expect(tickOf(/HDMI cable/)).toBeChecked();
    await user.click(tickOf(/HDMI cable/));
    expect(screen.getByRole('heading', { name: 'Printing 2' })).toBeInTheDocument();
    expect(screen.queryByRole('radio', { name: /^Label 1,.*7KQ4MZ/ })).toBeNull();
    expect(screen.getByRole('radio', { name: /^Label 2,.*B0X3AA/ })).toBeInTheDocument();
    batchPosts();
    await user.click(screen.getByRole('button', { name: 'Print 2 labels' }));
    await waitFor(() => expect(pathOf(router)).toMatch(/^\/labels\/[\w-]+$/));
    expect(created()).toMatchObject({ kind: 'things', thingIds: [T.cableBox, T.box3] });
    expect(created()).not.toHaveProperty('unprinted');
  });

  it('with nothing ticked, there is nothing to print', async () => {
    const { user } = await renderApp(`/labels?loc=${IDS.home}&things=${T.hdmiCable},${T.box3}`);
    await screen.findByRole('button', { name: 'Print 2 labels' });
    await user.click(tickOf(/HDMI cable/));
    await user.click(tickOf(/Box 3/));
    expect(screen.getByRole('button', { name: 'Print 0 labels' })).toBeDisabled();
  });

  it('keeps the tick boxes, without "Which things", when the things can\'t be read', async () => {
    localStorage.setItem('kept.labels.which', 'boxes');
    await renderApp(path, {
      setup: (mock) => {
        const real = mock.fetch;
        mock.fetch = (url, init) =>
          String(url).includes('/things/sheet')
            ? Promise.reject(new TypeError('offline'))
            : real(url, init);
      },
    });
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Print 3 labels' })).toBeEnabled(),
    );
    expect(tickOf(/HDMI cable/)).toBeChecked();
    expect(screen.queryByRole('radiogroup', { name: 'Which things' })).toBeNull();
  });

  it('"Boxes and loose things" unticks what is inside a box, and is remembered', async () => {
    // Box 3 inside the cable box: a box in a box keeps its label.
    const state = ownerScenario();
    const box = state.inventory.things.find((x) => x.id === T.box3);
    if (!box) throw new Error('no box');
    Object.assign(box, { placeId: null, containerId: T.cableBox });
    const first = await renderApp(path, { state });
    const group = await which();
    expect(within(group).getByRole('radio', { name: 'All' })).toBeChecked();
    await first.user.click(within(group).getByRole('radio', { name: 'Boxes and loose things' }));
    expect(tickOf(/HDMI cable/)).not.toBeChecked();
    expect(tickOf(/Cable box/)).toBeChecked();
    expect(tickOf(/Box 3/)).toBeChecked();
    expect(screen.getByRole('button', { name: 'Print 2 labels' })).toBeEnabled();
    // Ticks by hand that match neither option.
    await first.user.click(tickOf(/Box 3/));
    for (const radio of within(group).getAllByRole('radio')) expect(radio).not.toBeChecked();
    first.unmount();

    // A selection was picked by hand: it starts with all of it ticked.
    const again = await renderApp(path, { state });
    expect(within(await which()).getByRole('radio', { name: 'All' })).toBeChecked();
    expect(tickOf(/HDMI cable/)).toBeChecked();
    again.unmount();

    // "Label everything unprinted" starts from the remembered choice.
    for (const t of state.inventory.things) t.labelPrinted = false;
    for (const c of state.capture.codes) c.printedAt = null;
    await renderApp(`/labels?loc=${IDS.home}&unprinted=1`, { state });
    expect(
      within(await which()).getByRole('radio', { name: 'Boxes and loose things' }),
    ).toBeChecked();
    expect(tickOf(/HDMI cable/)).not.toBeChecked();
    // The tick made by hand is not remembered.
    expect(tickOf(/Box 3/)).toBeChecked();
  });
});

describe('label-maker tape', () => {
  it('narrow tape previews the code large and the name beside it, with no QR', async () => {
    const { user } = await renderApp(`/labels?loc=${IDS.home}&things=${T.hdmiCable}`);
    await screen.findByRole('button', { name: 'Change' });
    await pickStock(user, /12 mm tape/);
    await user.click(screen.getByRole('button', { name: 'Change' }));
    expect(
      screen.getByRole('radio', { name: /12 mm tape/ }).closest('label')?.textContent,
    ).toContain('Label maker, short ID large, and the name');
    expect(screen.queryByRole('radio', { name: /^Label 1,/ })).toBeNull();
    expect(screen.getByText('Label preview')).toBeInTheDocument();
    const label = document.querySelector('div[data-slot="label"]') as HTMLElement;
    expect(label.querySelector('[data-slot="label-qr"]')).toBeNull();
    expect(within(label).getByText('7KQ‑4MZ')).toBeInTheDocument();
    // The name, wrapped over as many lines as it needs beside the code.
    const name = label.querySelector('[data-slot="label-name"]');
    expect([...(name?.children ?? [])].map((l) => l.textContent).join(' ')).toBe('HDMI cable, 2 m');
    expect(label.querySelector('[data-slot="label-place"]')).toBeNull();
    // Printed size, scaled: 50 × 12 mm.
    const size = label.parentElement as HTMLElement;
    expect(size.style.inlineSize).toBe('50mm');
    expect(size.style.blockSize).toBe('12mm');
  });

  it('wide tape keeps the QR', async () => {
    const { user } = await renderApp(`/labels?loc=${IDS.home}&things=${T.hdmiCable}`);
    await screen.findByRole('button', { name: 'Change' });
    await pickStock(user, /24 mm tape/);
    await user.click(screen.getByRole('button', { name: 'Change' }));
    expect(
      screen.getByRole('radio', { name: /24 mm tape/ }).closest('label')?.textContent,
    ).toContain('Label maker, QR code, short ID and name');
    const label = document.querySelector('div[data-slot="label"]') as HTMLElement;
    await waitFor(() => expect(label.querySelector('[data-slot="label-qr"] path')).not.toBeNull());
  });
});

describe('one batch, the right one', () => {
  it('one Print makes one batch: no second dry run after the create', async () => {
    const print = vi.spyOn(window, 'print').mockImplementation(() => {});
    const { user, router } = await renderApp(
      `/labels?loc=${IDS.home}&things=${T.hdmiCable},${T.box3}`,
    );
    await screen.findByRole('button', { name: 'Print 2 labels' });
    const posts = batchPosts();
    await user.click(screen.getByRole('button', { name: 'Print 2 labels' }));
    await waitFor(() => expect(pathOf(router)).toMatch(/^\/labels\/[\w-]+$/));
    await screen.findByRole('dialog', { name: 'Printed OK?' });
    expect(print).toHaveBeenCalledTimes(1);
    expect(posts()).toEqual(['create']);
  });

  it('"Printed OK?" names the batch just printed and confirms that one, not an older sheet', async () => {
    vi.spyOn(window, 'print').mockImplementation(() => {});
    const state = ownerScenario();
    const { user, router } = await renderApp(
      `/labels?loc=${IDS.home}&things=${T.hdmiCable},${T.box3}`,
      { state },
    );
    await user.click(await screen.findByRole('button', { name: 'Print 2 labels' }));
    await waitFor(() => expect(pathOf(router)).toMatch(/^\/labels\/[\w-]+$/));
    const id = pathOf(router).split('/').pop();
    const ask = await screen.findByRole('dialog', { name: 'Printed OK?' });
    expect(
      within(ask).getByText(`2 labels: ${FSI}HDMI cable, 2 m${PDI} and ${FSI}Box 3${PDI}`),
    ).toBeInTheDocument();
    await user.click(within(ask).getByRole('button', { name: 'Yes, printed OK' }));
    await waitFor(() =>
      expect(
        state.capture.labelBatches.find((b) => b.id === id)?.printedConfirmedAt,
      ).not.toBeNull(),
    );
    // The old blank sheet from the fixtures is untouched.
    const old = state.capture.labelBatches.find((b) => b.kind === 'blank');
    expect(old?.printedConfirmedAt).toBeNull();
  });

  it('answering "No" keeps asking on the page printed from, for that batch', async () => {
    vi.spyOn(window, 'print').mockImplementation(() => {});
    const state = ownerScenario();
    const { user, router } = await renderApp(`/labels?loc=${IDS.home}&things=${T.hdmiCable}`, {
      state,
    });
    await user.click(await screen.findByRole('button', { name: 'Print 1 label' }));
    await waitFor(() => expect(pathOf(router)).toMatch(/^\/labels\/[\w-]+$/));
    const id = pathOf(router).split('/').pop();
    const ask = await screen.findByRole('dialog', { name: 'Printed OK?' });
    await user.click(within(ask).getByRole('button', { name: 'No, print again' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    const bar = screen.getByRole('region', { name: 'Not confirmed as printed' });
    await user.click(within(bar).getByRole('button', { name: 'Yes, printed OK' }));
    await waitFor(() =>
      expect(
        state.capture.labelBatches.find((b) => b.id === id)?.printedConfirmedAt,
      ).not.toBeNull(),
    );
  });

  it('the same things again offer the sheet already made instead of a duplicate', async () => {
    vi.spyOn(window, 'print').mockImplementation(() => {});
    const state = ownerScenario();
    const first = await renderApp(`/labels?loc=${IDS.home}&things=${T.hdmiCable},${T.box3}`, {
      state,
    });
    await first.user.click(await screen.findByRole('button', { name: 'Print 2 labels' }));
    await waitFor(() => expect(pathOf(first.router)).toMatch(/^\/labels\/[\w-]+$/));
    const id = pathOf(first.router).split('/').pop() as string;
    first.unmount();

    await renderApp(`/labels?loc=${IDS.home}&things=${T.box3},${T.hdmiCable}`, { state });
    const offer = await screen.findByRole('region', {
      name: 'These labels are already on a sheet that isn’t confirmed printed',
    });
    expect(within(offer).getByRole('link', { name: 'Open that sheet' })).toHaveAttribute(
      'href',
      `/labels/${id}`,
    );
    // Still possible to print a new one.
    expect(screen.getByRole('button', { name: 'Print 2 labels' })).toBeEnabled();
  });
});

describe('names too long for the label', () => {
  it('the builder lists them before printing, with a link to rename each', async () => {
    const state = ownerScenario();
    const box = state.inventory.things.find((x) => x.id === T.box3);
    if (!box) throw new Error('no box');
    box.name = 'Storage box for the winter clothes '.repeat(6).trim();
    const { user } = await renderApp(`/labels?loc=${IDS.home}&things=${T.hdmiCable},${T.box3}`, {
      state,
    });
    await screen.findByRole('button', { name: 'Print 2 labels' });
    await pickStock(user, /40 × 30 mm roll/);
    const warn = await screen.findByRole('region', { name: '1 name is too long for this label' });
    expect(within(warn).getByText(box.name)).toBeInTheDocument();
    expect(
      within(warn).getByRole('link', { name: `Rename ${FSI}${box.name}${PDI}` }),
    ).toHaveAttribute('href', `/t/${T.box3}`);
    // On the A4 sheet the same name fits.
    await pickStock(user, /A4 sheet, 24 labels/);
    await waitFor(() =>
      expect(screen.queryByRole('region', { name: /too long for this label/ })).toBeNull(),
    );
  });
});

describe('nothing is cut short', () => {
  it('no truncate, line-clamp or ellipsis on the labels screen, the builder or the print view', async () => {
    const state = ownerScenario();
    const cable = state.inventory.things.find((x) => x.id === T.hdmiCable);
    if (!cable) throw new Error('no cable');
    cable.name = 'Spare cables box (HDMI, USB-A to USB-C, Lightning, DisplayPort, audio)';
    const list = await renderApp('/labels', { state });
    await screen.findByRole('heading', { name: 'Recent batches' });
    expect(cutters()).toEqual([]);
    list.unmount();

    vi.spyOn(window, 'print').mockImplementation(() => {});
    const builder = await renderApp(`/labels?loc=${IDS.home}&things=${T.hdmiCable},${T.box3}`, {
      state,
    });
    await screen.findByRole('button', { name: 'Print 2 labels' });
    expect(cutters()).toEqual([]);
    await builder.user.click(screen.getByRole('button', { name: 'Print 2 labels' }));
    await screen.findByRole('region', { name: 'Sheet 1 of 1', hidden: true });
    expect(cutters()).toEqual([]);
    const sheet = screen.getByRole('region', { name: 'Sheet 1 of 1', hidden: true });
    expect(sheet.textContent).not.toMatch(/…/);
  });
});

describe('recent batches', () => {
  it('say what each holds, where, on what, when, and whether it printed, newest first', async () => {
    const state = ownerScenario();
    vi.spyOn(window, 'print').mockImplementation(() => {});
    const made = await renderApp(`/labels?loc=${IDS.home}&things=${T.hdmiCable},${T.box3}`, {
      state,
    });
    await made.user.click(await screen.findByRole('button', { name: 'Print 2 labels' }));
    await waitFor(() => expect(pathOf(made.router)).toMatch(/^\/labels\/[\w-]+$/));
    made.unmount();

    const { user } = await renderApp('/labels', { state });
    const section = (await screen.findByRole('heading', { name: 'Recent batches' })).closest(
      'section',
    ) as HTMLElement;
    const rows = within(section).getAllByRole('article');
    const newest = rows[0] as HTMLElement;
    const blank = rows[1] as HTMLElement;
    expect(
      within(newest).getByText(`2 labels: ${FSI}HDMI cable, 2 m${PDI} and ${FSI}Box 3${PDI}`),
    ).toBeInTheDocument();
    expect(newest).toHaveTextContent('Home');
    expect(newest).toHaveTextContent('A4 sheet, 24 labels');
    expect(newest).toHaveTextContent(/\d{2}:\d{2}/);
    expect(within(newest).getByText('Not confirmed')).toBeInTheDocument();
    expect(blank).toHaveTextContent(/\d+ blank labels/);

    // Confirmed from the list, the right one.
    await user.click(within(newest).getByRole('button', { name: 'Printed OK' }));
    await waitFor(() => expect(within(newest).getByText('Printed')).toBeInTheDocument());
    const newestId = state.capture.labelBatches[0]?.id;
    expect(state.capture.labelBatches[0]?.printedConfirmedAt).not.toBeNull();
    // The old blank sheet set aside, not printed.
    await user.click(within(blank).getByRole('button', { name: 'Not printed' }));
    await waitFor(() => expect(within(blank).getByText('Set aside')).toBeInTheDocument());
    const old = state.capture.labelBatches.find((b) => b.id !== newestId && b.kind === 'blank');
    expect(old?.dismissedAt).not.toBeNull();
    expect(old?.printedConfirmedAt).toBeNull();
  });
});

describe('where printing starts', () => {
  it("a place's page prints its label, and everything unprinted inside it", async () => {
    const { user, router } = await renderApp(`/p/${INV_IDS.place.office}`);
    await findHeading('Office');
    await user.click(screen.getByRole('button', { name: /^Print its label/ }));
    await waitFor(() => expect(pathOf(router)).toBe('/labels'));
    expect(router.state.location.search).toMatchObject({
      loc: IDS.home,
      places: INV_IDS.place.office,
    });
    expect(await screen.findByRole('img', { name: 'R00M4K' })).toBeInTheDocument();
  });

  it("a place's Add a label code opens the scanner for that place (#329)", async () => {
    const { user, router } = await renderApp(`/p/${INV_IDS.place.office}`);
    await findHeading('Office');
    await user.click(screen.getByRole('button', { name: /^Add a label code/ }));
    await waitFor(() => expect(pathOf(router)).toBe('/scan'));
    expect(router.state.location.search).toEqual({ place: INV_IDS.place.office });
  });

  it('"Label everything here" offers things or places; places lists every place inside, never-labelled ones too', async () => {
    vi.spyOn(window, 'print').mockImplementation(() => {});
    const office = INV_IDS.place.office;
    const state = ownerScenario();
    const { user, router } = await renderApp(`/p/${office}`, { state });
    await findHeading('Office');
    await user.click(screen.getByRole('button', { name: /^Label everything here/ }));
    await waitFor(() => expect(pathOf(router)).toBe('/labels'));
    const what = await screen.findByRole('radiogroup', { name: 'What to label' });
    expect(within(what).getByRole('radio', { name: 'Things' })).toBeChecked();
    await user.click(within(what).getByRole('radio', { name: 'Places' }));
    await waitFor(() =>
      expect(router.state.location.search).toMatchObject({
        loc: IDS.home,
        unprinted: 1,
        place: office,
        kind: 'places',
      }),
    );
    // The office has its code; its desk drawer never had one, and is given one to print with.
    expect(await screen.findByRole('img', { name: 'R00M4K' })).toBeInTheDocument();
    const drawer = state.inventory.places.find((x) => x.id === INV_IDS.place.deskDrawer);
    expect(drawer?.shortCode).toMatch(/^[0-9A-Z]{6}$/);
    expect(screen.getByRole('img', { name: drawer?.shortCode as string })).toBeInTheDocument();
    expect(screen.getAllByText('Desk drawer').length).toBeGreaterThan(0);
    const posts = batchPosts();
    await user.click(screen.getByRole('button', { name: 'Print 2 labels' }));
    await waitFor(() => expect(pathOf(router)).toMatch(/^\/labels\/[\w-]+$/));
    expect(posts()).toEqual(['create']);
    const create = vi
      .mocked(globalThis.fetch)
      .mock.calls.find(([url]) => String(url).endsWith('/api/v1/labels/batches'));
    expect(JSON.parse(String(create?.[1]?.body))).toMatchObject({
      kind: 'places',
      unprinted: { placeId: office },
    });
  });

  it('a list of chosen things has no things-or-places choice', async () => {
    await renderApp(`/labels?loc=${IDS.home}&things=${T.hdmiCable}`);
    expect(await screen.findByRole('img', { name: '7KQ4MZ' })).toBeInTheDocument();
    expect(screen.queryByRole('radiogroup', { name: 'What to label' })).toBeNull();
  });

  it("a thing's Label sheet opens the builder for that thing", async () => {
    const { user, router } = await renderApp(`/t/${T.box3}`);
    await findHeading('Box 3');
    await user.click(await screen.findByRole('button', { name: 'Actions' }));
    await user.click(await screen.findByRole('menuitem', { name: /^Label/ }));
    // The label as it prints, then Print (#366).
    const sheet = await screen.findByRole('dialog', { name: 'Label' });
    expect(
      await within(sheet).findByRole('img', { name: /^The label as it prints/ }),
    ).toBeInTheDocument();
    await user.click(within(sheet).getByRole('link', { name: 'Print' }));
    await waitFor(() => expect(pathOf(router)).toBe('/labels'));
    expect(router.state.location.search).toMatchObject({ loc: IDS.home, things: T.box3 });
  });
});

describe("a thing's label preview", () => {
  async function openLabel() {
    const { user } = await renderApp(`/t/${T.box3}`);
    await findHeading('Box 3');
    await user.click(await screen.findByRole('button', { name: 'Actions' }));
    await user.click(await screen.findByRole('menuitem', { name: /^Label/ }));
    const sheet = await screen.findByRole('dialog', { name: 'Label' });
    await within(sheet).findByRole('img', { name: /^The label as it prints/ });
    return sheet;
  }
  const HINT = 'The place is left out. Change this when you print.';

  it('with "Print the place" on, shows the place and no hint', async () => {
    const sheet = await openLabel();
    expect(sheet.querySelector('[data-slot="label-place"]')).not.toBeNull();
    expect(within(sheet).queryByText(HINT)).toBeNull();
  });

  it('with it off, says the place is left out, so the missing line is no mystery (#695)', async () => {
    localStorage.setItem('kept.labels.place', 'off');
    const sheet = await openLabel();
    expect(sheet.querySelector('[data-slot="label-place"]')).toBeNull();
    expect(within(sheet).getByText(HINT)).toBeInTheDocument();
  });
});

describe('the print view', () => {
  const batch = (over: Partial<LabelBatch> = {}): LabelBatch => ({
    id: '01926f00-0000-7000-8000-000000100099',
    locationId: IDS.family,
    kind: 'things',
    stock: 'thermal_50x30',
    startCell: 1,
    createdAt: '2026-10-06T08:00:00Z',
    printedConfirmedAt: null,
    dismissedAt: null,
    labels: [
      {
        code: 'AR7HDM',
        url: 'https://kept.example/l/AR7HDM',
        kind: 'thing',
        name: 'كابل HDMI',
        path: 'غرفة المعيشة',
        targetId: T.arHdmi,
      },
    ],
    ...over,
  });

  it('keeps an Arabic name in its own direction and the code left to right, in Arabic', async () => {
    const state = ownerScenario();
    state.capture.labelBatches.unshift(batch());
    await renderApp('/labels/01926f00-0000-7000-8000-000000100099', { state, locale: 'ar' });
    const sheet = await screen.findByRole('region', { name: 'الورقة ١ من ١' });
    const name = within(sheet).getByText('كابل HDMI');
    expect(name.closest('p')).toHaveAttribute('dir', 'auto');
    const code = within(sheet).getByText('AR7‑HDM');
    expect(code.tagName).toBe('BDI');
    expect(code).toHaveAttribute('dir', 'ltr');
    // The paper is laid out left to right like the maker's sheet, whatever the page's direction.
    expect(sheet).toHaveAttribute('dir', 'ltr');
    expectLogicalOnly();
  });

  it('puts the title on its own row on a phone, the actions under it, Print first', async () => {
    const state = ownerScenario();
    state.capture.labelBatches.unshift(batch());
    await renderApp('/labels/01926f00-0000-7000-8000-000000100099', { state });
    const title = await screen.findByRole('heading', { level: 1, name: '1 label' });
    const actions = document.querySelector('[data-slot="label-actions"]') as HTMLElement;
    // Not in the title's row: the actions are a sibling of the row holding the back link.
    expect(actions.contains(title)).toBe(false);
    expect(title.closest('div.flex')?.contains(actions)).toBe(false);
    expect(
      within(actions)
        .getAllByRole('button')
        .map((b) => b.textContent),
    ).toEqual(['Print', 'Share as images']);
    expect(actions).toHaveClass('grid-cols-2', 'md:flex-row-reverse');
    expect(screen.getByRole('link', { name: 'Back to labels' })).toBeInTheDocument();
  });

  it('prints tape one label a page at its size, the code with no QR', async () => {
    const state = ownerScenario();
    state.capture.labelBatches.unshift(batch({ stock: 'tape_12' }));
    await renderApp('/labels/01926f00-0000-7000-8000-000000100099', { state });
    const sheet = await screen.findByRole('region', { name: 'Sheet 1 of 1' });
    expect(sheet.style.inlineSize).toBe('50mm');
    expect(sheet.style.blockSize).toBe('11.9mm');
    expect(within(sheet).getByText('AR7‑HDM')).toBeInTheDocument();
    expect(within(sheet).getByText('كابل HDMI')).toBeInTheDocument();
    expect(sheet.querySelector('[data-slot="label-qr"]')).toBeNull();
    expect(printPlace()).toBeNull();
    expect(screen.getByText('12 mm tape')).toBeInTheDocument();
    expect(
      screen.getByText('In the print dialog choose your label printer and this label size.'),
    ).toBeInTheDocument();
  });

  it('on a compact stock prints only the QR and the code', async () => {
    const state = ownerScenario();
    state.capture.labelBatches.unshift(batch({ stock: 'a4_65_38x21', startCell: 3 }));
    await renderApp('/labels/01926f00-0000-7000-8000-000000100099', { state });
    const sheet = await screen.findByRole('region', { name: 'Sheet 1 of 1' });
    expect(within(sheet).getByText('AR7‑HDM')).toBeInTheDocument();
    expect(within(sheet).queryByText('كابل HDMI')).toBeNull();
    expect(sheet.querySelector('[data-cell="3"]')).not.toBeNull();
    expect(printPlace()).toBeNull();
  });

  it('offers "Print the place" by Printer; off, the sheet leaves the place out (#695)', async () => {
    const state = ownerScenario();
    state.capture.labelBatches.unshift(batch());
    const { user } = await renderApp('/labels/01926f00-0000-7000-8000-000000100099', { state });
    const sheet = await screen.findByRole('region', { name: 'Sheet 1 of 1' });
    expect(sheet.querySelector('[data-slot="label-place"]')?.textContent).toBe('غرفة المعيشة');
    const box = screen.getByRole('checkbox', { name: /Print the place/ });
    expect(box).toBeChecked();
    await user.click(box);
    expect(box).not.toBeChecked();
    expect(sheet.querySelector('[data-slot="label-place"]')).toBeNull();
    expect(within(sheet).getByText('كابل HDMI')).toBeInTheDocument();
    // Remembered on this browser, for the builder and the next print.
    expect(localStorage.getItem('kept.labels.place')).toBe('off');
  });

  it('offers "What the label shows" for a reprint, outside the print itself', async () => {
    const state = ownerScenario();
    state.capture.labelBatches.unshift(batch());
    const { user } = await renderApp('/labels/01926f00-0000-7000-8000-000000100099', { state });
    const sheet = await screen.findByRole('region', { name: 'Sheet 1 of 1' });
    const choice = screen.getByRole('radiogroup', { name: 'What the label shows' });
    expect(choice.closest('header')).toHaveClass('print:hidden');
    await user.click(within(choice).getByRole('radio', { name: /^QR code and writing space/ }));
    await waitFor(() => expect(sheet.querySelector('[data-slot="label-qr"] path')).not.toBeNull());
    expect(sheet.textContent).toBe('');
    expect(printPlace()).toBeNull();
    await user.click(within(choice).getByRole('radio', { name: /^Blank/ }));
    expect(sheet.querySelector('[data-slot="label"]')).toBeEmptyDOMElement();
  });

  it('offers "Print cut lines" on a sheet, off until ticked, and remembers it for that sheet', async () => {
    const state = ownerScenario();
    state.capture.labelBatches.unshift(batch({ stock: 'a4_65_38x21' }));
    const { user } = await renderApp('/labels/01926f00-0000-7000-8000-000000100099', { state });
    const sheet = await screen.findByRole('region', { name: 'Sheet 1 of 1' });
    const box = screen.getByRole('checkbox', { name: /Print cut lines/ });
    expect(box).not.toBeChecked();
    expect(sheet.querySelectorAll('[data-slot="cut-line"]')).toHaveLength(0);
    await user.click(box);
    expect(box).toBeChecked();
    expect(sheet.querySelectorAll('[data-slot="cut-line"]')).toHaveLength(65);
    expect(localStorage.getItem('kept.labels.cutLines.a4_65_38x21')).toBe('on');
    await user.click(box);
    expect(sheet.querySelectorAll('[data-slot="cut-line"]')).toHaveLength(0);
    expect(localStorage.getItem('kept.labels.cutLines.a4_65_38x21')).toBe('off');
  });

  it('has no "Print cut lines" on a roll', async () => {
    const state = ownerScenario();
    state.capture.labelBatches.unshift(batch());
    await renderApp('/labels/01926f00-0000-7000-8000-000000100099', { state });
    await screen.findByRole('region', { name: 'Sheet 1 of 1' });
    expect(screen.queryByRole('checkbox', { name: /Print cut lines/ })).toBeNull();
  });

  it('keeps the cut lines when the label shows only a QR code, or nothing', async () => {
    const state = ownerScenario();
    state.capture.labelBatches.unshift(batch({ stock: 'a4_65_38x21' }));
    const { user } = await renderApp('/labels/01926f00-0000-7000-8000-000000100099', { state });
    const sheet = await screen.findByRole('region', { name: 'Sheet 1 of 1' });
    const box = screen.getByRole('checkbox', { name: /Print cut lines/ });
    await user.click(box);
    await user.click(screen.getByRole('radio', { name: /^QR code and writing space/ }));
    expect(sheet.textContent).toBe('');
    expect(sheet.querySelectorAll('[data-slot="cut-line"]')).toHaveLength(65);
    await user.click(screen.getByRole('radio', { name: /^Blank/ }));
    expect(sheet.querySelector('[data-slot="label"]')).toBeEmptyDOMElement();
    expect(sheet.querySelectorAll('[data-slot="cut-line"]')).toHaveLength(65);
    // Off again: the choice is remembered on this browser, and the next test starts without it.
    await user.click(box);
    expect(sheet.querySelectorAll('[data-slot="cut-line"]')).toHaveLength(0);
  });

  it('a blank batch has no "Print the place" in the print view (#695)', async () => {
    const state = ownerScenario();
    state.capture.labelBatches.unshift(
      batch({
        kind: 'blank',
        labels: [{ code: 'BL4NK1', url: 'https://kept.example/l/BL4NK1', kind: 'blank' }],
      }),
    );
    await renderApp('/labels/01926f00-0000-7000-8000-000000100099', { state });
    expect(await screen.findByRole('heading', { level: 1, name: '1 blank label' })).toBeVisible();
    expect(printPlace()).toBeNull();
  });
});
