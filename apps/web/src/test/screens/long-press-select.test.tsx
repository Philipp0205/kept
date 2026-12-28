/**
 * A long press on a thing starts selecting with it, in a location's List and Grid, a box's photos
 * and a tag's page, against the mock server. While selecting, a tap on a row ticks it; the
 * keyboard's Enter still opens it, and places and a viewer's rows only open.
 */
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { INV_IDS } from '@/api/inventory/mock/fixtures';
import { IDS, ownerScenario } from '@/api/mock/fixtures';
import { renderApp } from '@/test/app';

vi.setConfig({ testTimeout: 20_000 });

const HOME = `/loc/${IDS.home}`;
/** Home's address once open: the app puts its name in. */
const HOME_ADDRESS = '/loc/home-0000b002';
const at = { pointerId: 1, isPrimary: true, button: 0, pointerType: 'touch' };
const list = (name: string | RegExp = 'Contents of Home') => screen.findByRole('list', { name });
const link = async (name: RegExp, of?: string | RegExp) =>
  within(await list(of)).getByRole('link', { name });
const box = (name: string | RegExp) => screen.getByRole('checkbox', { name }) as HTMLInputElement;
const ticked = () =>
  (screen.queryAllByRole('checkbox', { name: /^Select / }) as HTMLInputElement[]).filter(
    (b) => b.checked,
  );

const hold = async (el: HTMLElement) => {
  fireEvent.pointerDown(el, at);
  await new Promise((r) => setTimeout(r, 550));
};
/** Lets go over `el`, which is what is under the finger by then. */
const release = (el: HTMLElement) => {
  fireEvent.pointerUp(el, at);
  fireEvent.click(el, { detail: 1 });
};

describe('a long press on a thing', () => {
  it('starts selecting with it ticked, and letting go does not open it', async () => {
    const { user, router } = await renderApp(HOME);
    await hold(await link(/Galaxy S23/));
    await waitFor(() => expect(box('Select Galaxy S23')).toBeChecked());
    release(await link(/Galaxy S23/));
    expect(ticked()).toEqual([box('Select Galaxy S23')]);
    expect(screen.getByRole('toolbar', { name: 'Selection' })).toHaveTextContent('1 selected');

    // A tap on another row ticks it, and again unticks it.
    await user.click(await link(/Samsung TV/));
    expect(ticked()).toHaveLength(2);
    await user.click(await link(/Samsung TV/));
    expect(ticked()).toEqual([box('Select Galaxy S23')]);
    // Its checkbox ticks once, not twice.
    await user.click(box('Select Samsung TV, 55″'));
    expect(ticked()).toHaveLength(2);
    expect(router.state.location.pathname).toBe(HOME_ADDRESS);
  });

  it('with a finger that drifts 12 px while holding', async () => {
    const { router } = await renderApp(HOME);
    const row = await link(/Galaxy S23/);
    fireEvent.pointerDown(row, { ...at, clientX: 50, clientY: 50 });
    fireEvent.pointerMove(row, { ...at, clientX: 50, clientY: 62 });
    await new Promise((r) => setTimeout(r, 550));
    await waitFor(() => expect(box('Select Galaxy S23')).toBeChecked());
    release(await link(/Galaxy S23/));
    expect(ticked()).toEqual([box('Select Galaxy S23')]);
    expect(router.state.location.pathname).toBe(HOME_ADDRESS);
  });

  it("keeps the browser's own long-press menu, callout and text selection off the row", async () => {
    await renderApp(HOME);
    const row = await link(/Galaxy S23/);
    // There before the press: iOS decides on its callout as the finger lands.
    expect(row.closest('.select-none.\\[-webkit-touch-callout\\:none\\]')).not.toBeNull();
    fireEvent.pointerDown(row, at);
    fireEvent.pointerCancel(row, at);
    expect(fireEvent.contextMenu(row)).toBe(false);
  });

  it('on the Grid too, which goes back to rows', async () => {
    const { router } = await renderApp(`${HOME}?view=grid`);
    await waitFor(async () => expect(await list()).toHaveAttribute('data-tile-size'));
    await hold(await link(/Galaxy S23/));
    await waitFor(() => expect(box('Select Galaxy S23')).toBeChecked());
    expect(await list()).not.toHaveAttribute('data-tile-size');
    // The tile is gone; another row may be under the finger.
    release(await link(/Samsung TV/));
    expect(ticked()).toEqual([box('Select Galaxy S23')]);
    expect(router.state.location.pathname).toBe(HOME_ADDRESS);
  });

  it("on a box's photos, which stay above the rows with a ring on the ticked ones", async () => {
    const { user, router } = await renderApp(`/t/${INV_IDS.thing.box3}?view=photos`);
    const photos = await screen.findByRole('region', { name: /^Photos of what's in/ });
    const tile = within(photos).getAllByRole('link')[0] as HTMLElement;
    const path = router.state.location.pathname;
    await hold(tile);
    await waitFor(() => expect(ticked()).toHaveLength(1));
    release(tile);
    expect(ticked()).toHaveLength(1);
    expect(tile.parentElement).toHaveClass('outline-ink');
    await user.click(tile);
    expect(ticked()).toHaveLength(0);
    expect(tile.parentElement).not.toHaveClass('outline-ink');
    expect(router.state.location.pathname).toBe(path);
  });

  it("on a tag's page", async () => {
    const tag = `/tags/${INV_IDS.tag.tools}`;
    const { user, router } = await renderApp(tag);
    await hold(await link(/Bosch drill/, 'Things tagged tools'));
    await waitFor(() => expect(box(/^Select Bosch drill/)).toBeChecked());
    release(await link(/Bosch drill/, 'Things tagged tools'));
    expect(ticked()).toHaveLength(1);
    await user.click(await link(/Bosch drill/, 'Things tagged tools'));
    expect(ticked()).toHaveLength(0);
    expect(router.state.location.pathname).toBe(tag);
  });
});

describe('what stays as it was', () => {
  it('a tap opens the thing', async () => {
    const { user, router } = await renderApp(HOME);
    await user.click(await link(/Galaxy S23/));
    await waitFor(() => expect(router.state.location.pathname).toMatch(/^\/t\//));
  });

  it.each([
    [
      'moving 20 px',
      (el: HTMLElement) => fireEvent.pointerMove(el, { ...at, clientX: 50, clientY: 70 }),
    ],
    ['a scroll (pointercancel)', (el: HTMLElement) => fireEvent.pointerCancel(el, at)],
  ])('%s selects nothing', async (_, happens) => {
    await renderApp(HOME);
    const row = await link(/Galaxy S23/);
    fireEvent.pointerDown(row, { ...at, clientX: 50, clientY: 50 });
    happens(row);
    await new Promise((r) => setTimeout(r, 550));
    expect(screen.queryByRole('toolbar', { name: 'Selection' })).toBeNull();
    expect(ticked()).toHaveLength(0);
  });

  it('the Select button starts with nothing ticked; Shift-click on a row takes the range', async () => {
    const { user } = await renderApp(HOME);
    await list();
    await user.click(screen.getByRole('button', { name: 'Select' }));
    expect(ticked()).toHaveLength(0);
    const all = screen.getAllByRole('checkbox', { name: /^Select / });
    const row = (i: number) =>
      within(all[i]?.closest('[data-list-row]') as HTMLElement).getByRole('link');
    await user.click(row(0));
    await user.keyboard('{Shift>}');
    await user.click(row(2));
    await user.keyboard('{/Shift}');
    expect(ticked()).toEqual(all.slice(0, 3));
  });

  it('Enter on a row opens it while selecting', async () => {
    const { user, router } = await renderApp(HOME);
    await list();
    await user.click(screen.getByRole('button', { name: 'Select' }));
    // The browser's click for Enter has no click count.
    fireEvent.click(await link(/Galaxy S23/), { detail: 0 });
    await waitFor(() => expect(router.state.location.pathname).toMatch(/^\/t\//));
  });

  it('a place is not selectable', async () => {
    await renderApp(HOME);
    await hold(await link(/^Kitchen/));
    expect(screen.queryByRole('toolbar', { name: 'Selection' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Select' })).toBeInTheDocument();
  });

  it('a viewer selects nothing', async () => {
    const state = ownerScenario();
    const home = state.locations.find((l) => l.id === IDS.home);
    if (home) home.role = 'viewer';
    await renderApp(HOME, { state });
    await hold(await link(/Galaxy S23/));
    expect(screen.queryByRole('checkbox', { name: /^Select / })).toBeNull();
  });
});
