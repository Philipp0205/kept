/**
 * Home's floor plan: on a phone with the box-first layout, a location whose map has arranged rooms
 * shows them from above, each a link to its place; every other location, a wide Home and the
 * box-first layout off keep the cards.
 */
import { waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { INV_IDS } from '@/api/inventory/mock/fixtures';
import { mapPaths } from '@/api/map/paths';
import { mapKeys } from '@/api/map/queries';
import type { LayoutBody } from '@/api/map/types';
import { IDS, type MockState, ownerScenario } from '@/api/mock/fixtures';
import { createMockApi, MockReply } from '@/api/mock/server';
import { setBoxFirst } from '@/lib/prefs';
import { findHeading, renderApp } from '@/test/app';
import { expectLogicalOnly } from '@/test/render';

// Whole-app renders under a parallel run can pass the 5 s default.
vi.setConfig({ testTimeout: 15_000 });

const P = INV_IDS.place;
const UPSTAIRS = '01926f00-0000-7000-8000-000000000901';
const SHELF = '01926f00-0000-7000-8000-000000000902';
const BIN = '01926f00-0000-7000-8000-000000000903';

const at = (
  id: string,
  x: number,
  z: number,
  w: number,
  d: number,
  kind: LayoutBody['rooms'][number]['kind'] = 'room',
): LayoutBody['rooms'][number] => ({ id, x, z, w, d, kind, surface: 'wood' });

/** Home with these rooms arranged, saved as an arrange session saves them. */
async function arranged(rooms: LayoutBody['rooms'], state = ownerScenario()): Promise<MockState> {
  const body: LayoutBody = { version: null, rooms, nodes: [] };
  const res = await createMockApi(state).fetch(mapPaths.layout(IDS.home), {
    method: 'PUT',
    body: JSON.stringify(body),
  });
  expect(res.status).toBe(200);
  return state;
}
const ROOMS = [at(P.kitchen, 0, 0, 300, 400), at(P.office, 300, 0, 500, 400, 'balcony')];

/** Home with a floor, Upstairs, holding the Office; the other rooms stay on no floor. */
function withFloor(): MockState {
  const state = ownerScenario();
  const office = state.inventory.places.find((p) => p.id === P.office);
  if (!office) throw new Error('the fixtures have an Office');
  state.inventory.places.push({
    ...office,
    id: UPSTAIRS,
    name: 'Upstairs',
    kindKey: 'floor',
    shortCode: null,
    sort: 0,
  });
  office.parentId = UPSTAIRS;
  return state;
}

/** The Garage as the only location besides Personal, so a link to a map is its own. */
function garageAlone(role: 'owner' | 'viewer'): MockState {
  const state = ownerScenario();
  state.locations = state.locations.filter((l) => l.id === IDS.garage || l.kind === 'personal');
  const garage = state.locations.find((l) => l.id === IDS.garage);
  if (!garage) throw new Error('the fixtures have a Garage');
  garage.role = role;
  return state;
}

const locations = async () => (await findHeading('Locations')).closest('section') as HTMLElement;
const plans = () => [...document.querySelectorAll<HTMLElement>('[data-floor-plan]')];
const findPlan = async () => {
  await waitFor(() => expect(plans()).toHaveLength(1));
  return plans()[0] as HTMLElement;
};
const wide = () =>
  vi.stubGlobal('matchMedia', (q: string) => ({
    matches: q === '(min-width: 768px)',
    media: q,
    addEventListener() {},
    removeEventListener() {},
  }));

describe('Home: the floor plan', () => {
  afterEach(() => setBoxFirst(true));

  it('draws the arranged rooms, each a link to its place with its count', async () => {
    await renderApp('/', { state: await arranged(ROOMS) });
    const plan = await findPlan();
    const kitchen = await within(plan).findByRole('link', { name: /^Kitchen, \d+ (thing|box)/ });
    expect(kitchen).toHaveAttribute('href', `/p/${P.kitchen}`);
    // The short code where there is one, as every place link.
    const office = within(plan).getByRole('link', { name: /^Office, \d+ (thing|box)/ });
    expect(office).toHaveAttribute('href', '/p/R00M4K');
    // Side by side as arranged: 300 and 500 of the 800 cm, the walls' padding around them.
    const width = (el: HTMLElement) => Number.parseFloat(el.style.width);
    expect(width(office) / width(kitchen)).toBeCloseTo(5 / 3);
    expect(office.style.top).toBe(kitchen.style.top);
    expect([...plan.querySelectorAll('rect')].map((r) => r.getAttribute('data-kind'))).toEqual([
      'balcony',
      'room',
    ]);
    expectLogicalOnly();
  });

  it('counts the boxes of a room that has some, else its things', async () => {
    const state = await arranged(ROOMS);
    for (const x of state.inventory.things)
      if (x.placeId === P.kitchen || x.placeId === P.office) x.deletedAt = '2026-10-01T00:00:00Z';
    const [a, b, c] = state.inventory.things.filter((x) => x.locationId === IDS.home);
    if (!a || !b || !c) throw new Error('the fixtures have three things in Home');
    const live = { deletedAt: null, containerId: null };
    Object.assign(a, live, { placeId: P.kitchen, isContainer: true });
    Object.assign(b, live, { placeId: P.kitchen, isContainer: true });
    Object.assign(c, live, { placeId: P.office, isContainer: false });
    for (const x of state.inventory.things) if (x.containerId === c.id) x.containerId = a.id;
    await renderApp('/', { state });
    const plan = await findPlan();
    expect(await within(plan).findByRole('link', { name: 'Kitchen, 2 boxes' })).toBeInTheDocument();
    expect(within(plan).getByRole('link', { name: 'Office, 1 thing' })).toBeInTheDocument();
  });

  it('counts boxes as Kisten in German', async () => {
    const state = await arranged(ROOMS);
    const boxes = state.inventory.things.filter((x) => x.locationId === IDS.home).slice(0, 4);
    expect(boxes).toHaveLength(4);
    for (const [i, x] of boxes.entries())
      Object.assign(x, {
        deletedAt: null,
        containerId: null,
        isContainer: true,
        placeId: i === 0 ? P.office : P.kitchen,
      });
    state.inventory.things = boxes;
    await renderApp('/', { state, locale: 'de' });
    const plan = await findPlan();
    const kitchen = await within(plan).findByRole('link', { name: 'Kitchen, 3 Kisten' });
    expect(kitchen).toHaveTextContent(/3 Kisten$/);
    const office = within(plan).getByRole('link', { name: 'Office, 1 Kiste' });
    expect(office).toHaveTextContent(/1 Kiste$/);
  });

  it('counts what is in the places inside a room too', async () => {
    // The Office's own things are none: its Cable box is in the Desk drawer.
    const state = await arranged(ROOMS);
    const office = state.inventory.places.find((p) => p.id === P.office);
    if (!office) throw new Error('the fixtures have an Office');
    const shelf = { ...office, id: SHELF, name: 'Shelf', shortCode: null, parentId: P.kitchen };
    state.inventory.places.push(shelf, { ...shelf, id: BIN, name: 'Bin', parentId: SHELF });
    const inKitchen = state.inventory.things.filter((x) => x.placeId === P.kitchen);
    expect(inKitchen.map((x) => [x.isContainer, x.deletedAt])).toEqual([
      [false, null],
      [false, null],
      [false, null],
    ]);
    for (const [i, x] of inKitchen.entries()) x.placeId = i === 0 ? SHELF : BIN;
    await renderApp('/', { state });
    const plan = await findPlan();
    expect(await within(plan).findByRole('link', { name: 'Office, 1 box' })).toBeInTheDocument();
    expect(within(plan).getByRole('link', { name: 'Kitchen, 3 things' })).toBeInTheDocument();
  });

  it('keeps the location, its map, what waits there and the other rooms in reach', async () => {
    await renderApp('/', { state: await arranged(ROOMS) });
    const plan = await findPlan();
    const home = within(plan).getByRole('link', { name: 'Home' }).getAttribute('href');
    expect(home).toMatch(/^\/loc\/home-/);
    expect(within(plan).getByRole('link', { name: 'Arrange the map' })).toHaveAttribute(
      'href',
      `${home}?view=map`,
    );
    expect(
      await within(plan).findByRole('link', { name: /things? needs? a place$/ }),
    ).toHaveAttribute('href', home);
    expect(within(plan).getByText('Not on the plan yet:')).toBeInTheDocument();
    expect(within(plan).getByRole('link', { name: 'Bedroom' })).toHaveAttribute(
      'href',
      `/p/${P.bedroom}`,
    );
    // Not drawn: only the two arranged rooms are.
    expect(plan.querySelectorAll('rect')).toHaveLength(2);
    // One floor: nothing to switch.
    expect(within(plan).queryByRole('radiogroup')).not.toBeInTheDocument();
  });

  it('a viewer opens the map, and isn’t asked to arrange it', async () => {
    const state = await arranged(ROOMS);
    const home = state.locations.find((l) => l.id === IDS.home);
    if (home) home.role = 'viewer';
    await renderApp('/', { state });
    const plan = await findPlan();
    expect(within(plan).getByRole('link', { name: 'Open the map' })).toBeInTheDocument();
    expect(within(plan).queryByText('Arrange the map')).not.toBeInTheDocument();
  });

  it('shows one floor at a time, first the first with an arranged room', async () => {
    const { user } = await renderApp('/', {
      state: await arranged([at(P.office, 0, 0, 400, 300)], withFloor()),
    });
    const plan = await findPlan();
    const floors = within(plan).getByRole('radiogroup', { name: 'Floor' });
    expect(within(floors).getByRole('radio', { name: 'Upstairs' })).toBeChecked();
    expect(within(plan).getByRole('link', { name: /^Office/ })).toBeInTheDocument();
    expect(within(plan).queryByRole('link', { name: /^Kitchen/ })).not.toBeInTheDocument();
    await user.click(within(floors).getByRole('radio', { name: 'Not on a floor' }));
    expect(within(plan).getByRole('link', { name: /^Kitchen/ })).toBeInTheDocument();
    expect(within(plan).queryByRole('link', { name: /^Office/ })).not.toBeInTheDocument();
    expect(plan.querySelectorAll('rect')).toHaveLength(0);
  });

  it('a location with no arranged room keeps its card', async () => {
    const { mock } = await renderApp('/', { state: await arranged(ROOMS) });
    await findPlan();
    const section = await locations();
    expect(within(section).getByRole('link', { name: /Garage.*things?/ })).toBeInTheDocument();
    expect(within(section).getByRole('link', { name: /Personal/ })).toBeInTheDocument();
    // Personal stays a card, so its map isn't read.
    const asked = mock.calls.map((c) => c.path);
    expect(asked).toContain(mapPaths.map(IDS.garage));
    expect(asked).not.toContain(mapPaths.map(IDS.personal));
  });

  it.each([
    ['owner', 'Arrange the map'],
    ['viewer', 'Open the map'],
  ] as const)('links to the map under the card of a location with none: %s', async (role, name) => {
    await renderApp('/', { state: garageAlone(role) });
    const section = await locations();
    const link = await within(section).findByRole('link', { name });
    const card = within(section).getByRole('link', { name: /Garage.*things?/ });
    expect(link).toHaveAttribute('href', `${card.getAttribute('href')}?view=map`);
    expect(card).not.toContainElement(link);
    expect(within(section).getAllByRole('link', { name: /the map$/ })).toEqual([link]);
    expect(plans()).toHaveLength(0);
  });

  it.each([
    ['owner', 1],
    ['viewer', 0],
  ] as const)('with no rooms at all, only who can arrange gets the link: %s', async (role, n) => {
    const state = garageAlone(role);
    state.inventory.places = state.inventory.places.filter(
      (p) => p.locationId !== IDS.garage || p.isUnplaced,
    );
    const { queryClient } = await renderApp('/', { state });
    const section = await locations();
    await waitFor(() => expect(queryClient.getQueryData(mapKeys.map(IDS.garage))).toBeDefined());
    await waitFor(() =>
      expect(within(section).queryAllByRole('link', { name: /the map$/ })).toHaveLength(n),
    );
    expect(within(section).getByRole('link', { name: /Garage.*things?/ })).toBeInTheDocument();
  });

  it.each(['loading', 'failed'])('keeps the card while the map is %s', async (how) => {
    const { mock } = await renderApp('/', {
      state: await arranged(ROOMS),
      setup: (m) =>
        how === 'loading'
          ? m.hang('GET', mapPaths.map(':id'))
          : m.on(
              'GET',
              mapPaths.map(':id'),
              () => new MockReply(503, { error: 'x', code: 'internal' }),
            ),
    });
    const section = await locations();
    await waitFor(() =>
      expect(mock.calls.some((c) => c.path === mapPaths.map(IDS.home))).toBe(true),
    );
    expect(within(section).getByRole('link', { name: /Home.*Apartment/ })).toBeInTheDocument();
    expect(within(section).queryByRole('link', { name: /the map$/ })).not.toBeInTheDocument();
    expect(plans()).toHaveLength(0);
  });

  it.each(['the box-first layout off', 'a wide screen'])('no plan with %s', async (how) => {
    if (how === 'a wide screen') wide();
    else setBoxFirst(false);
    const { mock } = await renderApp('/', { state: await arranged(ROOMS) });
    await findHeading('Insights');
    expect(
      within(await locations()).getByRole('link', { name: /Home.*Apartment/ }),
    ).toBeInTheDocument();
    expect(
      within(await locations()).queryByRole('link', { name: /the map$/ }),
    ).not.toBeInTheDocument();
    expect(plans()).toHaveLength(0);
    expect(mock.calls.some((c) => c.path === mapPaths.map(IDS.home))).toBe(false);
  });
});
