/**
 * Finding the way on a phone with the box-first layout: the location map, small, on top of a
 * location's and a place's page, saying where you are, each room and piece of furniture a tap
 * away, and the cards of what is there under it, in place of the layout switch. A wide screen and
 * the box-first layout off keep the switch, and draw no map.
 */
import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { INV_IDS } from '@/api/inventory/mock/fixtures';
import { mapPaths } from '@/api/map/paths';
import { mapKeys } from '@/api/map/queries';
import type { LayoutBody } from '@/api/map/types';
import { IDS, type MockState, ownerScenario } from '@/api/mock/fixtures';
import { createMockApi } from '@/api/mock/server';
import { setBoxFirst } from '@/lib/prefs';
import { findHeading, pathOf, renderApp } from '@/test/app';
import { expectLogicalOnly } from '@/test/render';

// Whole-app renders under a parallel run can pass the 5 s default.
vi.setConfig({ testTimeout: 15_000 });

const P = INV_IDS.place;
const T = INV_IDS.thing;
const UPSTAIRS = '01926f00-0000-7000-8000-000000000901';
const SHELF = '01926f00-0000-7000-8000-000000000902';
const TRAY = '01926f00-0000-7000-8000-000000000903';
const HOME = `/loc/${IDS.home}`;

/** Home with a floor, Upstairs, holding the Office; in the Office a Desk drawer with a Pen tray in
 * it, and a Shelf. The other rooms are on no floor. */
function house(): MockState {
  const state = ownerScenario();
  const { places } = state.inventory;
  const office = places.find((p) => p.id === P.office);
  const drawer = places.find((p) => p.id === P.deskDrawer);
  if (!office || !drawer) throw new Error('the fixtures have an Office with a Desk drawer');
  places.push(
    { ...office, id: UPSTAIRS, name: 'Upstairs', kindKey: 'floor', shortCode: null, sort: 0 },
    { ...drawer, id: SHELF, name: 'Shelf' },
    { ...drawer, id: TRAY, name: 'Pen tray', parentId: P.deskDrawer },
  );
  office.parentId = UPSTAIRS;
  return state;
}

const room = (id: string, x: number, w: number): LayoutBody['rooms'][number] => ({
  id,
  x,
  z: 0,
  w,
  d: 400,
  kind: 'room',
  surface: 'wood',
});
const node = (id: string, x: number, z: number): LayoutBody['nodes'][number] => ({
  id,
  x,
  z,
  rot: 0,
  model: 'box',
  hostId: null,
  height: null,
});

/** Saved as an arrange session saves it. */
async function arranged(
  state: MockState,
  rooms: LayoutBody['rooms'],
  nodes: LayoutBody['nodes'] = [],
): Promise<MockState> {
  const body: LayoutBody = { version: null, rooms, nodes };
  const res = await createMockApi(state).fetch(mapPaths.layout(IDS.home), {
    method: 'PUT',
    body: JSON.stringify(body),
  });
  expect(res.status).toBe(200);
  return state;
}

/** The house with the Kitchen and the Living room side by side, and the Office's furniture. */
const mapped = () =>
  arranged(
    house(),
    [room(P.kitchen, 0, 300), room(P.livingRoom, 300, 500), room(P.office, 0, 400)],
    [node(P.deskDrawer, 50, 50), node(SHELF, 250, 200)],
  );

const excerpts = () => [...document.querySelectorAll<HTMLElement>('[data-map-excerpt]')];
const findExcerpt = async () => {
  await waitFor(() => expect(excerpts()).toHaveLength(1));
  return excerpts()[0] as HTMLElement;
};
const marked = (el: HTMLElement) => [...el.querySelectorAll<HTMLElement>('[data-current="true"]')];
const cards = () => [...document.querySelectorAll<HTMLElement>('[data-walk-card]')];
const names = () => cards().map((c) => c.querySelector('bdi')?.textContent);
const findCard = async (name: string) => {
  await waitFor(() => expect(names()).toContain(name));
  return cards()[names().indexOf(name)] as HTMLElement;
};
const layouts = () => screen.queryByRole('radiogroup', { name: 'Layout' });

const wide = () =>
  vi.stubGlobal('matchMedia', (q: string) => ({
    matches: q === '(min-width: 768px)',
    media: q,
    addEventListener() {},
    removeEventListener() {},
  }));

const PAGES = [
  ['the location', HOME, 'Home'],
  ['a floor', `/p/${UPSTAIRS}`, 'Upstairs'],
  ['a room', `/p/${P.office}`, 'Office'],
  ['furniture', `/p/${P.deskDrawer}`, 'Desk drawer'],
] as const;

describe('the map over the cards on a phone', () => {
  afterEach(() => setBoxFirst(true));

  it.each(PAGES)('%s has the map on top and no layout switch', async (_, path, heading) => {
    await renderApp(path, { state: await mapped() });
    await findHeading(heading);
    const excerpt = await findExcerpt();
    const card = await waitFor(() => {
      const first = cards()[0];
      if (!first) throw new Error('no card yet');
      return first;
    });
    expect(excerpt.compareDocumentPosition(card)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    expect(excerpt).toHaveAccessibleName('Map of Home');
    expect(layouts()).toBeNull();
    expectLogicalOnly();
  });

  it('a location switches between its floors with arranged rooms', async () => {
    const { user } = await renderApp(HOME, { state: await mapped() });
    const excerpt = await findExcerpt();
    expect(within(excerpt).getByRole('link', { name: /^Kitchen/ })).toBeInTheDocument();
    expect(within(excerpt).getByRole('link', { name: /^Living room/ })).toBeInTheDocument();
    expect(within(excerpt).queryByRole('link', { name: /^Office/ })).toBeNull();
    expect(marked(excerpt)).toHaveLength(0);
    await user.click(within(excerpt).getByRole('radio', { name: 'Upstairs' }));
    expect(within(excerpt).getByRole('link', { name: /^Office/ })).toBeInTheDocument();
    expect(within(excerpt).queryByRole('link', { name: /^Kitchen/ })).toBeNull();
  });

  it('offers no floor with nothing arranged on it', async () => {
    await renderApp(HOME, { state: await arranged(house(), [room(P.office, 0, 400)]) });
    const excerpt = await findExcerpt();
    expect(within(excerpt).getByRole('link', { name: /^Office/ })).toBeInTheDocument();
    expect(within(excerpt).queryByRole('radiogroup')).toBeNull();
  });

  it('marks the room you are in, and draws its furniture where it stands', async () => {
    await renderApp(`/p/${P.office}`, { state: await mapped() });
    const excerpt = await findExcerpt();
    const office = within(excerpt).getByRole('link', { name: /^Office/ });
    expect(marked(excerpt)).toEqual([office]);
    // Not the router's `page`: on a map it is the location.
    expect(office).toHaveAttribute('aria-current', 'location');
    const drawer = within(excerpt).getByRole('link', { name: 'Desk drawer' });
    const shelf = within(excerpt).getByRole('link', { name: 'Shelf' });
    expect(drawer).toHaveAttribute('href', `/p/${P.deskDrawer}`);
    expect(Number.parseFloat(drawer.style.insetInlineStart)).toBeLessThan(
      Number.parseFloat(shelf.style.insetInlineStart),
    );
    expect(Number.parseFloat(drawer.style.top)).toBeLessThan(Number.parseFloat(shelf.style.top));
    const furniture = [...excerpt.querySelectorAll('rect[data-kind="furniture"]')];
    expect(furniture.map((r) => [r.getAttribute('x'), r.getAttribute('y')])).toEqual([
      ['50', '50'],
      ['250', '200'],
    ]);
  });

  it.each([
    ['the furniture you are at', P.deskDrawer, 'Desk drawer'],
    ['the furniture around a place inside it', TRAY, 'Pen tray'],
  ])('marks %s', async (_, id, heading) => {
    await renderApp(`/p/${id}`, { state: await mapped() });
    await findHeading(heading);
    const excerpt = await findExcerpt();
    const drawer = within(excerpt).getByRole('link', { name: 'Desk drawer' });
    expect(marked(excerpt)).toEqual([drawer]);
    expect(drawer).toHaveAttribute('aria-current', 'location');
    expect(within(excerpt).getByRole('link', { name: 'Shelf' })).toBeInTheDocument();
    expect(within(excerpt).getByRole('link', { name: /^Office/ })).toBeInTheDocument();
  });

  it('a tap goes to a room, then to furniture in it, then to the furniture beside it', async () => {
    const { user, router } = await renderApp(`/p/${UPSTAIRS}`, { state: await mapped() });
    await user.click(within(await findExcerpt()).getByRole('link', { name: /^Office/ }));
    await findHeading('Office');
    expect(pathOf(router)).toBe('/p/R00M4K');
    await user.click(within(await findExcerpt()).getByRole('link', { name: 'Desk drawer' }));
    await findHeading('Desk drawer');
    expect(pathOf(router)).toBe(`/p/${P.deskDrawer}`);
    await user.click(within(await findExcerpt()).getByRole('link', { name: 'Shelf' }));
    await findHeading('Shelf');
    expect(pathOf(router)).toBe(`/p/${SHELF}`);
  });

  it('a tap goes from one room to the next', async () => {
    const { user, router } = await renderApp(`/p/${P.kitchen}`, { state: await mapped() });
    await user.click(within(await findExcerpt()).getByRole('link', { name: /^Living room/ }));
    await findHeading('Living room');
    expect(pathOf(router)).toBe(`/p/${P.livingRoom}`);
  });
});

describe('the cards under the map', () => {
  afterEach(() => setBoxFirst(true));

  it('a location’s rooms in the order they stand, then those not on the map; no boxes', async () => {
    const state = ownerScenario();
    const box = state.inventory.things.find((x) => x.id === T.box3);
    if (!box?.isContainer) throw new Error('the fixtures have a box');
    await renderApp(HOME, {
      state: await arranged(state, [room(P.office, 0, 400), room(P.kitchen, 400, 300)]),
    });
    await waitFor(() => expect(names().slice(0, 2)).toEqual(['Office', 'Kitchen']));
    expect(names().slice(2)).toContain('Bedroom');
    expect(cards().every((c) => c.getAttribute('href')?.startsWith('/p/'))).toBe(true);
    // The box is still listed, a row among the things.
    const ul = screen.getByRole('list', { name: 'Contents of Home' });
    expect(ul.querySelector('a[href="/t/B0X3AA"]')).toHaveTextContent('Box 3');
    // Not drawn, so only the card leads there.
    expect(within(await findExcerpt()).queryByRole('link', { name: /^Bedroom/ })).toBeNull();
  });

  it('furniture nobody arranged is a card only', async () => {
    const state = await arranged(house(), [room(P.office, 0, 400)], [node(P.deskDrawer, 50, 50)]);
    await renderApp(`/p/${P.office}`, { state });
    expect(await findCard('Shelf')).toHaveAttribute('href', `/p/${SHELF}`);
    const excerpt = await findExcerpt();
    expect(within(excerpt).getByRole('link', { name: 'Desk drawer' })).toBeInTheDocument();
    expect(within(excerpt).queryByRole('link', { name: 'Shelf' })).toBeNull();
  });

  it.each([
    ['a location with no map', HOME, 'Kitchen', []],
    ['a room not on the map', `/p/${P.office}`, 'Desk drawer', [room(P.kitchen, 0, 300)]],
    ['a floor with nothing arranged', `/p/${UPSTAIRS}`, 'Office', [room(P.kitchen, 0, 300)]],
    ['furniture in such a room', `/p/${P.deskDrawer}`, 'Pen tray', [room(P.kitchen, 0, 300)]],
  ] as const)('%s has the cards alone', async (_, path, card, rooms) => {
    // The chunk that draws it is in, so an excerpt that is there would show.
    await import('@/map/excerpt');
    const { queryClient } = await renderApp(path, { state: await arranged(house(), [...rooms]) });
    await waitFor(() => expect(queryClient.getQueryData(mapKeys.map(IDS.home))).toBeDefined());
    expect(await findCard(card)).toBeInTheDocument();
    expect(excerpts()).toHaveLength(0);
    expect(layouts()).toBeNull();
  });

  it('never on the Unplaced area', async () => {
    await import('@/map/excerpt');
    await renderApp(`/p/${P.homeUnplaced}`, { state: await mapped() });
    await findHeading('Unplaced');
    await screen.findByRole('list', { name: 'Contents of Unplaced' });
    expect(excerpts()).toHaveLength(0);
  });
});

describe('what the address and the settings say', () => {
  afterEach(() => setBoxFirst(true));

  it.each([
    ['a location', HOME, 'Home', `kept.loc.view.${IDS.ibrahim}.${IDS.home}`],
    ['a place', `/p/${P.office}`, 'Office', `kept.place.view.${IDS.ibrahim}.${P.office}`],
  ])('%s ignores a remembered layout, and keeps it for a wide screen', async (_, path, h, key) => {
    localStorage.setItem(key, 'graph');
    const { router } = await renderApp(path, { state: await mapped() });
    await findHeading(h);
    await findExcerpt();
    await waitFor(() => expect(cards().length).toBeGreaterThan(0));
    expect(router.state.location.search).not.toHaveProperty('view');
    expect(localStorage.getItem(key)).toBe('graph');
  });

  it('?view=graph still opens the graph, with the switch', async () => {
    await renderApp(`${HOME}?view=graph`, { state: await mapped() });
    expect(await screen.findByRole('group', { name: /^Graph of/ })).toBeInTheDocument();
    expect(layouts()).toBeInTheDocument();
    expect(excerpts()).toHaveLength(0);
  });

  it.each(
    PAGES.flatMap(([what, path, heading]) =>
      (['a wide screen', 'the box-first layout off'] as const).map(
        (how) => [what, how, path, heading] as const,
      ),
    ),
  )('%s with %s keeps the switch, and no map', async (_, how, path, heading) => {
    if (how === 'a wide screen') wide();
    else setBoxFirst(false);
    const { mock } = await renderApp(path, { state: await mapped() });
    await findHeading(heading);
    expect(await screen.findByRole('radiogroup', { name: 'Layout' })).toBeInTheDocument();
    await screen.findByRole('list', { name: `Contents of ${heading}` });
    expect(excerpts()).toHaveLength(0);
    expect(cards()).toHaveLength(0);
    expect(mock.calls.some((c) => c.path === mapPaths.map(IDS.home))).toBe(false);
  });
});
