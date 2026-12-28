import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  createMemoryHistory,
  createRootRoute,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router';
import { screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { MapNodeView, MapThingView, MapView } from '@/api/map/types';
import { renderUI } from '@/test/render';
import { type CardProps, MapCard } from './card';
import { contentsOf, type Item, type Plan } from './layout';

// A room's card has one open action at a time, and What's here counts and lists the room's things
// that the map doesn't draw, next to what it does.

const id = (n: number) => `01926f00-0000-7000-8000-${String(n).padStart(12, '0')}`;
const KITCHEN = id(10);
const SHELF = id(11);
const NOOK = id(12);
const EXTINGUISHER = id(20);
const BATTERIES = id(21);

const thing = (
  n: string,
  name: string,
  parentId: string,
  over: Partial<MapThingView> = {},
): MapThingView => ({
  id: n,
  name,
  shortCode: null,
  quantity: 1,
  parentId,
  typeKey: null,
  typeName: null,
  isContainer: false,
  ...over,
});

const place = (n: string, name: string, parentId: string): MapNodeView => ({
  id: n,
  subject: 'place',
  name,
  shortCode: null,
  roomId: KITCHEN,
  parentId,
  kindKey: null,
  typeKey: null,
  isContainer: false,
  quantity: 1,
  layout: null,
});

const SHELF_ITEM: Item = {
  id: SHELF,
  subject: 'place',
  roomId: KITCHEN,
  name: 'Bookshelf',
  shortCode: null,
  model: 'bookshelf',
  x: 1,
  z: 1,
  rot: 0,
  on: null,
  parentId: KITCHEN,
  isContainer: false,
  quantity: 1,
  auto: false,
};

const LOOSE = [
  thing(EXTINGUISHER, 'Fire extinguisher', KITCHEN),
  thing(BATTERIES, 'AA batteries', KITCHEN, { quantity: 8 }),
];

type Setup = { items?: Item[]; nodes?: MapNodeView[]; things?: MapThingView[] };

function props(
  { items = [], nodes = [], things = [] }: Setup,
  over: Partial<CardProps> = {},
): CardProps {
  const plan: Plan = {
    levels: [{ key: '_', id: null, name: 'Home', short: 'H' }],
    rooms: [
      {
        id: KITCHEN,
        levelKey: '_',
        name: 'Kitchen',
        shortCode: null,
        kindKey: 'room',
        x: 0,
        z: 0,
        w: 4,
        d: 3,
        kind: 'room',
        surface: 'wood',
      },
    ],
    items,
  };
  const view: MapView = {
    locationId: id(99),
    canArrange: false,
    version: null,
    levels: [{ id: null, name: null }],
    rooms: [],
    nodes,
    things,
    more: 0,
    attention: [],
  };
  return {
    sel: { type: 'room', id: KITCHEN },
    plan,
    view,
    contents: contentsOf(view),
    level: plan.levels[0],
    focused: null,
    arranging: false,
    inner: null,
    setInner: () => {},
    detail: false,
    setDetail: () => {},
    onClose: () => {},
    onSelect: () => {},
    onOpenRoom: () => {},
    onGoLevel: () => {},
    onTurn: () => {},
    onShape: () => {},
    onRemove: () => {},
    onRoomKind: () => {},
    onSurface: () => {},
    onAdd: () => {},
    onPutOn: () => {},
    onTakeOff: () => {},
    onAddOn: () => {},
    onHeight: () => {},
    ...over,
  };
}

afterEach(() => vi.unstubAllGlobals());

async function card(p: CardProps) {
  vi.stubGlobal('fetch', () => new Promise(() => {}));
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const root = createRootRoute({
    component: () => (
      <QueryClientProvider client={qc}>
        <MapCard {...p} />
      </QueryClientProvider>
    ),
  });
  const router = createRouter({
    routeTree: root,
    history: createMemoryHistory({ initialEntries: ['/'] }),
  });
  const ui = await renderUI(<RouterProvider router={router} />);
  await screen.findByRole('heading', { name: 'Kitchen' });
  return ui;
}

const openButton = () => screen.queryByRole('button', { name: 'Open' });
const placeLink = () => screen.queryByRole('link', { name: 'Open the place' });
const rows = () => screen.getAllByRole('listitem').map((x) => x.textContent?.trim());

describe('a room card’s open action', () => {
  it('goes into the room from the floor, with no link to its page', async () => {
    await card(props({}));
    expect(openButton()).toBeInTheDocument();
    expect(placeLink()).toBeNull();
  });

  it('opens the room’s page once in the room', async () => {
    await card(props({}, { focused: KITCHEN }));
    expect(openButton()).toBeNull();
    expect(placeLink()).toHaveAttribute('href', `/p/${KITCHEN}`);
  });

  it('is gone in the room on its own page', async () => {
    await card(props({}, { focused: KITCHEN, here: KITCHEN }));
    expect(openButton()).toBeNull();
    expect(placeLink()).toBeNull();
  });
});

describe('what’s here on a room card', () => {
  it('counts things the map doesn’t draw', async () => {
    await card(props({ things: LOOSE }));
    expect(screen.getByRole('button', { name: 'What’s here, 2' })).toBeInTheDocument();
  });

  it('lists them, and a tap opens the thing’s card', async () => {
    const setInner = vi.fn();
    const { user } = await card(props({ things: LOOSE }, { detail: true, setInner }));
    expect(rows()).toEqual([
      expect.stringMatching(/^Fire extinguisher\s*×1$/),
      expect.stringMatching(/^AA batteries\s*×8$/),
    ]);
    await user.click(screen.getByRole('button', { name: /^AA batteries/ }));
    expect(setInner).toHaveBeenCalledExactlyOnceWith(BATTERIES);
  });

  // The shelf is drawn, with a book in it and a box place under it; the nook isn't drawn.
  const mixed: Setup = {
    items: [SHELF_ITEM],
    nodes: [
      place(SHELF, 'Bookshelf', KITCHEN),
      place(id(13), 'Shelf box', SHELF),
      place(NOOK, 'Nook', KITCHEN),
    ],
    things: [
      thing(id(30), 'Cookbook', SHELF),
      thing(id(31), 'Whisk', id(13)),
      thing(id(32), 'Broom', NOOK),
    ],
  };

  it('counts a drawn shelf once, and the things of a place that isn’t drawn', async () => {
    await card(props(mixed));
    expect(screen.getByRole('button', { name: 'What’s here, 2' })).toBeInTheDocument();
  });

  it('leaves what a drawn shelf holds to the shelf’s row', async () => {
    await card(props(mixed, { detail: true }));
    expect(rows()).toEqual([
      expect.stringMatching(/^Bookshelf\s*2$/),
      expect.stringMatching(/^Broom\s*×1$/),
    ]);
  });

  it('is 0 for an empty room', async () => {
    await card(props({}));
    expect(screen.getByRole('button', { name: 'What’s here, 0' })).toBeInTheDocument();
  });

  it('says so when an empty room’s list is open', async () => {
    await card(props({}, { detail: true }));
    expect(screen.getByText('Nothing in it yet.')).toBeInTheDocument();
    expect(screen.queryByRole('list')).toBeNull();
  });
});
