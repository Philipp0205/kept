/**
 * A walk card's picture on a phone: a photo first, then an icon someone chose, then the shape the
 * place or box has on the location map (saved, its furniture's or guessed), then its kind's icon.
 */
import { waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { INV_IDS } from '@/api/inventory/mock/fixtures';
import { mapPaths } from '@/api/map/paths';
import type { LayoutBody } from '@/api/map/types';
import { IDS, type MockState, ownerScenario } from '@/api/mock/fixtures';
import { createMockApi, MockReply } from '@/api/mock/server';
import { renderApp } from '@/test/app';

// Whole-app renders under a parallel run can pass the 5 s default.
vi.setConfig({ testTimeout: 15_000 });

const P = INV_IDS.place;
const T = INV_IDS.thing;
const FRIDGE = '01926f00-0000-7000-8000-000000000911';
const DISHWASHER = '01926f00-0000-7000-8000-000000000912';
const PAGE = `/p/${P.kitchen}`;
const PHOTO = 'data:image/gif;base64,R0lGODlhAQABAAAAACw=';

/** jsdom loads no pictures: the sprite's probe is answered here. */
let spriteLoads = true;
class FakeImage {
  onload: (() => void) | null = null;
  onerror: (() => void) | null = null;
  set src(_url: string) {
    const loads = spriteLoads;
    probes += 1;
    queueMicrotask(() => (loads ? this.onload?.() : this.onerror?.()));
  }
}
let probes = 0;

beforeEach(() => {
  spriteLoads = true;
  probes = 0;
  vi.stubGlobal('Image', FakeImage);
});
afterEach(() => vi.unstubAllGlobals());

/** The Kitchen with a Fridge and a Dishwasher, both furniture, and Box 3. */
function kitchen(): MockState {
  const state = ownerScenario();
  const { places } = state.inventory;
  const drawer = places.find((p) => p.id === P.deskDrawer);
  if (!drawer) throw new Error('the fixtures have a drawer');
  const furniture = { ...drawer, kindKey: 'furniture', parentId: P.kitchen };
  places.push(
    { ...furniture, id: FRIDGE, name: 'Fridge' },
    { ...furniture, id: DISHWASHER, name: 'Dishwasher' },
  );
  box(state).placeId = P.kitchen;
  return state;
}

function box(state: MockState) {
  const found = state.inventory.things.find((x) => x.id === T.box3);
  if (!found) throw new Error('the fixtures have a box');
  return found;
}

function fridge(state: MockState) {
  const found = state.inventory.places.find((x) => x.id === FRIDGE);
  if (!found) throw new Error('kitchen() adds a fridge');
  return found;
}

/** Saves a shape on the map, as an arrange session does. */
async function shaped(state: MockState, id: string, model: string) {
  const body: LayoutBody = {
    version: null,
    rooms: [],
    nodes: [{ id, x: 10, z: 10, rot: 0, model, hostId: null, height: null }],
  };
  const res = await createMockApi(state).fetch(mapPaths.layout(IDS.home), {
    method: 'PUT',
    body: JSON.stringify(body),
  });
  expect(res.status).toBe(200);
}

const card = (name: string) => {
  const found = [...document.querySelectorAll<HTMLElement>('[data-walk-card]')].find(
    (c) => c.querySelector('bdi')?.textContent === name,
  );
  if (!found) throw new Error(`no card for ${name}`);
  return found;
};
const shape = (name: string) =>
  card(name).querySelector('[data-shape]')?.getAttribute('data-shape') ?? null;
const icon = (name: string) =>
  card(name).querySelector('[data-icon]')?.getAttribute('data-icon') ?? null;
const findShape = (name: string, is: string) => waitFor(() => expect(shape(name)).toBe(is));

describe('a walk card’s picture', () => {
  // First: once the sprite has loaded, this file's module keeps it.
  it('is the kind’s icon when the sprite can’t load, asked for once', async () => {
    spriteLoads = false;
    await renderApp(PAGE, { state: kitchen() });
    await waitFor(() => expect(probes).toBeGreaterThan(0));
    await new Promise((r) => setTimeout(r, 50));
    expect(probes).toBe(1);
    expect(icon('Fridge')).toBe('lucide:library-big');
    expect(icon('Box 3')).toBe('lucide:package');
    expect(document.querySelector('[data-shape]')).toBeNull();
  });

  it('tells a fridge, a dishwasher and a box apart', async () => {
    await renderApp(PAGE, { state: kitchen() });
    await findShape('Fridge', 'fridge');
    expect(shape('Dishwasher')).toBe('dishwasher');
    expect(shape('Box 3')).toBe('box');
    expect(icon('Fridge')).toBeNull();
    expect(card('Fridge').querySelector('[data-shape]')).toHaveAttribute('aria-hidden', 'true');
  });

  it('is the shape saved on the map before a guess, a sized one too', async () => {
    const state = kitchen();
    await shaped(state, FRIDGE, 'cube_grid_3x2');
    await renderApp(PAGE, { state });
    await findShape('Fridge', 'cube_grid');
    expect(shape('Dishwasher')).toBe('dishwasher');
  });

  it('is still guessed when the map can’t be read', async () => {
    await renderApp(PAGE, {
      state: kitchen(),
      setup: (m) =>
        m.on('GET', mapPaths.map(':id'), () => new MockReply(503, { error: 'x', code: 'x' })),
    });
    await findShape('Fridge', 'fridge');
  });

  it('is its own photo, with no shape', async () => {
    const state = kitchen();
    box(state).thumbUrl = PHOTO;
    state.inventory.attachments.push({
      id: '01926f00-0000-7000-8000-000000000921',
      role: 'photo',
      name: null,
      sort: 0,
      file: {
        id: '01926f00-0000-7000-8000-000000000922',
        sha256: 'fridge',
        bytes: 1,
        mime: 'image/gif',
        class: 'photo',
        hasGps: false,
        width: 1,
        height: 1,
        derivativeState: 'ready',
        thumbUrl: PHOTO,
        displayUrl: PHOTO,
      },
      url: null,
      subject: { placeId: FRIDGE },
      createdBy: { displayName: 'Ibrahim' },
      rowVersion: 1,
      locationId: IDS.home,
    });
    await renderApp(PAGE, { state });
    await findShape('Dishwasher', 'dishwasher');
    for (const name of ['Fridge', 'Box 3']) {
      expect(card(name).querySelector('img')).toHaveAttribute('src', PHOTO);
      expect(shape(name)).toBeNull();
    }
  });

  it('is the icon someone chose for the place or the box’s type, with no shape', async () => {
    const state = kitchen();
    fridge(state).icon = 'lucide:sofa';
    const type = box(state).type;
    if (!type) throw new Error('Box 3 has a type');
    box(state).type = { ...type, icon: 'lucide:archive' };
    await renderApp(PAGE, { state });
    await findShape('Dishwasher', 'dishwasher');
    expect(icon('Fridge')).toBe('lucide:sofa');
    expect(shape('Fridge')).toBeNull();
    expect(icon('Box 3')).toBe('lucide:archive');
    expect(shape('Box 3')).toBeNull();
  });

  it('is the door for a room on its location’s page', async () => {
    await renderApp(`/loc/${IDS.home}`, { state: kitchen() });
    // The closet beside it has a shape by now.
    await findShape('Hallway closet', 'wardrobe');
    expect(icon('Kitchen')).toBe('lucide:door-open');
    expect(shape('Kitchen')).toBeNull();
  });
});
