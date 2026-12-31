/**
 * #366 on a location's List and Grid, against the mock server: Shift-click and Shift+Space select
 * every row from the one ticked last, the count is announced, and "Set a field…" stages one value
 * on every selected thing behind "Save N changes", saved with each row's version and undone
 * together, as the spreadsheet does.
 */
import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { INV_IDS } from '@/api/inventory/mock/fixtures';
import { inventoryPaths } from '@/api/inventory/paths';
import { IDS } from '@/api/mock/fixtures';
import { PHONE, WIDE } from '@/lib/media';
import { renderApp } from '@/test/app';
import { expectLogicalOnly } from '@/test/render';

vi.setConfig({ testTimeout: 20_000 });

/** jsdom has no matchMedia: the queries listed match (test/app.tsx unstubs after each). */
function viewport(...matching: string[]) {
  vi.stubGlobal('matchMedia', (q: string) => ({
    matches: matching.includes(q),
    media: q,
    onchange: null,
    addEventListener() {},
    removeEventListener() {},
    addListener() {},
    removeListener() {},
    dispatchEvent: () => false,
  }));
}

const contents = () => screen.findByRole('list', { name: 'Contents of Home' });
const boxes = () => screen.getAllByRole('checkbox', { name: /^Select / }) as HTMLInputElement[];
const ticked = () => boxes().filter((b) => b.checked);

describe('selecting a range (#366)', () => {
  it('Shift-click selects every row from the one ticked last, and the count is announced', async () => {
    const { user } = await renderApp(`/loc/${IDS.home}`);
    await contents();
    await user.click(screen.getByRole('button', { name: 'Select' }));
    const all = boxes();
    expect(all.length).toBeGreaterThan(3);
    await user.click(all[0] as HTMLInputElement);
    await user.keyboard('{Shift>}');
    await user.click(all[3] as HTMLInputElement);
    await user.keyboard('{/Shift}');
    expect(ticked()).toEqual(all.slice(0, 4));
    expect(screen.getByRole('status')).toHaveTextContent('4 selected');
    expect(screen.getByRole('toolbar', { name: 'Selection' })).toHaveTextContent('4 selected');
    // A plain tick takes one out again, and becomes the anchor.
    await user.click(all[1] as HTMLInputElement);
    expect(ticked()).toHaveLength(3);
  });

  it('Shift+Space does the same from the keyboard', async () => {
    const { user } = await renderApp(`/loc/${IDS.home}`);
    await contents();
    await user.click(screen.getByRole('button', { name: 'Select' }));
    const all = boxes();
    await user.click(all[1] as HTMLInputElement);
    (all[3] as HTMLInputElement).focus();
    await user.keyboard('{Shift>}{ }{/Shift}');
    expect(ticked()).toEqual(all.slice(1, 4));
  });

  it('works on the Grid too, which shows rows while selecting', async () => {
    const { user } = await renderApp(`/loc/${IDS.home}?view=grid`);
    await contents();
    await user.click(screen.getByRole('button', { name: 'Select' }));
    const all = boxes();
    await user.click(all[2] as HTMLInputElement);
    await user.keyboard('{Shift>}');
    await user.click(all[0] as HTMLInputElement);
    await user.keyboard('{/Shift}');
    expect(ticked()).toEqual(all.slice(0, 3));
  });
});

describe('Set a field on a List (#366)', () => {
  it('stages one value on every selected thing, saves them together and undoes them together', async () => {
    const { user, mock } = await renderApp(`/loc/${IDS.home}`);
    await contents();
    await user.click(screen.getByRole('button', { name: 'Select' }));
    await user.click(screen.getByRole('checkbox', { name: 'Select Galaxy S23' }));
    await user.click(screen.getByRole('checkbox', { name: 'Select Samsung TV, 55″' }));
    const bar = screen.getByRole('toolbar', { name: 'Selection' });
    // The spreadsheet's bar: the host's actions, then Pick up and Print labels.
    expect(within(bar).getByRole('button', { name: 'Set a field…' })).toBeEnabled();
    await user.click(within(bar).getByRole('button', { name: 'Set a field…' }));

    const dialog = await screen.findByRole('dialog', { name: 'Set a field on 2 things' });
    await user.click(within(dialog).getByRole('combobox', { name: 'Field' }));
    await user.click(await screen.findByRole('option', { name: 'Model' }));
    await user.type(within(dialog).getByRole('textbox', { name: 'Model' }), 'Gen 2');
    await user.click(within(dialog).getByRole('button', { name: 'Set' }));

    const changes = await screen.findByRole('region', { name: 'Changes' });
    expect(changes).toHaveTextContent('2 changes, on 2 things');
    // Read as sheet rows, by id, to stage them with their versions.
    expect(
      mock.calls.some((c) => c.method === 'GET' && c.path === inventoryPaths.thingsSheet),
    ).toBe(true);
    expect(screen.getAllByText('Not saved yet')).toHaveLength(2);

    await user.click(within(changes).getByRole('button', { name: 'Save 2 changes' }));
    await waitFor(() => expect(screen.queryByRole('region', { name: 'Changes' })).toBeNull());
    const sent = mock.lastCall('POST', inventoryPaths.thingsBulkEdit)?.body as {
      edits: { id: string; rowVersion: number; set: Record<string, unknown> }[];
    };
    expect(sent.edits).toHaveLength(2);
    for (const e of sent.edits) {
      expect(e.set).toEqual({ model: 'Gen 2' });
      expect(e.rowVersion).toEqual(expect.any(Number));
    }
    expect(screen.queryByText('Not saved yet')).toBeNull();

    expect(await screen.findByText('Saved 2 changes')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Undo' }));
    await waitFor(() => expect(mock.lastCall('POST', inventoryPaths.undoTogether)).toBeTruthy());
    expectLogicalOnly(bar);
  });

  it('is off offline (it needs the server)', async () => {
    const { user } = await renderApp(`/loc/${IDS.home}`);
    await contents();
    await user.click(screen.getByRole('button', { name: 'Select' }));
    await user.click(screen.getByRole('checkbox', { name: 'Select Galaxy S23' }));
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    window.dispatchEvent(new Event('offline'));
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Set a field…' })).toBeDisabled(),
    );
    vi.restoreAllMocks();
    window.dispatchEvent(new Event('online'));
  });
});

describe("the phone's compact selection bar", () => {
  const bar = () => screen.getByRole('toolbar', { name: 'Selection' });
  const more = () => within(bar()).getByRole('button', { name: 'More actions' });
  const start = async (path = `/loc/${IDS.home}`) => {
    viewport(PHONE);
    const app = await renderApp(path);
    await screen.findByRole('list', { name: /^Contents of / });
    await app.user.click(screen.getByRole('button', { name: 'Select' }));
    return app;
  };

  it('starts compact: the count, Select all, Move and Done, the rest folded away', async () => {
    await start();
    // Fixed above the bottom navigation, outside the page, not above the list.
    expect(bar().parentElement).toBe(document.body);
    expect(bar()).toHaveAttribute('data-selection-bar', 'compact');
    expect(bar()).toHaveTextContent('Choose things');
    const inBar = within(bar());
    expect(inBar.getByRole('button', { name: 'Select all' })).toBeEnabled();
    expect(inBar.getByRole('button', { name: 'Move' })).toBeDisabled();
    expect(inBar.getByRole('button', { name: 'Done' })).toBeEnabled();
    expect(more()).toHaveAttribute('aria-expanded', 'false');
    // Two rows that keep long labels on one line: the count, Select all and Done; then Move and
    // More actions sharing the width.
    const selectAll = inBar.getByRole('button', { name: 'Select all' });
    expect(selectAll.parentElement).toBe(inBar.getByRole('button', { name: 'Done' }).parentElement);
    const second = inBar.getByRole('button', { name: 'Move' }).parentElement as HTMLElement;
    expect(second).toBe(more().parentElement);
    expect(second).toHaveClass('flex', '[&>button]:flex-auto', '[&>button]:min-w-0');
    expect(bar()).toHaveClass('grid-cols-1');
    expect(selectAll.parentElement).toHaveClass('[&>button]:whitespace-nowrap');
    const panel = document.getElementById(more().getAttribute('aria-controls') as string);
    expect(panel).toHaveAttribute('hidden');
    // Folded: out of the accessibility tree, and nowhere else on the page.
    expect(screen.queryByRole('button', { name: 'Set a field…' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Print labels' })).toBeNull();
    // The list's last row can scroll clear of it.
    expect(document.querySelector('.h-\\[var\\(--selection-bar-h\\,0px\\)\\]')).not.toBeNull();
    expectLogicalOnly(bar());
  });

  it('counts what is ticked, and Select all takes every row', async () => {
    const { user } = await start();
    await user.click(screen.getByRole('checkbox', { name: 'Select Galaxy S23' }));
    await user.click(screen.getByRole('checkbox', { name: 'Select Samsung TV, 55″' }));
    expect(bar()).toHaveTextContent('2 selected');
    expect(screen.getByRole('status')).toHaveTextContent('2 selected');
    expect(within(bar()).getByRole('button', { name: 'Move' })).toBeEnabled();
    await user.click(within(bar()).getByRole('button', { name: 'Select all' }));
    expect(ticked()).toEqual(boxes());
  });

  it('unfolds the other actions and folds them again', async () => {
    const { user } = await start();
    await user.click(screen.getByRole('checkbox', { name: 'Select Galaxy S23' }));
    await user.click(more());
    expect(more()).toHaveAttribute('aria-expanded', 'true');
    const panel = document.getElementById(more().getAttribute('aria-controls') as string);
    expect(panel).not.toHaveAttribute('hidden');
    expect(panel).toHaveClass('overflow-y-auto');
    expect(within(bar()).getByRole('button', { name: 'Set a field…' })).toBeEnabled();
    expect(within(bar()).getByRole('button', { name: 'Move to Trash' })).toBeEnabled();
    // An action keeps working from there.
    await user.click(within(bar()).getByRole('button', { name: 'Set a field…' }));
    expect(
      await screen.findByRole('dialog', { name: 'Set a field on 1 thing' }),
    ).toBeInTheDocument();
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());

    await user.click(more());
    expect(more()).toHaveAttribute('aria-expanded', 'false');
    expect(panel).toHaveAttribute('hidden');
    expect(screen.queryByRole('button', { name: 'Set a field…' })).toBeNull();
  });

  it('keeps the actions that need the server off while offline', async () => {
    const { user } = await start();
    await user.click(screen.getByRole('checkbox', { name: 'Select Galaxy S23' }));
    await user.click(more());
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    window.dispatchEvent(new Event('offline'));
    await waitFor(() =>
      expect(within(bar()).getByRole('button', { name: 'Set a field…' })).toBeDisabled(),
    );
    vi.restoreAllMocks();
    window.dispatchEvent(new Event('online'));
  });

  it('moves the selected things from the bar, which goes with the selection', async () => {
    const { user, mock } = await start();
    await user.click(screen.getByRole('checkbox', { name: 'Select Galaxy S23' }));
    await user.click(within(bar()).getByRole('button', { name: 'Move' }));
    const dialog = await screen.findByRole('dialog', { name: 'Move to…' });
    await user.type(within(dialog).getByRole('searchbox', { name: 'Search places' }), 'shel');
    await user.click(await within(dialog).findByRole('radio', { name: /Shelves/ }));
    await user.click(within(dialog).getByRole('button', { name: 'Move here' }));
    await waitFor(() =>
      expect(mock.lastCall('POST', inventoryPaths.move)?.body).toEqual({
        thingIds: [INV_IDS.thing.phone],
        to: { placeId: INV_IDS.place.shelves },
      }),
    );
    await waitFor(() => expect(screen.queryByRole('toolbar', { name: 'Selection' })).toBeNull());
  });

  it('Done removes the bar and the room kept for it', async () => {
    const { user } = await start();
    await user.click(screen.getByRole('checkbox', { name: 'Select Galaxy S23' }));
    await user.click(within(bar()).getByRole('button', { name: 'Done' }));
    expect(screen.queryByRole('toolbar', { name: 'Selection' })).toBeNull();
    expect(screen.queryByRole('checkbox', { name: /^Select / })).toBeNull();
    expect(document.querySelector('[data-selection-bar]')).toBeNull();
    expect(document.documentElement.style.getPropertyValue('--selection-bar-h')).toBe('');
    expect(screen.getByRole('button', { name: 'Select' })).toBeInTheDocument();
  });

  it("is the same in a box's contents", async () => {
    const { user } = await start(`/t/${INV_IDS.thing.box3}`);
    await user.click(screen.getAllByRole('checkbox', { name: /^Select / })[0] as HTMLElement);
    expect(bar()).toHaveAttribute('data-selection-bar', 'compact');
    expect(bar()).toHaveTextContent('1 selected');
    expect(more()).toHaveAttribute('aria-expanded', 'false');
  });

  it('stays the one bar of the desktop, and of a phone-less jsdom', async () => {
    viewport(WIDE);
    const { user } = await renderApp(`/loc/${IDS.home}`);
    await contents();
    await user.click(screen.getByRole('button', { name: 'Select' }));
    await user.click(screen.getByRole('checkbox', { name: 'Select Galaxy S23' }));
    expect(bar()).not.toHaveAttribute('data-selection-bar');
    expect(bar().parentElement).not.toBe(document.body);
    expect(screen.queryByRole('button', { name: 'More actions' })).toBeNull();
    for (const name of ['Select all', 'Move', 'Set a field…', 'Move to Trash', 'Done']) {
      expect(within(bar()).getByRole('button', { name })).toBeInTheDocument();
    }
    expect(document.querySelector('.h-\\[var\\(--selection-bar-h\\,0px\\)\\]')).toBeNull();
  });
});
