/**
 * Search for a thing, then see where it is: on a phone with the box-first layout a found thing in a
 * room on the location map ends with "Show on the map", which opens the place that holds it, the
 * furniture marked on the map and the box among the cards. A wide screen, the box-first layout off
 * and a thing that isn't on the map have the row alone.
 */
import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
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
const INNER = '01926f00-0000-7000-8000-000000000905';
const OFFICE = '/p/R00M4K';
const DRAWER = `/p/${P.deskDrawer}`;
/** The Office close up: 80 cm of the Bedroom beside it, the floor's own edge on the other sides. */
const OFFICE_BOX = '-18 -18 498 436';

const thingOf = (state: MockState, id: string) => {
  const found = state.inventory.things.find((x) => x.id === id);
  if (!found) throw new Error(`the fixtures have ${id}`);
  return found;
};

/** Upstairs the Office, with a Desk drawer (the Cable box in it, a pump loose) and Box 3 on the
 * floor (the scarves in it), and the Bedroom beside it. The Kitchen isn't arranged. */
function house(): MockState {
  const state = ownerScenario();
  const { places } = state.inventory;
  const office = places.find((p) => p.id === P.office);
  const bedroom = places.find((p) => p.id === P.bedroom);
  if (!office || !bedroom) throw new Error('the fixtures have an Office and a Bedroom');
  places.push({ ...office, id: UPSTAIRS, name: 'Upstairs', kindKey: 'floor', shortCode: null });
  office.parentId = UPSTAIRS;
  bedroom.parentId = UPSTAIRS;
  Object.assign(thingOf(state, T.box3), { placeId: P.office });
  Object.assign(thingOf(state, T.batteries), { placeId: P.deskDrawer });
  return state;
}

/** Saved as an arrange session saves it. */
async function arranged(state: MockState): Promise<MockState> {
  const room = (id: string, x: number, w: number): LayoutBody['rooms'][number] => ({
    id,
    x,
    z: 0,
    w,
    d: 400,
    kind: 'room',
    surface: 'wood',
  });
  const body: LayoutBody = {
    version: null,
    rooms: [room(P.office, 0, 400), room(P.bedroom, 400, 500)],
    nodes: [{ id: P.deskDrawer, x: 50, z: 50, rot: 0, model: 'box', hostId: null, height: null }],
  };
  const res = await createMockApi(state).fetch(mapPaths.layout(IDS.home), {
    method: 'PUT',
    body: JSON.stringify(body),
  });
  expect(res.status).toBe(200);
  return state;
}

const mapped = () => arranged(house());

const rowOf = async (name: RegExp) => {
  const list = await screen.findByRole('list', { name: 'Things found' }, { timeout: 3000 });
  const link = within(list).getByRole('link', { name });
  return { link, li: link.closest('li') as HTMLElement };
};
const HINT = { name: 'Show on the map' };
const findHint = async (name: RegExp) => within((await rowOf(name)).li).findByRole('link', HINT);

const findExcerpt = () =>
  waitFor(() => {
    const el = document.querySelector<HTMLElement>('[data-map-excerpt]');
    if (!el) throw new Error('no excerpt yet');
    return el;
  });
const marked = (el: HTMLElement) =>
  [...el.querySelectorAll('[data-current="true"]')].map((x) => x.getAttribute('aria-label'));
const located = () => [...document.querySelectorAll<HTMLElement>('[data-located="true"]')];
const findLocated = async () => {
  await waitFor(() => expect(located()).toHaveLength(1));
  return located()[0] as HTMLElement;
};

const media = (on: string) =>
  vi.stubGlobal('matchMedia', (q: string) => ({
    matches: q === on,
    media: q,
    addEventListener() {},
    removeEventListener() {},
  }));

const scrolledTo = vi.fn();
const original = Element.prototype.scrollIntoView;
beforeEach(() => {
  scrolledTo.mockClear();
  Element.prototype.scrollIntoView = function (options) {
    scrolledTo(this, options);
  };
});
afterEach(() => {
  Element.prototype.scrollIntoView = original;
  setBoxFirst(true);
});

describe('"Show on the map" on a found thing', () => {
  it('is beside the row’s own link, a thumb wide', async () => {
    await renderApp('/search?q=hdmi', { state: await mapped() });
    const hint = await findHint(/HDMI cable, 2 m/);
    const { link } = await rowOf(/HDMI cable, 2 m/);
    expect(hint).toHaveClass('size-11', 'shrink-0');
    expect(hint).toHaveAttribute('href', `${DRAWER}?locate=${T.cableBox}`);
    expect(link).not.toContainElement(hint);
    expect(link).toHaveAttribute('href', '/t/7KQ4MZ');
    expect(link).toHaveClass('flex-1');
    // The other cable is in a location where nobody arranged a room.
    expect(screen.getAllByRole('link', HINT)).toEqual([hint]);
    expectLogicalOnly();
  });

  it('says it in German with the words the graph has', async () => {
    await renderApp('/search?q=hdmi', { state: await mapped(), locale: 'de' });
    expect(await screen.findByRole('link', { name: 'Auf der Karte zeigen' })).toBeInTheDocument();
  });

  it('asks for each location’s map once', async () => {
    const { mock } = await renderApp('/search?q=box', { state: await mapped() });
    await findHint(/^Box 3/);
    await findHint(/^Cable box/);
    expect(mock.calls.filter((c) => c.path === mapPaths.map(IDS.home))).toHaveLength(1);
  });

  it.each([
    ['in a room that isn’t arranged', 'extinguisher', /Fire extinguisher/],
    ['with no place', 'galaxy', /Galaxy S23/],
  ])('is not on a thing %s', async (_, q, name) => {
    const { queryClient } = await renderApp(`/search?q=${q}`, { state: await mapped() });
    const { link, li } = await rowOf(name);
    if (q === 'extinguisher')
      await waitFor(() => expect(queryClient.getQueryData(mapKeys.map(IDS.home))).toBeDefined());
    expect(within(li).getAllByRole('link')).toEqual([link]);
    expect(link.getAttribute('href')).toMatch(/^\/t\//);
  });

  it('is not there when the map can’t be read', async () => {
    const { queryClient } = await renderApp('/search?q=hdmi', {
      state: await mapped(),
      setup: (m) =>
        m.on('GET', mapPaths.map(':id'), () => new MockReply(503, { error: 'x', code: 'x' })),
    });
    await rowOf(/HDMI cable, 2 m/);
    await waitFor(() =>
      expect(queryClient.getQueryState(mapKeys.map(IDS.home))?.status).toBe('error'),
    );
    expect(screen.queryByRole('link', HINT)).toBeNull();
  });

  it.each(['a wide screen', 'the box-first layout off'])('is not there with %s', async (how) => {
    if (how === 'a wide screen') media('(min-width: 768px)');
    else setBoxFirst(false);
    const { mock } = await renderApp('/search?q=hdmi', { state: await mapped() });
    const { link, li } = await rowOf(/HDMI cable, 2 m/);
    expect(link.parentElement).toBe(li);
    expect(screen.queryByRole('link', HINT)).toBeNull();
    expect(mock.calls.some((c) => c.path === mapPaths.map(IDS.home))).toBe(false);
  });
});

describe('where it leads', () => {
  const viewBox = (el: HTMLElement) => el.querySelector('svg[viewBox]')?.getAttribute('viewBox');

  it('a thing in a box in furniture: the furniture, with the box’s card marked', async () => {
    const { user, router } = await renderApp('/search?q=hdmi', { state: await mapped() });
    await user.click(await findHint(/HDMI cable, 2 m/));
    await findHeading('Desk drawer');
    expect(pathOf(router)).toBe(DRAWER);
    expect(router.state.location.search).toMatchObject({ locate: T.cableBox });
    const excerpt = await findExcerpt();
    await waitFor(() => expect(viewBox(excerpt)).toBe(OFFICE_BOX));
    expect(marked(excerpt)).toEqual(['Desk drawer']);
    const card = await findLocated();
    expect(card).toHaveAttribute('data-walk-card');
    expect(card).toHaveTextContent('Cable box');
    expect(card.closest('li')).toHaveClass('ring-2', 'ring-info');
    await waitFor(() => expect(scrolledTo).toHaveBeenCalledTimes(1));
    expect(scrolledTo).toHaveBeenCalledWith(card, { block: 'center', behavior: 'smooth' });
    expectLogicalOnly();
  });

  it('a thing loose in furniture: the furniture, with its row marked', async () => {
    const { user, router } = await renderApp('/search?q=batteries', { state: await mapped() });
    await user.click(await findHint(/AA batteries/));
    await findHeading('Desk drawer');
    expect(pathOf(router)).toBe(DRAWER);
    expect(marked(await findExcerpt())).toEqual(['Desk drawer']);
    const row = await findLocated();
    expect(row).not.toHaveAttribute('data-walk-card');
    expect(within(row).getByRole('link', { name: /AA batteries/ })).toBeInTheDocument();
  });

  it('marks the row where the furniture has no cards', async () => {
    const state = await mapped();
    Object.assign(thingOf(state, T.cableBox), { placeId: P.kitchen });
    await renderApp(`${DRAWER}?locate=${T.batteries}`, { state });
    expect(await findLocated()).toHaveClass('outline-2', 'outline-info');
    expect(document.querySelector('[data-walk-card]')).toBeNull();
  });

  it('a thing in a box in a box in a room: the room, with the outer box marked', async () => {
    const state = await mapped();
    const box = thingOf(state, T.box3);
    state.inventory.things.push({
      ...box,
      id: INNER,
      name: 'Shoe box',
      shortCode: null,
      placeId: null,
      containerId: T.box3,
    });
    Object.assign(thingOf(state, T.scarves), { containerId: INNER });
    const { user, router } = await renderApp('/search?q=scarves', { state });
    await user.click(await findHint(/Winter scarves/));
    await findHeading('Office');
    expect(pathOf(router)).toBe(OFFICE);
    expect(router.state.location.search).toMatchObject({ locate: T.box3 });
    // On the floor, so the room itself is marked.
    await waitFor(async () =>
      expect(marked(await findExcerpt())).toEqual([expect.stringMatching(/^Office/)]),
    );
    expect(await findLocated()).toHaveTextContent('Box 3');
  });

  it('jumps to the card with reduced motion', async () => {
    media('(prefers-reduced-motion: reduce)');
    await renderApp(`${OFFICE}?locate=${T.box3}`, { state: await mapped() });
    await waitFor(() => expect(scrolledTo).toHaveBeenCalledTimes(1));
    expect(scrolledTo).toHaveBeenCalledWith(located()[0], { block: 'center', behavior: 'auto' });
  });
});

describe('`locate` in the address', () => {
  it.each([
    ['a thing in a box in it', T.hdmiCable],
    ['a box in it', T.cableBox],
    ['a thing loose in it', T.batteries],
  ])('on a room’s page marks the furniture with %s', async (_, id) => {
    await renderApp(`${OFFICE}?locate=${id}`, { state: await mapped() });
    const excerpt = await findExcerpt();
    expect(marked(excerpt)).toEqual(['Desk drawer']);
    await waitFor(() =>
      expect(excerpt.querySelector('svg[viewBox]')).toHaveAttribute('viewBox', OFFICE_BOX),
    );
  });

  it('does nothing with an id nobody knows', async () => {
    await renderApp(`${OFFICE}?locate=nope`, { state: await mapped() });
    expect(marked(await findExcerpt())).toEqual([expect.stringMatching(/^Office/)]);
    await waitFor(() => expect(document.querySelector('[data-walk-card]')).toBeInTheDocument());
    expect(located()).toHaveLength(0);
    expect(scrolledTo).not.toHaveBeenCalled();
  });

  it.each(['a wide screen', 'the box-first layout off'])('does nothing with %s', async (how) => {
    if (how === 'a wide screen') media('(min-width: 768px)');
    else setBoxFirst(false);
    await renderApp(`${OFFICE}?locate=${T.box3}`, { state: await mapped() });
    const list = await screen.findByRole('list', { name: 'Contents of Office' });
    expect(within(list).getByRole('link', { name: /Box 3/ })).toBeInTheDocument();
    expect(located()).toHaveLength(0);
    expect(scrolledTo).not.toHaveBeenCalled();
  });
});
