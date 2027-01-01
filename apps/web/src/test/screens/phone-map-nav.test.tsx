/**
 * Finding the way on a phone with the box-first layout: the location map, small, on top of a
 * location's and a place's page, saying where you are, each room and piece of furniture a tap
 * away, and the cards of what is there under it, in place of the layout switch. A wide screen and
 * the box-first layout off keep the switch, and draw no map. The map stays in view while the cards
 * scroll, smaller, and zooms to the room you are in.
 */
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { INV_IDS } from '@/api/inventory/mock/fixtures';
import { mapPaths } from '@/api/map/paths';
import { mapKeys } from '@/api/map/queries';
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
const UPSTAIRS = '01926f00-0000-7000-8000-000000000901';
const SHELF = '01926f00-0000-7000-8000-000000000902';
const TRAY = '01926f00-0000-7000-8000-000000000903';
const WORKSHOP = '01926f00-0000-7000-8000-000000000904';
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
  locationId: string = IDS.home,
): Promise<MockState> {
  const body: LayoutBody = { version: null, rooms, nodes };
  const res = await createMockApi(state).fetch(mapPaths.layout(locationId), {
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
const MAP_3D = { name: '3D map' };

const wide = () => media('(min-width: 768px)');
const media = (on: string) =>
  vi.stubGlobal('matchMedia', (q: string) => ({
    matches: q === on,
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

describe('the map while the page scrolls', () => {
  const scrollTo = (y: number) => {
    vi.stubGlobal('scrollY', y);
    fireEvent.scroll(window);
  };

  it('stays under the top bar, in the page’s own column', async () => {
    await renderApp(`/p/${P.office}`, { state: await mapped() });
    const excerpt = await findExcerpt();
    expect(excerpt).toHaveClass('sticky', 'top-14', 'top-bar-tabs', 'z-10');
    // Sticky ends with its parent: only boxless wrappers between it and the page's body.
    let parent = excerpt.parentElement;
    while (parent?.classList.contains('contents')) parent = parent.parentElement;
    expect(parent).toHaveAttribute('data-slot', 'page-body');
  });

  it('shrinks once scrolled, holds in between, and grows back at the top', async () => {
    await renderApp(`/p/${P.office}`, { state: await mapped() });
    const excerpt = await findExcerpt();
    expect(excerpt).not.toHaveAttribute('data-compact');
    scrollTo(40);
    expect(excerpt).not.toHaveAttribute('data-compact');
    scrollTo(300);
    expect(excerpt).toHaveAttribute('data-compact', 'true');
    scrollTo(40);
    expect(excerpt).toHaveAttribute('data-compact', 'true');
    scrollTo(0);
    expect(excerpt).not.toHaveAttribute('data-compact');
  });
});

describe('the map close up', () => {
  /** The Office with the Bedroom beside it, both Upstairs. */
  const upstairs = () => {
    const state = house();
    const bedroom = state.inventory.places.find((p) => p.id === P.bedroom);
    if (!bedroom) throw new Error('the fixtures have a Bedroom');
    bedroom.parentId = UPSTAIRS;
    return arranged(
      state,
      [room(P.office, 0, 400), room(P.bedroom, 400, 500)],
      [node(P.deskDrawer, 50, 50), node(SHELF, 250, 200)],
    );
  };
  const FLOOR = '-18 -18 936 436';
  /** 80 cm of the Bedroom beside it; the floor's own edge on the other sides. */
  const OFFICE = '-18 -18 498 436';
  const viewBox = (el: HTMLElement) => el.querySelector('svg[viewBox]')?.getAttribute('viewBox');
  const REDUCED = '(prefers-reduced-motion: reduce)';

  /** Animation frames that come only when asked for. */
  const heldFrames = () => {
    let waiting = new Map<number, FrameRequestCallback>();
    let id = 0;
    vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
      waiting.set(++id, cb);
      return id;
    });
    vi.stubGlobal('cancelAnimationFrame', (n: number) => waiting.delete(n));
    return (now: number) =>
      act(() => {
        const due = waiting;
        waiting = new Map();
        for (const cb of due.values()) cb(now);
      });
  };

  it.each([
    ['the location', HOME, FLOOR],
    ['a floor', `/p/${UPSTAIRS}`, FLOOR],
    ['a room', `/p/${P.office}`, OFFICE],
    ['furniture', `/p/${P.deskDrawer}`, OFFICE],
    ['a place inside furniture', `/p/${TRAY}`, OFFICE],
  ])('%s shows its part of the floor', async (_, path, box) => {
    await renderApp(path, { state: await upstairs() });
    const excerpt = await findExcerpt();
    await waitFor(() => expect(viewBox(excerpt)).toBe(box));
  });

  it('keeps the furniture and the room beside it a tap away', async () => {
    media(REDUCED);
    const { user, router } = await renderApp(`/p/${P.office}`, { state: await upstairs() });
    const excerpt = await findExcerpt();
    expect(excerpt.querySelectorAll('rect[data-kind="furniture"]')).toHaveLength(2);
    // Placed by the close-up's frame, not the floor's: (400 + 18) / 498.
    const bedroom = within(excerpt).getByRole('link', { name: /^Bedroom/ });
    expect(Number.parseFloat(bedroom.style.insetInlineStart)).toBeCloseTo(83.94, 1);
    await user.click(within(excerpt).getByRole('link', { name: 'Shelf' }));
    await findHeading('Shelf');
    expect(pathOf(router)).toBe(`/p/${SHELF}`);
    await user.click(within(await findExcerpt()).getByRole('link', { name: /^Bedroom/ }));
    await findHeading('Bedroom');
  });

  it.each([
    ['a room', `/p/${P.office}`],
    ['furniture', `/p/${P.deskDrawer}`],
  ])('%s: the plan’s own box clips the drawing and the links, compact too', async (_, path) => {
    media(REDUCED);
    await renderApp(path, { state: await upstairs() });
    const excerpt = await findExcerpt();
    const clips = () => {
      const plan = excerpt.querySelector<HTMLElement>('[data-plan]');
      expect(plan).toHaveClass('overflow-clip');
      const svg = plan?.querySelector('svg[viewBox]');
      expect(svg).toBeInTheDocument();
      expect(svg).not.toHaveClass('overflow-visible');
      // Every link on the plan is placed against that box, so none can be tapped beside it. The
      // one to the 3D map is beside the plan.
      const links = within(excerpt)
        .getAllByRole('link')
        .filter((link) => link !== within(excerpt).getByRole('link', MAP_3D));
      expect(links).toHaveLength(4);
      for (const link of links) expect(link.parentElement).toBe(plan);
    };
    clips();
    vi.stubGlobal('scrollY', 300);
    fireEvent.scroll(window);
    expect(excerpt).toHaveAttribute('data-compact', 'true');
    clips();
  });

  it.each([
    ['a room', `/p/${P.office}`],
    ['furniture', `/p/${P.deskDrawer}`],
  ])('%s: a room cut by the frame has no text, only its link’s name', async (_, path) => {
    media(REDUCED);
    await renderApp(path, { state: await upstairs() });
    const excerpt = await findExcerpt();
    // The count is in the link's name once the place tree is in.
    const bedroom = await within(excerpt).findByRole('link', { name: /^Bedroom.*\d/ });
    expect(bedroom).toHaveTextContent(/^$/);
    expect(bedroom).toHaveAttribute('href', `/p/${P.bedroom}`);
    expect(excerpt.querySelectorAll('rect[data-kind="room"]')).toHaveLength(2);
    expect(within(excerpt).getByRole('link', { name: /^Office/ })).toHaveTextContent(/^Office.*\d/);
  });

  it('the whole floor has every room’s name on it', async () => {
    media(REDUCED);
    await renderApp(`/p/${UPSTAIRS}`, { state: await upstairs() });
    const excerpt = await findExcerpt();
    expect(within(excerpt).getByRole('link', { name: /^Office/ })).toHaveTextContent(/^Office/);
    expect(within(excerpt).getByRole('link', { name: /^Bedroom/ })).toHaveTextContent(/^Bedroom/);
  });

  it('zooms from the floor to the room, the links with the drawing', async () => {
    const frame = heldFrames();
    const { user } = await renderApp(`/p/${UPSTAIRS}`, { state: await upstairs() });
    const before = await findExcerpt();
    frame(0);
    frame(1000);
    expect(viewBox(before)).toBe(FLOOR);
    await user.click(within(before).getByRole('link', { name: /^Office/ }));
    await findHeading('Office');
    const excerpt = await findExcerpt();
    const office = within(excerpt).getByRole('link', { name: /^Office/ });
    const width = () => Number.parseFloat(office.style.width);
    expect(viewBox(excerpt)).toBe(FLOOR);
    expect(excerpt).toHaveAttribute('data-zooming', 'true');
    expect(width()).toBeCloseTo((400 / 936) * 100, 1);
    frame(2000);
    frame(2100);
    const between = Number(viewBox(excerpt)?.split(' ')[2]);
    expect(between).toBeGreaterThan(498);
    expect(between).toBeLessThan(936);
    expect(width()).toBeCloseTo((400 / between) * 100, 1);
    frame(2300);
    expect(viewBox(excerpt)).toBe(OFFICE);
    expect(excerpt).not.toHaveAttribute('data-zooming');
    expect(width()).toBeCloseTo((400 / 498) * 100, 1);
  });

  it('jumps straight there with reduced motion', async () => {
    media(REDUCED);
    heldFrames();
    const { user } = await renderApp(`/p/${UPSTAIRS}`, { state: await upstairs() });
    const before = await findExcerpt();
    expect(viewBox(before)).toBe(FLOOR);
    await user.click(within(before).getByRole('link', { name: /^Office/ }));
    await findHeading('Office');
    const excerpt = await findExcerpt();
    expect(viewBox(excerpt)).toBe(OFFICE);
    expect(excerpt).not.toHaveAttribute('data-zooming');
  });

  it('starts at its own frame in another location', async () => {
    const state = await upstairs();
    const office = state.inventory.places.find((p) => p.id === P.office);
    if (!office) throw new Error('the fixtures have an Office');
    state.inventory.places.push({
      ...office,
      id: WORKSHOP,
      name: 'Workshop',
      locationId: IDS.garage,
      parentId: null,
      shortCode: null,
    });
    await arranged(state, [room(WORKSHOP, 0, 600)], [], IDS.garage);
    const first = await renderApp(`/p/${P.office}`, { state });
    const home = await findExcerpt();
    await waitFor(() => expect(viewBox(home)).toBe(OFFICE));
    first.unmount();
    heldFrames();
    await renderApp(`/p/${WORKSHOP}`, { state });
    const excerpt = await findExcerpt();
    expect(viewBox(excerpt)).toBe('-12 -12 624 424');
    expect(excerpt).not.toHaveAttribute('data-zooming');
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
  ] as const)('%s has the cards, and only the link to the map', async (_, path, card, rooms) => {
    // The chunk that draws it is in, so an excerpt that is there would show.
    await import('@/map/excerpt');
    const { queryClient } = await renderApp(path, { state: await arranged(house(), [...rooms]) });
    await waitFor(() => expect(queryClient.getQueryData(mapKeys.map(IDS.home))).toBeDefined());
    expect(await findCard(card)).toBeInTheDocument();
    const link = await screen.findByRole('link', MAP_3D);
    expect(link.getAttribute('href')).toMatch(/^\/(loc|p)\/[^?]+\?view=map$/);
    expect(link).toHaveClass('min-h-11');
    expect(excerpts()).toHaveLength(0);
    expect(layouts()).toBeNull();
  });

  it('never on the Unplaced area', async () => {
    await import('@/map/excerpt');
    await renderApp(`/p/${P.homeUnplaced}`, { state: await mapped() });
    await findHeading('Unplaced');
    await screen.findByRole('list', { name: 'Contents of Unplaced' });
    expect(excerpts()).toHaveLength(0);
    expect(screen.queryByRole('link', MAP_3D)).toBeNull();
  });
});

describe('the link to the 3D map', () => {
  const scrolled = () => {
    vi.stubGlobal('scrollY', 300);
    fireEvent.scroll(window);
  };

  it.each(PAGES)('%s has it beside the plan, compact too', async (_, path, heading) => {
    const { router } = await renderApp(path, { state: await mapped() });
    await findHeading(heading);
    const excerpt = await findExcerpt();
    const link = within(excerpt).getByRole('link', MAP_3D);
    expect(link).toHaveAttribute('href', `${pathOf(router)}?view=map`);
    expect(link).toHaveClass('min-h-11', 'w-18', 'shrink-0');
    scrolled();
    expect(excerpt).toHaveAttribute('data-compact', 'true');
    expect(within(excerpt).getByRole('link', MAP_3D)).toBe(link);
  });

  it('is called 3D-Karte in German', async () => {
    await renderApp(HOME, { state: await mapped(), locale: 'de' });
    expect(within(await findExcerpt()).getByRole('link', { name: '3D-Karte' })).toBeInTheDocument();
  });

  it.each([
    ['the location', HOME, 'Home', 'q=a'],
    ['a room', `/p/${P.office}`, 'Office', `locate=${T.cableBox}`],
  ])('%s: opens its map, and Back returns to the same address', async (_, path, heading, kept) => {
    const { user, router } = await renderApp(`${path}?${kept}`, { state: await mapped() });
    await findHeading(heading);
    const link = within(await findExcerpt()).getByRole('link', MAP_3D);
    const before = router.state.location.href;
    const entries = router.history.length;
    await user.click(link);
    expect(await screen.findByRole('region', { name: 'Map of Home' })).toBeInTheDocument();
    expect(router.state.location.href).toBe(`${before}&view=map`);
    expect(router.history.length).toBe(entries + 1);
    expect(excerpts()).toHaveLength(0);
    act(() => router.history.back());
    await findExcerpt();
    expect(router.state.location.href).toBe(before);
    await findHeading(heading);
  });

  it('is there when the map can’t be read', async () => {
    const { router } = await renderApp(HOME, {
      state: await mapped(),
      setup: (m) =>
        m.on('GET', mapPaths.map(':id'), () => new MockReply(503, { error: 'x', code: 'x' })),
    });
    const link = await screen.findByRole('link', MAP_3D);
    expect(link).toHaveAttribute('href', `${pathOf(router)}?view=map`);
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
    expect(screen.queryByRole('link', MAP_3D)).toBeNull();
    expect(cards()).toHaveLength(0);
    expect(mock.calls.some((c) => c.path === mapPaths.map(IDS.home))).toBe(false);
  });
});
