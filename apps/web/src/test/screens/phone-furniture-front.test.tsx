/**
 * Standing in front of furniture on a phone with the box-first layout: its front between the map
 * and the cards, each compartment where it is, with what it holds, a tap away. The cards under it
 * are what is on the furniture itself, then the list's controls. A room, furniture with nothing
 * inside it, a wide screen and the box-first layout off show none, and their list is as it was.
 */
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { StoredPlace } from '@/api/inventory/mock/db';
import { INV_IDS } from '@/api/inventory/mock/fixtures';
import { inventoryPaths } from '@/api/inventory/paths';
import { inventoryKeys } from '@/api/inventory/queries';
import { mapPaths } from '@/api/map/paths';
import type { LayoutBody } from '@/api/map/types';
import { IDS, type MockState, ownerScenario } from '@/api/mock/fixtures';
import { createMockApi } from '@/api/mock/server';
import { setBoxFirst } from '@/lib/prefs';
import { findHeading, pathOf, renderApp } from '@/test/app';
import { withShelf } from '@/test/cube-shelf';
import { expectLogicalOnly } from '@/test/render';

// Whole-app renders under a parallel run can pass the 5 s default.
vi.setConfig({ testTimeout: 15_000 });

const P = INV_IDS.place;
const T = INV_IDS.thing;
const cube = (n: number) => `01970000-0000-7000-8000-00000000f1${String(n).padStart(2, '0')}`;

const fronts = () => [...document.querySelectorAll<HTMLElement>('[data-furniture-front]')];
const findFront = async () => {
  await waitFor(() => expect(fronts()).toHaveLength(1));
  return fronts()[0] as HTMLElement;
};
const cellsIn = (front: HTMLElement) => [
  ...front.querySelectorAll<HTMLElement>('[data-front-cell]'),
];
/** "Cube 3@2,1": each compartment and its row and column, in the order they are read. */
const positions = (front: HTMLElement) =>
  cellsIn(front).map((c) => `${c.getAttribute('aria-label')}@${c.dataset.frontCell}`);
const columnsOf = (front: HTMLElement) =>
  front.querySelector<HTMLElement>('ol')?.style.gridTemplateColumns;

/** `count` copies of a box in a place, with codes FRNT00, FRNT01… or none. */
function boxesIn(state: MockState, placeId: string, count: number, coded = true) {
  const box = state.inventory.things.find((x) => x.id === T.box3);
  if (!box) throw new Error('the fixtures have a box');
  for (let i = 0; i < count; i++)
    state.inventory.things.push({
      ...box,
      id: onShelf(i),
      name: `Winter ${i}`,
      shortCode: coded ? `FRNT0${i}` : null,
      placeId,
    });
}

/** The Desk drawer as furniture of this kind made by hand, with places of another in it. */
function handMade(kindKey: string, insideKind: string, names: string[]): MockState {
  const state = ownerScenario();
  const { places } = state.inventory;
  const drawer = places.find((p) => p.id === P.deskDrawer) as StoredPlace;
  drawer.kindKey = kindKey;
  places.push(
    ...names.map((name, i) => ({
      ...drawer,
      id: `01926f00-0000-7000-8000-0000000d000${i}`,
      parentId: drawer.id,
      name,
      kindKey: insideKind,
    })),
  );
  return state;
}

const onShelf = (i: number) => `01926f00-0000-7000-8000-0000000c000${i}`;
const phoneOn = (state: MockState, placeId: string) => {
  const phone = state.inventory.things.find((x) => x.id === T.phone);
  if (!phone) throw new Error('the fixtures have a phone');
  phone.placeId = placeId;
};

/** The shelf with a box, a loose phone and a tray that is no compartment of its grid on it. */
function onTheShelf() {
  const { state, id } = withShelf();
  boxesIn(state, id, 1);
  phoneOn(state, id);
  const one = state.inventory.places.find((p) => p.id === cube(1)) as StoredPlace;
  state.inventory.places.push({
    ...one,
    id: '01970000-0000-7000-8000-00000000f202',
    name: 'Top tray',
    kindKey: 'zone',
    cell: undefined,
    ownCodes: [],
  });
  return { state, id };
}

const cards = () =>
  [...document.querySelectorAll('[data-walk-card]')].map(
    (c) => c.querySelector('bdi')?.textContent,
  );
const contents = () => screen.queryByRole('list', { name: 'Contents of Cube shelf 01' });
const searchBox = (name = 'Cube shelf 01') =>
  screen.getByRole('searchbox', { name: `Search ${name}` });
const follows = (a: Element, b: Element) =>
  a.compareDocumentPosition(b) === Node.DOCUMENT_POSITION_FOLLOWING;

describe('the front of furniture on a phone', () => {
  afterEach(() => setBoxFirst(true));

  it('has each compartment where it is, top row first, over the cards', async () => {
    const { state, id } = withShelf();
    boxesIn(state, id, 1);
    await renderApp(`/p/${id}`, { state });
    const front = await findFront();
    expect(front).toHaveAccessibleName('Front');
    expect(positions(front)).toEqual([
      'Cube 1@1,1',
      'Cube 2@1,2',
      'Cube 3@2,1',
      'Cube 4@2,2',
      'Cube 5@3,1',
      'Cube 6@3,2',
      'Cube 7@4,1',
      'Cube 8@4,2',
    ]);
    expect(columnsOf(front)).toBe('repeat(2, minmax(2.75rem, 1fr))');
    const six = within(front).getByRole('link', { name: 'Cube 6' });
    expect(six).toHaveAttribute('href', `/p/${cube(6)}`);
    expect(six).toHaveClass('min-h-11', 'min-w-11');
    expect(six.parentElement?.style.gridRow).toBe('3 / span 1');
    expect(six.parentElement?.style.gridColumn).toBe('2 / span 1');
    for (const c of cellsIn(front)) expect(c.tagName).toBe('A');
    const card = await waitFor(() => {
      const first = document.querySelector('[data-walk-card]');
      if (!first) throw new Error('no card yet');
      return first;
    });
    expect(front.compareDocumentPosition(card)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    expectLogicalOnly();
  });

  it('draws a merged compartment across its cells', async () => {
    const { state, id } = withShelf();
    const { places } = state.inventory;
    const one = places.find((p) => p.id === cube(1)) as StoredPlace;
    one.cell = { row: 1, col: 1, cols: 2, n: 1 };
    state.inventory.places = places.filter((p) => p.id !== cube(2));
    await renderApp(`/p/${id}`, { state });
    const front = await findFront();
    expect(positions(front).slice(0, 2)).toEqual(['Cube 1@1,1', 'Cube 3@2,1']);
    const li = within(front).getByRole('link', { name: 'Cube 1' }).parentElement;
    expect(li?.style.gridColumn).toBe('1 / span 2');
  });

  it('says what each holds, with its boxes’ labels', async () => {
    const { state, id } = withShelf();
    boxesIn(state, cube(1), 4);
    const phone = state.inventory.things.find((x) => x.id === T.phone);
    if (!phone) throw new Error('the fixtures have a phone');
    phone.placeId = cube(2);
    await renderApp(`/p/${id}`, { state, digits: 'western' });
    const front = await findFront();
    const cell = (name: string) => within(front).getByRole('link', { name });
    await waitFor(() => expect(cell('Cube 1')).toHaveAccessibleDescription('4 boxes'));
    expect(cell('Cube 2')).toHaveAccessibleDescription('1 thing');
    expect(cell('Cube 3')).toHaveAccessibleDescription('Empty');
    // Two fit in half the width; the rest are counted.
    const labels = [...cell('Cube 1').querySelectorAll('[data-variant="tape"]')];
    expect(labels.map((x) => x.getAttribute('aria-label'))).toEqual(['FRNT00', 'FRNT01']);
    expect(cell('Cube 1')).toHaveTextContent(/\+2$/);
    expect(cell('Cube 2').querySelector('[data-variant="tape"]')).toBeNull();
  });

  it('a box with no code has its name on the label', async () => {
    const { state, id } = withShelf();
    boxesIn(state, cube(1), 1, false);
    await renderApp(`/p/${id}`, { state });
    const front = await findFront();
    expect(await within(front).findByText('Winter 0')).toBeInTheDocument();
  });

  it('counts in German', async () => {
    const { state, id } = withShelf();
    boxesIn(state, cube(1), 2);
    await renderApp(`/p/${id}`, { state, locale: 'de' });
    const front = await findFront();
    const one = within(front).getByRole('link', { name: 'Cube 1' });
    await waitFor(() => expect(one).toHaveAccessibleDescription('2 Kisten'));
    expect(within(front).getByRole('link', { name: 'Cube 2' })).toHaveAccessibleDescription('Leer');
  });

  it('a tap opens the compartment, which has no front of its own', async () => {
    const { state, id } = withShelf();
    const { user, router } = await renderApp(`/p/${id}`, { state });
    await user.click(within(await findFront()).getByRole('link', { name: 'Cube 3' }));
    await findHeading('Cube 3');
    expect(pathOf(router)).toBe(`/p/${cube(3)}`);
    expect(fronts()).toHaveLength(0);
  });

  it('many columns keep a thumb’s width each and scroll', async () => {
    const { state, id } = withShelf();
    const shelf = state.inventory.places.find((p) => p.id === id);
    if (shelf?.layout?.kind !== 'grid') throw new Error('the shelf is a grid');
    shelf.layout.across = 12;
    await renderApp(`/p/${id}`, { state });
    const front = await findFront();
    expect(front).toHaveClass('overflow-x-auto', 'min-w-0');
    expect(columnsOf(front)).toBe('repeat(12, minmax(2.75rem, 1fr))');
    expect(front.querySelector<HTMLElement>('ol')?.style.minWidth).toBe('36.25rem');
  });

  it('comes under the map when the room is arranged', async () => {
    const { state, id } = withShelf();
    const body: LayoutBody = {
      version: null,
      rooms: [{ id: P.office, x: 0, z: 0, w: 400, d: 400, kind: 'room', surface: 'wood' }],
      nodes: [{ id, x: 50, z: 50, rot: 0, model: 'box', hostId: null, height: null }],
    };
    const office = state.inventory.places.find((p) => p.id === P.office) as StoredPlace;
    const res = await createMockApi(state).fetch(mapPaths.layout(office.locationId), {
      method: 'PUT',
      body: JSON.stringify(body),
    });
    expect(res.status).toBe(200);
    await renderApp(`/p/${id}`, { state });
    const front = await findFront();
    const excerpt = await waitFor(() => {
      const el = document.querySelector('[data-map-excerpt]');
      if (!el) throw new Error('no map yet');
      return el;
    });
    expect(excerpt.compareDocumentPosition(front)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
  });
});

describe('the front of furniture made by hand', () => {
  it.each([
    [
      'a few places one above the other',
      handMade('closet', 'zone', ['Bottom', 'Middle', 'Top']),
      1,
      ['Bottom@1,1', 'Middle@2,1', 'Top@3,1'],
    ],
    [
      'shelves one above the other, however many',
      handMade('furniture', 'shelf', ['A', 'B', 'C', 'D', 'E']),
      1,
      ['A@1,1', 'B@2,1', 'C@3,1', 'D@4,1', 'E@5,1'],
    ],
    [
      'more places in a grid',
      handMade('furniture', 'zone', ['A', 'B', 'C', 'D', 'E']),
      3,
      ['A@1,1', 'B@1,2', 'C@1,3', 'D@2,1', 'E@2,2'],
    ],
  ])('has %s', async (_, state, columns, at) => {
    await renderApp(`/p/${P.deskDrawer}`, { state });
    const front = await findFront();
    expect(positions(front)).toEqual(at);
    expect(columnsOf(front)).toBe(`repeat(${columns}, minmax(2.75rem, 1fr))`);
  });
});

describe('what is under the front', () => {
  it('has the boxes, things and other places on the furniture, not its compartments', async () => {
    const { state, id } = onTheShelf();
    await renderApp(`/p/${id}`, { state, digits: 'western' });
    const front = await findFront();
    await waitFor(() => expect(cards()).toEqual(['Top tray', 'Winter 0']));
    expect(cellsIn(front)).toHaveLength(8);
    const list = contents() as HTMLElement;
    expect(within(list).queryByRole('link', { name: /^Cube/ })).toBeNull();
    const heading = within(list).getByRole('button', { name: 'Things here, 1' });
    const phone = within(list).getByRole('link', { name: /Galaxy S23/ });
    expect(follows(heading, phone)).toBe(true);
    // The front, what is on the furniture, then the controls.
    expect(follows(front, list)).toBe(true);
    expect(follows(list, searchBox())).toBe(true);
    expect(follows(list, screen.getByRole('button', { name: 'Filters' }))).toBe(true);
    expectLogicalOnly();
  });

  it('heads the things with no box among them', async () => {
    const { state, id } = withShelf();
    phoneOn(state, id);
    await renderApp(`/p/${id}`, { state, digits: 'western' });
    await findFront();
    expect(await screen.findByRole('button', { name: 'Things here, 1' })).toBeInTheDocument();
    expect(cards()).toEqual([]);
  });

  it('says nothing is missing when all there is are its compartments', async () => {
    const { state, id } = withShelf();
    const { queryClient } = await renderApp(`/p/${id}`, { state });
    const front = await findFront();
    await waitFor(() =>
      expect(queryClient.isFetching({ queryKey: inventoryKeys.places.all })).toBe(0),
    );
    expect(contents()).toBeNull();
    expect(screen.queryByText('Nothing here yet')).toBeNull();
    expect(screen.queryByText(/^Nothing matches/)).toBeNull();
    expect(follows(front, searchBox())).toBe(true);
  });

  it('leaves out the places of furniture made by hand too', async () => {
    const state = handMade('closet', 'zone', ['Bottom', 'Top']);
    await renderApp(`/p/${P.deskDrawer}`, { state });
    await findFront();
    // The fixtures have a box in it.
    await waitFor(() => expect(cards()).toEqual(['Cable box']));
  });

  it('a search has its results under it, the compartments too, and keeps the keyboard', async () => {
    const { state, id } = onTheShelf();
    const { user, router } = await renderApp(`/p/${id}`, { state });
    await findFront();
    await waitFor(() => expect(cards()).toHaveLength(2));
    const box = searchBox();
    await user.type(box, 'Cube 3');
    await waitFor(() => expect(router.state.location.search).toMatchObject({ q: 'Cube 3' }));
    const found = await waitFor(() =>
      within(contents() as HTMLElement).getByRole('link', { name: /Cube 3/ }),
    );
    expect(within(contents() as HTMLElement).getAllByRole('link')).toEqual([found]);
    expect(searchBox()).toBe(box);
    expect(box).toHaveFocus();
    expect(follows(box, found)).toBe(true);

    await user.clear(box);
    await waitFor(() => expect(cards()).toEqual(['Top tray', 'Winter 0']));
    expect(searchBox()).toBe(box);
    expect(box).toHaveFocus();
    expect(follows(contents() as HTMLElement, box)).toBe(true);

    await user.type(box, 'zzz');
    expect(follows(box, await screen.findByText(/^Nothing matches/))).toBe(true);
  });

  it('a filter has its results under it, its sheet still open', async () => {
    const { state, id } = onTheShelf();
    const { user, router } = await renderApp(`/p/${id}`, { state });
    await findFront();
    await waitFor(() => expect(cards()).toHaveLength(2));
    await user.click(screen.getByRole('button', { name: 'Filters' }));
    const sheet = await screen.findByRole('dialog', { name: 'Filters' });
    await user.click(within(sheet).getByRole('option', { name: 'Type' }));
    await user.click(await within(sheet).findByRole('row', { name: /^Phone/ }));
    // The list changed sides behind the sheet, which is the same one.
    await waitFor(() => expect(router.state.location.search).toHaveProperty(['f.type']));
    expect(sheet).toBeInTheDocument();
    await user.click(within(sheet).getByRole('button', { name: 'Done' }));
    const chips = await screen.findByRole('toolbar', { name: 'Filters in use' });
    const phone = await within(contents() as HTMLElement).findByRole('link', {
      name: /Galaxy S23/,
    });
    await waitFor(() =>
      expect(within(contents() as HTMLElement).getAllByRole('link')).toEqual([phone]),
    );
    expect(follows(chips, phone)).toBe(true);
  });

  it.each(['sort=updated', 'group=type', 'view=grid'])(
    'with %s in the address, still without the compartments, the controls last',
    async (search) => {
      const { state, id } = onTheShelf();
      await renderApp(`/p/${id}?${search}`, { state });
      await findFront();
      const list = await screen.findByRole('list', { name: 'Contents of Cube shelf 01' });
      expect(within(list).getByRole('link', { name: /Winter 0/ })).toBeInTheDocument();
      expect(within(list).getByRole('link', { name: /Top tray/ })).toBeInTheDocument();
      expect(within(list).queryByRole('link', { name: /^Cube/ })).toBeNull();
      expect(follows(list, searchBox())).toBe(true);
    },
  );

  it('Select ticks what is on the furniture, and Done brings the cards back', async () => {
    const { state, id } = onTheShelf();
    const { user } = await renderApp(`/p/${id}`, { state });
    await findFront();
    await user.click(await screen.findByRole('button', { name: 'Select' }));
    await user.click(screen.getByRole('checkbox', { name: 'Select Winter 0' }));
    expect(screen.getByRole('toolbar', { name: 'Selection' })).toHaveTextContent('1 selected');
    expect(screen.getAllByRole('checkbox', { name: /^Select / })).toHaveLength(2);
    expect(within(contents() as HTMLElement).queryByRole('link', { name: /^Cube/ })).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Done' }));
    await waitFor(() => expect(cards()).toEqual(['Top tray', 'Winter 0']));
  });

  it('marks the box a search led to', async () => {
    const { state, id } = onTheShelf();
    await renderApp(`/p/${id}?locate=${onShelf(0)}`, { state });
    await findFront();
    const card = await waitFor(() => {
      const el = document.querySelector('[data-located="true"]');
      if (!el) throw new Error('nothing marked yet');
      return el;
    });
    expect(card).toHaveAttribute('data-walk-card');
    expect(card).toHaveTextContent('Winter 0');
  });

  it('a thing dragged onto a compartment goes in, as onto its card', async () => {
    const { state, id } = onTheShelf();
    const { mock } = await renderApp(`/p/${id}`, { state });
    const front = await findFront();
    const phone = await screen.findByRole('link', { name: /Galaxy S23/ });
    const cell = within(front).getByRole('link', { name: 'Cube 3' });
    const dataTransfer = {
      types: [] as string[],
      setData: (type: string) => dataTransfer.types.push(type),
      effectAllowed: 'none',
      dropEffect: 'none',
    };
    fireEvent.dragStart(phone, { dataTransfer });
    // Taken: a target that cancels dragover accepts the drop.
    await waitFor(() => expect(fireEvent.dragOver(cell, { dataTransfer })).toBe(false));
    expect(cell.parentElement).toHaveAttribute('data-drop-target');
    fireEvent.drop(cell, { dataTransfer });
    await waitFor(() =>
      expect(mock.lastCall('POST', inventoryPaths.move)?.body).toEqual({
        thingIds: [T.phone],
        to: { placeId: cube(3) },
      }),
    );
  });
});

describe('where there is no front', () => {
  afterEach(() => setBoxFirst(true));

  /** A rack is of the furniture kind too; its elevation is its front. */
  const rack = () => {
    const state = handMade('furniture', 'zone', ['Top', 'Bottom']);
    const place = state.inventory.places.find((p) => p.id === P.deskDrawer) as StoredPlace;
    place.rackLayout = { kind: 'rack', units: 6, width: 19, numbering: 'bottom', mount: 'floor' };
    return state;
  };

  it.each([
    ['furniture with nothing inside', P.deskDrawer, 'Desk drawer', handMade('furniture', '', [])],
    ['a room', P.office, 'Office', withShelf().state],
    ['a rack', P.deskDrawer, 'Desk drawer', rack()],
  ])('%s', async (_, id, heading, state) => {
    const { queryClient } = await renderApp(`/p/${id}`, { state });
    await findHeading(heading);
    // What is inside comes with the place tree.
    await waitFor(() =>
      expect(queryClient.getQueryData(inventoryKeys.places.tree(IDS.home))).toBeDefined(),
    );
    const list = await screen.findByRole('list', { name: `Contents of ${heading}` });
    expect(fronts()).toHaveLength(0);
    expect(follows(searchBox(heading), list)).toBe(true);
  });

  it('nor anything inside, it says so under the controls', async () => {
    const state = handMade('furniture', '', []);
    for (const x of state.inventory.things) if (x.placeId === P.deskDrawer) x.placeId = P.kitchen;
    await renderApp(`/p/${P.deskDrawer}`, { state });
    const empty = await screen.findByText('Nothing here yet');
    expect(follows(searchBox('Desk drawer'), empty)).toBe(true);
  });

  it('empty furniture offers an editor an Add a thing button that opens the create sheet here', async () => {
    const state = handMade('furniture', '', []);
    for (const x of state.inventory.things) if (x.placeId === P.deskDrawer) x.placeId = P.kitchen;
    const { user, mock } = await renderApp(`/p/${P.deskDrawer}`, { state });
    await screen.findByText('Nothing here yet');
    expect(screen.queryByText(/Use Add here/)).toBeNull();
    await user.click(await screen.findByRole('button', { name: 'Add a thing' }));
    const dialog = await screen.findByRole('dialog', { name: 'Add a thing to Desk drawer' });
    await user.type(within(dialog).getByLabelText('Name'), 'Stapler{Enter}');
    await waitFor(() =>
      expect(mock.lastCall('POST', inventoryPaths.things)?.body).toMatchObject({
        placeId: P.deskDrawer,
        name: 'Stapler',
      }),
    );
  });

  it('empty furniture offers a viewer no add action', async () => {
    const state = handMade('furniture', '', []);
    for (const x of state.inventory.things) if (x.placeId === P.deskDrawer) x.placeId = P.kitchen;
    const home = state.locations.find((l) => l.id === IDS.home);
    if (home) home.role = 'viewer';
    await renderApp(`/p/${P.deskDrawer}`, { state });
    await screen.findByText('Nothing here yet');
    expect(screen.queryByRole('button', { name: 'Add a thing' })).toBeNull();
  });

  it.each(['a wide screen', 'the box-first layout off', 'the map asked for'])(
    'furniture with %s',
    async (how) => {
      if (how === 'a wide screen')
        vi.stubGlobal('matchMedia', (q: string) => ({
          matches: q === '(min-width: 768px)',
          media: q,
          addEventListener() {},
          removeEventListener() {},
        }));
      if (how === 'the box-first layout off') setBoxFirst(false);
      const { state, id } = withShelf();
      await renderApp(`/p/${id}${how === 'the map asked for' ? '?view=map' : ''}`, { state });
      await findHeading('Cube shelf 01');
      if (how !== 'the map asked for') {
        expect(await screen.findByRole('list', { name: 'Compartments' })).toBeInTheDocument();
        // The list has the compartments, under its controls.
        const list = await screen.findByRole('list', { name: 'Contents of Cube shelf 01' });
        expect(within(list).getAllByRole('link', { name: /^Cube \d/ })).toHaveLength(8);
        expect(follows(searchBox(), list)).toBe(true);
      }
      expect(fronts()).toHaveLength(0);
    },
  );
});
