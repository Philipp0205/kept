/**
 * Walking the house on a phone with the box-first layout: a room's page leads with its shelves and
 * boxes as large cards, in the order they stand on the map, its loose things under them, and the
 * path on one line. A wide screen and the box-first layout off keep the plain list.
 */
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { INV_IDS } from '@/api/inventory/mock/fixtures';
import { mapPaths } from '@/api/map/paths';
import type { LayoutBody } from '@/api/map/types';
import { IDS, type MockState, ownerScenario } from '@/api/mock/fixtures';
import { createMockApi, MockReply } from '@/api/mock/server';
import { setBoxFirst } from '@/lib/prefs';
import { findHeading, pathOf, renderApp } from '@/test/app';
import { expectLogicalOnly } from '@/test/render';

// Whole-app renders under a parallel run can pass the 5 s default.
vi.setConfig({ testTimeout: 15_000 });

const P = INV_IDS.place;
const T = INV_IDS.thing;
const SHELF = '01926f00-0000-7000-8000-000000000902';
const PAGE = `/p/${P.office}`;
/** What a wrapping path adds for its links, on a phone only. */
const PHONE_LINKS =
  'max-md:[&_a]:-mx-1 max-md:[&_a]:inline-flex max-md:[&_a]:min-h-11 max-md:[&_a]:items-center max-md:[&_a]:px-1';

/** The Office with a Desk drawer (the Cable box in it), a Shelf, Box 3 and a loose phone. */
function office(): MockState {
  const state = ownerScenario();
  const { places, things } = state.inventory;
  const drawer = places.find((p) => p.id === P.deskDrawer);
  const box = things.find((x) => x.id === T.box3);
  const phone = things.find((x) => x.id === T.phone);
  if (!drawer || !box || !phone) throw new Error('the fixtures have a drawer, a box and a phone');
  places.push({ ...drawer, id: SHELF, name: 'Shelf' });
  box.placeId = P.office;
  phone.placeId = P.office;
  return state;
}

/** Where these stand in their rooms, saved as an arrange session saves them. */
async function arranged(state: MockState, at: Record<string, [x: number, z: number]>) {
  const body: LayoutBody = {
    version: null,
    rooms: [],
    nodes: Object.entries(at).map(([id, [x, z]]) => ({
      id,
      x,
      z,
      rot: 0,
      model: 'box',
      hostId: null,
      height: null,
    })),
  };
  const res = await createMockApi(state).fetch(mapPaths.layout(IDS.home), {
    method: 'PUT',
    body: JSON.stringify(body),
  });
  expect(res.status).toBe(200);
  return state;
}

const contents = () => screen.findByRole('list', { name: 'Contents of Office' });
const cards = () => [...document.querySelectorAll<HTMLElement>('[data-walk-card]')];
const names = () => cards().map((c) => c.querySelector('bdi')?.textContent);
const findCards = async (n: number) => {
  await waitFor(() => expect(cards()).toHaveLength(n));
  return cards();
};

const wide = () =>
  vi.stubGlobal('matchMedia', (q: string) => ({
    matches: q === '(min-width: 768px)',
    media: q,
    addEventListener() {},
    removeEventListener() {},
  }));

describe('walking the house on a phone', () => {
  afterEach(() => setBoxFirst(true));

  it('a room shows its places and boxes as cards with what they hold, loose things under', async () => {
    await renderApp(PAGE, { state: office(), digits: 'western' });
    await findCards(3);
    // Nobody arranged the room: the list's own order, places then boxes.
    expect(names()).toEqual(['Desk drawer', 'Shelf', 'Box 3']);
    const [drawer, shelf, box] = cards();
    expect(drawer).toHaveAttribute('href', `/p/${P.deskDrawer}`);
    await waitFor(() => expect(drawer).toHaveTextContent(/1 box$/));
    expect(shelf).toHaveAttribute('href', `/p/${SHELF}`);
    expect(shelf).toHaveTextContent(/Empty$/);
    expect(box).toHaveAttribute('href', '/t/B0X3AA');
    expect(box).toHaveTextContent(/2 things$/);

    const ul = await contents();
    const heading = within(ul).getByRole('button', { name: 'Things here, 1' });
    const phone = within(ul).getByRole('link', { name: /Galaxy S23/ });
    expect(phone).not.toHaveAttribute('data-walk-card');
    expect(heading.compareDocumentPosition(phone)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    expect(box?.compareDocumentPosition(heading)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    expectLogicalOnly();
  });

  it('counts a place’s boxes as Kisten in German', async () => {
    const state = office();
    const { things } = state.inventory;
    const box = things.find((x) => x.id === T.box3);
    if (!box) throw new Error('the fixtures have a box');
    for (let i = 0; i < 3; i++)
      things.push({
        ...box,
        id: `01926f00-0000-7000-8000-0000000b000${i}`,
        name: `Shelf box ${i}`,
        shortCode: null,
        placeId: SHELF,
      });
    await renderApp(PAGE, { state, locale: 'de' });
    const [drawer, shelf] = await findCards(3);
    await waitFor(() => expect(drawer).toHaveTextContent(/1 Kiste$/));
    expect(shelf).toHaveTextContent(/3 Kisten$/);
  });

  it.each([
    ['how many things it holds, not its notes', { tracked: true, notes: true }, '2 things'],
    [
      'its notes when nothing in it is tracked',
      { tracked: false, notes: true },
      'Scart leads and old chargers',
    ],
    ['Empty with neither', { tracked: false, notes: false }, 'Empty'],
  ])('a box card says %s', async (_, { tracked, notes }, says) => {
    const state = office();
    const inv = state.inventory;
    const box3 = inv.things.find((x) => x.id === T.box3);
    if (!box3) throw new Error('the fixtures have a box');
    box3.notes = notes ? 'Scart leads and **old chargers**' : null;
    if (!tracked) inv.things = inv.things.filter((x) => x.containerId !== T.box3);
    await renderApp(PAGE, { state, digits: 'western' });
    const box = (await findCards(3))[2] as HTMLElement;
    // The last line of the card, and the only one of the three.
    await waitFor(() => expect(box.lastElementChild?.lastElementChild).toHaveTextContent(says));
    expect(box.lastElementChild?.lastElementChild?.textContent).toBe(says);
  });

  it('orders the cards as they stand in the room, what isn’t on the map last', async () => {
    // Box 3 stands left of the Shelf, a little further front: still the same row.
    const state = await arranged(office(), { [SHELF]: [200, 10], [T.box3]: [20, 40] });
    await renderApp(PAGE, { state });
    await waitFor(() => expect(names()).toEqual(['Box 3', 'Shelf', 'Desk drawer']));
  });

  it('puts what stands further back first', async () => {
    const state = await arranged(office(), {
      [P.deskDrawer]: [10, 300],
      [SHELF]: [200, 10],
      [T.box3]: [20, 150],
    });
    await renderApp(PAGE, { state });
    await waitFor(() => expect(names()).toEqual(['Shelf', 'Box 3', 'Desk drawer']));
  });

  it('keeps the list’s order when the map can’t be read', async () => {
    const { mock } = await renderApp(PAGE, {
      state: office(),
      setup: (m) =>
        m.on('GET', mapPaths.map(':id'), () => new MockReply(503, { error: 'x', code: 'x' })),
    });
    await findCards(3);
    await waitFor(() =>
      expect(mock.calls.some((c) => c.path === mapPaths.map(IDS.home))).toBe(true),
    );
    expect(names()).toEqual(['Desk drawer', 'Shelf', 'Box 3']);
  });

  it('shows a box that comes after the first page of things', async () => {
    const state = office();
    const { things } = state.inventory;
    const phone = things.find((x) => x.id === T.phone);
    if (!phone) throw new Error('the fixtures have a phone');
    for (let i = 0; i < 60; i++)
      things.push({
        ...phone,
        id: `01926f00-0000-7000-8000-0000000a${String(i).padStart(4, '0')}`,
        name: `Adapter ${i}`,
        shortCode: null,
      });
    const { user } = await renderApp(PAGE, { state, digits: 'western' });
    await findCards(3);
    expect(names()).toContain('Box 3');
    await user.click(screen.getByRole('button', { name: 'Load more' }));
    // Still one card for it, and every loose thing.
    expect(await screen.findByRole('button', { name: 'Things here, 61' })).toBeInTheDocument();
    expect(names()).toEqual(['Desk drawer', 'Shelf', 'Box 3']);
  });

  it('walks room, shelf, box: each a tap, each with its path', async () => {
    const { user, router } = await renderApp(PAGE, { state: office() });
    await user.click((await findCards(3))[0] as HTMLElement);
    await findHeading('Desk drawer');
    expect(pathOf(router)).toBe(`/p/${P.deskDrawer}`);
    const path = screen.getByRole('navigation', { name: 'Path' });
    // One line that scrolls sideways, every step above a link.
    expect(within(path).getByRole('list')).toHaveClass('flex-nowrap', 'overflow-x-auto');
    expect(within(path).getByRole('list')).toHaveClass('[&_a]:inline-flex', '[&_a]:min-h-11');
    expect(within(path).getByRole('list')).not.toHaveClass('max-md:[&_a]:px-1');
    expect(path).toHaveClass('-my-2', 'w-0', 'min-w-full');
    expect(within(path).getByRole('list')).not.toHaveClass('flex-wrap');
    expect(
      within(path)
        .getAllByRole('link')
        .map((a) => a.textContent),
    ).toEqual(['Home', 'Office']);
    await waitFor(() => expect(names()).toEqual(['Cable box']));
    await user.click(cards()[0] as HTMLElement);
    await findHeading('Cable box');
    const where = screen.getByRole('navigation', { name: 'Where it is' });
    expect(within(where).getByRole('list')).toHaveClass('flex-nowrap', 'overflow-x-auto');
    expect(
      within(where)
        .getAllByRole('link')
        .map((a) => a.textContent),
    ).toEqual(['Home', 'Office', 'Desk drawer']);
    expect(within(where).getByText('Cable box').closest('li')).toHaveAttribute(
      'aria-current',
      'page',
    );
    // What is in the box, to take out.
    expect(await screen.findByRole('link', { name: /HDMI cable, 2 m/ })).toBeInTheDocument();
  });

  it('Select shows the plain list with every thing to tick, and Done the cards again', async () => {
    const { user } = await renderApp(PAGE, { state: office() });
    await findCards(3);
    await user.click(screen.getByRole('button', { name: 'Select' }));
    expect(cards()).toHaveLength(0);
    expect(screen.getByRole('checkbox', { name: 'Select Box 3' })).toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: 'Select Galaxy S23' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Done' }));
    await findCards(3);
  });

  it('a long press on a box card starts selecting with that box ticked', async () => {
    const { router } = await renderApp(PAGE, { state: office() });
    const [, , box] = await findCards(3);
    const at = { pointerId: 1, isPrimary: true, button: 0, pointerType: 'touch' };
    fireEvent.pointerDown(box as HTMLElement, at);
    await new Promise((r) => setTimeout(r, 550));
    await waitFor(() =>
      expect(screen.getByRole('checkbox', { name: 'Select Box 3' })).toBeChecked(),
    );
    fireEvent.pointerUp(box as HTMLElement, at);
    fireEvent.click(box as HTMLElement, { detail: 1 });
    expect(cards()).toHaveLength(0);
    expect(screen.getByRole('toolbar', { name: 'Selection' })).toHaveTextContent('1 selected');
    // The app puts the place's short address in; letting go did not open the box.
    expect(router.state.location.pathname).toMatch(/^\/p\//);
    expect(router.state.location.pathname).not.toMatch(/^\/t\//);
  });

  it('a long press on a place card selects nothing', async () => {
    await renderApp(PAGE, { state: office() });
    const [drawer] = await findCards(3);
    const at = { pointerId: 1, isPrimary: true, button: 0, pointerType: 'touch' };
    fireEvent.pointerDown(drawer as HTMLElement, at);
    await new Promise((r) => setTimeout(r, 550));
    fireEvent.pointerUp(drawer as HTMLElement, at);
    expect(screen.queryByRole('toolbar', { name: 'Selection' })).toBeNull();
    expect(cards()).toHaveLength(3);
  });

  it.each(['q=box', 'sort=updated', 'group=type', 'view=grid'])(
    'with %s in the address, the list is as it was',
    async (search) => {
      await renderApp(`${PAGE}?${search}`, { state: office() });
      expect(await within(await contents()).findByRole('link', { name: /Box 3/ })).toBeVisible();
      expect(cards()).toHaveLength(0);
    },
  );

  it.each(['the box-first layout off', 'a wide screen'])('nothing changes with %s', async (how) => {
    if (how === 'a wide screen') wide();
    else setBoxFirst(false);
    const { mock } = await renderApp(PAGE, { state: office(), digits: 'western' });
    const ul = await contents();
    expect(within(ul).getByRole('button', { name: 'Places, 2' })).toBeInTheDocument();
    expect(within(ul).getByRole('button', { name: 'Things here, 2' })).toBeInTheDocument();
    expect(ul).not.toHaveAttribute('data-tile-size');
    expect(cards()).toHaveLength(0);
    const path = screen.getByRole('navigation', { name: 'Path' });
    expect(path).not.toHaveAttribute('class');
    // Wrapping, each link a thumb tall below 768 px only.
    expect(within(path).getByRole('list').className).toBe(
      `m-0 flex list-none flex-wrap items-center gap-x-1 gap-y-0.5 p-0 text-[13px] font-medium leading-snug ${PHONE_LINKS}`,
    );
    expect(mock.calls.some((c) => c.path === mapPaths.map(IDS.home))).toBe(false);
  });

  it.each(['the box-first layout off', 'a wide screen'])(
    'a box’s path wraps, its links a thumb tall on a phone, with %s',
    async (how) => {
      if (how === 'a wide screen') wide();
      else setBoxFirst(false);
      await renderApp(`/t/${T.cableBox}`);
      await findHeading('Cable box');
      const where = screen.getByRole('navigation', { name: 'Where it is' });
      expect(where.className).toBe('text-small text-ink-2');
      expect(within(where).getByRole('list').className).toBe(
        `m-0 flex list-none flex-wrap items-center gap-1 p-0 ${PHONE_LINKS}`,
      );
      expect(within(where).queryByText('Cable box')).toBeNull();
    },
  );
});
