/**
 * Account → Labels (#389) against the mock server: the sheet templates and the printers, a
 * sub-tab each, on the list standard (search and filters in the URL); a new template's figures
 * checked as they are typed, and saved into the list.
 */
import { customStockKey } from '@kept/shared';
import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import type { LabelTemplate, PrinterProfile } from '@/api/capture/types';
import { INV_IDS } from '@/api/inventory/mock/fixtures';
import { IDS, type MockState, ownerScenario } from '@/api/mock/fixtures';
import { rememberedCutLines, resetCutLines } from '@/components/labels/cut-lines';
import { renderApp } from '@/test/app';
import { expectLogicalOnly } from '@/test/render';

const ACCOUNT = INV_IDS.account.ibrahim;
const at = '2026-11-30T10:00:00.000Z';

// Made-up layouts that add up (not makers' templates).
const sheet = (id: string, name: string, extra: Partial<LabelTemplate> = {}): LabelTemplate => ({
  id,
  accountId: ACCOUNT,
  name,
  page: { w: 210, h: 297 },
  cols: 4,
  rows: 12,
  cell: { w: 45.7, h: 21.2 },
  gap: { x: 2.5, y: 0 },
  margin: { top: 21.3, bottom: 21.3, left: 9.85, right: 9.85 }, // logical-css-ignore: the paper's own sides
  rowVersion: 1,
  createdAt: at,
  updatedAt: at,
  ...extra,
});

const printer = (id: string, name: string, offsetX = 0): PrinterProfile => ({
  id,
  accountId: ACCOUNT,
  name,
  offsetX,
  offsetY: 0,
  scaleX: 100,
  scaleY: 100,
  rowVersion: 1,
  createdAt: at,
  updatedAt: at,
});

function withSetup(): MockState {
  const state = ownerScenario();
  state.capture.labelTemplates = [
    sheet('01926f00-0000-7000-8000-0000000e1001', 'Hall cupboard sheet'),
    sheet('01926f00-0000-7000-8000-0000000e1002', 'Tiny cupboard labels', {
      cols: 7,
      rows: 27,
      cell: { w: 25.4, h: 10 },
      margin: { top: 13.5, bottom: 13.5, left: 8.35, right: 8.35 }, // logical-css-ignore: the paper's own sides
    }),
  ];
  state.capture.printerProfiles = [
    printer('01926f00-0000-7000-8000-0000000e2001', 'Hall laser printer', -1.5),
    printer('01926f00-0000-7000-8000-0000000e2002', 'Study inkjet'),
  ];
  return state;
}

const rows = (name: string) =>
  within(screen.getByRole('region', { name })).queryAllByText(
    /Hall cupboard sheet|Tiny cupboard labels|Hall laser printer|Study inkjet/,
  );

/** The saved template called `name`. */
const savedSheet = (state: MockState, name: string) =>
  (state.capture.labelTemplates ?? []).find((s) => s.name === name);

/** The remembered "Print cut lines" of the template called `name`. */
const cutLinesOfSheet = (state: MockState, name: string) =>
  rememberedCutLines(customStockKey(savedSheet(state, name)?.id ?? ''));

afterEach(resetCutLines);

describe('Account → Labels: back to printing', () => {
  const BACK = { name: 'Print labels' };

  it('follows the builder to the settings and returns to the same selection', async () => {
    const { user, router } = await renderApp(
      `/labels?loc=${IDS.home}&things=${INV_IDS.thing.box3}`,
      {
        state: withSetup(),
      },
    );
    await user.click(await screen.findByRole('link', { name: 'Your own sheets and printers' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/settings/account/labels'));
    const back = await screen.findByRole('link', BACK);
    expect(back.className).toContain('min-h-11');
    // At the top: nothing else in the screen's content comes before it.
    const main = screen.getByRole('main');
    expect(main.querySelector('a[href^="/labels"]')).toBe(back);

    await user.click(screen.getByRole('radio', { name: 'Printers' }));
    await screen.findByText('Hall laser printer');
    expect(screen.getByRole('link', BACK)).toBeTruthy();
    await user.type(screen.getByRole('searchbox', { name: 'Search printers' }), 'Study');
    await waitFor(() => expect(rows('Printers')).toHaveLength(1));
    expect(router.state.location.search).toMatchObject({ q: 'Study', show: 'printers' });

    await user.click(screen.getByRole('link', BACK));
    await waitFor(() => expect(router.state.location.pathname).toBe('/labels'));
    expect(router.state.location.search).toEqual({ loc: IDS.home, things: INV_IDS.thing.box3 });
    expect(await screen.findByRole('link', { name: 'Your own sheets and printers' })).toBeTruthy();
  });

  it('shows no back link when entered directly, or with a return that is not a print source', async () => {
    for (const from of [
      '',
      '&from=https%3A%2F%2Fevil.example%2F',
      '&from=place%3Dx',
      '&from=%2Flabels',
    ]) {
      const { unmount } = await renderApp(`/settings/account/labels?account=${ACCOUNT}${from}`, {
        state: withSetup(),
      });
      await screen.findByText('Hall cupboard sheet');
      expect(screen.queryByRole('link', BACK)).toBeNull();
      unmount();
    }
  });
});

describe('Account → Labels', () => {
  it('lists the sheet templates, filtered by what their labels print, from the URL', async () => {
    await renderApp(`/settings/account/labels?account=${ACCOUNT}`, { state: withSetup() });
    await screen.findByText('Hall cupboard sheet');
    expect(screen.getByText('Tiny cupboard labels')).toBeTruthy();
    expectLogicalOnly();
  });

  it('lists a Eurobox sheet with its full name and sizes, and its actions edit, copy and delete it', async () => {
    const name = '20 L Euroboxes (A4, 8 labels)';
    const state = withSetup();
    state.capture.labelTemplates = [
      sheet('01926f00-0000-7000-8000-0000000e1003', name, {
        cols: 2,
        rows: 4,
        cell: { w: 99.1, h: 67.7 },
      }),
    ];
    const { user } = await renderApp(`/settings/account/labels?account=${ACCOUNT}`, { state });
    const title = await screen.findByText(name);
    const text = title.closest('div') as HTMLElement;
    const row = text.parentElement as HTMLElement;
    expect(
      within(row).getByText(/Page 210 × 297 mm.*2 × 4 labels, each 99\.1 × 67\.7 mm/),
    ).toBeTruthy();
    // On a phone the name and sizes take the whole row, the buttons wrap below; from sm up, one row.
    expect(text.className).toContain('basis-full');
    expect(text.className).toContain('sm:basis-0');
    const actions = within(row)
      .getAllByRole('button')
      .map((b) => b.textContent);
    expect(actions).toEqual(['Edit', 'Copy', 'Delete']);

    await user.click(within(row).getByRole('button', { name: 'Edit' }));
    expect(await screen.findByRole('textbox', { name: 'Name' })).toHaveValue(name);
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    await waitFor(() => expect(screen.queryByRole('textbox', { name: 'Name' })).toBeNull());

    const rowNow = () => screen.getByText(name).closest('div')?.parentElement as HTMLElement;
    await user.click(within(rowNow()).getByRole('button', { name: 'Copy' }));
    expect(await screen.findByRole('textbox', { name: 'Name' })).toHaveValue(`${name} (copy)`);
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    await waitFor(() => expect(screen.queryByRole('textbox', { name: 'Name' })).toBeNull());

    await user.click(within(rowNow()).getByRole('button', { name: 'Delete' }));
    const dialog = await screen.findByRole('alertdialog');
    await user.click(within(dialog).getByRole('button', { name: 'Delete' }));
    await waitFor(() => expect(state.capture.labelTemplates).toHaveLength(0));
  });

  it('a filter in the URL narrows the list: short ID only', async () => {
    await renderApp(`/settings/account/labels?account=${ACCOUNT}&f.content=code`, {
      state: withSetup(),
    });
    await screen.findByText('Tiny cupboard labels');
    expect(screen.queryByText('Hall cupboard sheet')).toBeNull();
  });

  it('the printers have their own tab, search and filter', async () => {
    await renderApp(`/settings/account/labels?account=${ACCOUNT}&show=printers&f.corrected=yes`, {
      state: withSetup(),
    });
    await screen.findByText('Hall laser printer');
    expect(screen.queryByText('Study inkjet')).toBeNull();
    expect(screen.getByText(/^Moved .+ across, .+ down$/)).toBeTruthy();
    await waitFor(() => expect(rows('Printers')).toHaveLength(1));
  });

  it('a new template saves only once its figures add up, then shows in the list', async () => {
    const state = withSetup();
    const { user } = await renderApp(`/settings/account/labels?account=${ACCOUNT}`, { state });
    await user.click(await screen.findByRole('button', { name: 'New sheet template' }));
    await user.type(screen.getByRole('textbox', { name: 'Name' }), 'Garage shelf sheet');
    await user.click(screen.getByRole('button', { name: 'Advanced' }));
    const fill = async (label: string, value: string) => {
      const field = screen.getByRole('textbox', { name: label });
      await user.clear(field);
      await user.type(field, `${value}{Tab}`);
    };
    for (const [label, value] of [
      ['Columns', '3'],
      ['Rows', '8'],
      ['Label width', '70'],
      ['Label height', '37'],
      ['Top margin', '0.5'],
      ['Bottom margin', '0.5'],
      ['Left margin', '0'],
      ['Right margin', '2'],
    ] as const) {
      await fill(label, value);
    }
    expect(screen.getByText("The figures don't add up")).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(state.capture.labelTemplates).toHaveLength(2);
    await fill('Right margin', '0');
    expect(screen.getByText('The figures add up to the page.')).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await screen.findByText('Garage shelf sheet');
    expect(state.capture.labelTemplates).toHaveLength(3);
    // A maker's figures: a sheet cut already.
    expect(cutLinesOfSheet(state, 'Garage shelf sheet')).toBe(false);
  });

  it('a sheet laid out from its columns and rows remembers its cut lines, on until unticked', async () => {
    const state = withSetup();
    const { user } = await renderApp(`/settings/account/labels?account=${ACCOUNT}`, { state });
    const box = () => screen.getByRole('checkbox', { name: /Print cut lines/ });
    const edit = async (name: string) => {
      const at = rowNames().indexOf(name);
      await user.click(screen.getAllByRole('button', { name: 'Edit' })[at] as HTMLElement);
    };
    const rowNames = () => rows('Sheet templates').map((el) => el.textContent);

    await user.click(await screen.findByRole('button', { name: 'New sheet template' }));
    await user.type(screen.getByRole('textbox', { name: 'Name' }), 'Tiny cupboard labels, plain');
    await user.type(screen.getByRole('textbox', { name: 'Columns' }), '3{Tab}');
    await user.type(screen.getByRole('textbox', { name: 'Rows' }), '8{Tab}');
    expect(box()).toBeChecked();
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await screen.findByText('Tiny cupboard labels, plain');
    expect(cutLinesOfSheet(state, 'Tiny cupboard labels, plain')).toBe(true);

    await edit('Tiny cupboard labels, plain');
    expect(box()).toBeChecked();
    await user.click(box());
    expect(box()).not.toBeChecked();
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await screen.findByText('Tiny cupboard labels, plain');
    expect(cutLinesOfSheet(state, 'Tiny cupboard labels, plain')).toBe(false);

    // A sheet from before: off, and nothing about it changes on a save.
    const before = savedSheet(state, 'Hall cupboard sheet');
    const { page, cell, gap, margin } = before as LabelTemplate;
    const figures = structuredClone({ page, cell, gap, margin });
    await edit('Hall cupboard sheet');
    expect(box()).not.toBeChecked();
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await screen.findByText('Hall cupboard sheet');
    expect(savedSheet(state, 'Hall cupboard sheet')).toMatchObject(figures);
  });
});
