/**
 * The small map on top of a phone's location and place pages in 3D: what its camera frames on each
 * page, one engine from page to page, a tap that opens what is under it, and the 2D plan where 3D is
 * off, can't be drawn or isn't here yet. The engine is a stand-in (jsdom draws no WebGL): what the
 * page asks of it is what is checked. Its own taps and drawing are map/engine/engine.test.ts's.
 */
import { act, cleanup, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { INV_IDS } from '@/api/inventory/mock/fixtures';
import { mockMapView } from '@/api/map/mock';
import { mapPaths } from '@/api/map/paths';
import type { LayoutBody } from '@/api/map/types';
import { IDS, ownerScenario } from '@/api/mock/fixtures';
import { createMockApi } from '@/api/mock/server';
import { setMapExcerpt3d } from '@/lib/prefs';
import { GRACE_MS } from '@/map/excerpt-host';
import { findHeading, pathOf, renderApp } from '@/test/app';

vi.setConfig({ testTimeout: 15_000 });

type Sel = { type: 'room' | 'item'; id: string };

const { engines, FakeEngine, broken } = vi.hoisted(() => {
  const engines: FakeEngine[] = [];
  const broken = { now: false };
  class FakeEngine {
    levelKey: string;
    focused: string | null = null;
    stage: HTMLElement;
    canvas: HTMLCanvasElement;
    compact: boolean;
    plan: { items: { id: string; roomId: string }[] };
    onTap: (sel: Sel) => void;
    /** What it was asked for, in order. */
    calls: string[] = [];
    disposed = false;
    constructor(opts: {
      levelKey: string;
      stage: HTMLElement;
      canvas: HTMLCanvasElement;
      compact: boolean;
      plan: FakeEngine['plan'];
      events: { onTap: (sel: Sel) => void };
    }) {
      if (broken.now) throw new Error('Error creating WebGL context.');
      this.levelKey = opts.levelKey;
      this.stage = opts.stage;
      this.canvas = opts.canvas;
      this.compact = opts.compact;
      this.plan = opts.plan;
      this.onTap = opts.events.onTap;
      engines.push(this);
    }
    get state() {
      return { levelKey: this.levelKey, focused: this.focused };
    }
    private move(what: string, animate: boolean) {
      this.calls.push(`${what}${animate ? '' : ' at once'}`);
    }
    drill(id: string, animate = true) {
      this.focused = id;
      this.move(`room ${id}`, animate);
    }
    focusItem(id: string, part: string | null, animate = true) {
      this.focused = this.plan.items.find((i) => i.id === id)?.roomId ?? null;
      this.move(`item ${id}${part ? ` ${part}` : ''}`, animate);
    }
    up() {
      this.focused = null;
    }
    setLevel(key: string) {
      this.levelKey = key;
    }
    refit(animate: boolean) {
      this.move(`floor ${this.levelKey}`, animate);
    }
    setPlan() {
      this.calls.push('built again');
    }
    setPart() {}
    wake() {}
    dispose() {
      this.disposed = true;
    }
  }
  return { engines, FakeEngine, broken };
});
type FakeEngine = InstanceType<typeof FakeEngine>;
vi.mock('@/map/engine/engine', () => ({ MapEngine: FakeEngine }));

const P = INV_IDS.place;
const T = INV_IDS.thing;
const DESK = P.deskDrawer;
const CELL = '01926f00-0000-7000-8000-000000000981';
const UPSTAIRS = '01926f00-0000-7000-8000-000000000901';
const HOME = `/loc/${IDS.home}`;

/** A browser with WebGL. */
function withWebgl() {
  vi.stubGlobal('WebGL2RenderingContext', class {});
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
    getExtension: () => null,
  } as never);
}

beforeEach(() => {
  engines.length = 0;
  broken.now = false;
  withWebgl();
});
afterEach(async () => {
  // The engine outlives its page by a moment: gone before the next test.
  cleanup();
  await waitFor(() => expect(engines.every((e) => e.disposed)).toBe(true));
  setMapExcerpt3d(true);
  vi.restoreAllMocks();
});

/** Home: the Kitchen on no floor, and Upstairs with the Office; in it the Desk drawer, which has a
 * compartment, "Top tray", and a box of cables. */
async function house() {
  const state = ownerScenario();
  const { places } = state.inventory;
  const office = places.find((p) => p.id === P.office);
  const desk = places.find((p) => p.id === DESK);
  if (!office || !desk) throw new Error('the fixtures have an Office with a Desk drawer');
  places.push(
    { ...office, id: UPSTAIRS, name: 'Upstairs', kindKey: 'floor', shortCode: null, sort: 0 },
    { ...desk, id: CELL, name: 'Top tray', parentId: DESK, shortCode: null },
  );
  office.parentId = UPSTAIRS;
  const box = state.inventory.things.find((x) => x.id === T.cableBox);
  if (!box) throw new Error('the fixtures have a box of cables');
  Object.assign(box, { placeId: P.office, containerId: null });
  const room = { z: 0, w: 400, d: 400, kind: 'room', surface: 'wood' } as const;
  const body: LayoutBody = {
    version: null,
    rooms: [
      { ...room, id: P.kitchen, x: 0 },
      { ...room, id: P.office, x: 0 },
    ],
    nodes: [{ id: DESK, x: 50, z: 50, rot: 0, model: 'drawers', hostId: null, height: null }],
  };
  const saved = await createMockApi(state).fetch(mapPaths.layout(IDS.home), {
    method: 'PUT',
    body: JSON.stringify(body),
  });
  expect(saved.status).toBe(200);
  return state;
}

async function open(path: string) {
  const state = await house();
  return renderApp(path, {
    state,
    setup: (mock) =>
      mock.on('GET', mapPaths.map(':id'), () => {
        const view = mockMapView(state, IDS.home);
        if (!view) throw new Error('Home has a map');
        const cell = { shortCode: null, labelPrinted: false, n: 1, row: 1, col: 1 };
        return {
          ...view,
          nodes: view.nodes.map((n) =>
            n.id === DESK
              ? {
                  ...n,
                  grid: { columns: 1, rows: 2, kind: 'drawers' as const },
                  compartments: [{ id: CELL, name: 'Top tray', ...cell, rows: 1, cols: 1 }],
                }
              : n,
          ),
        };
      }),
  });
}

const excerpt = () => document.querySelector<HTMLElement>('[data-map-excerpt]');
const findPicture = async (kind: '2d' | '3d') => {
  await waitFor(() => expect(excerpt()).toHaveAttribute('data-picture', kind));
  return excerpt() as HTMLElement;
};
const engine = () => engines.at(-1) as FakeEngine;

describe('what the camera frames', () => {
  it.each([
    ['the location: its first floor', HOME, 'floor _'],
    ['a floor', `/p/${UPSTAIRS}`, `floor ${UPSTAIRS}`],
    ['a room', `/p/${P.office}`, `room ${P.office}`],
    ['furniture', `/p/${DESK}`, `item ${DESK}`],
    ['a compartment', `/p/${CELL}`, `item ${DESK} ${CELL}`],
  ])('%s', async (_, path, move) => {
    await open(path);
    await findPicture('3d');
    expect(engine().calls).toEqual([`${move} at once`]);
    expect(engine().compact).toBe(true);
  });

  it('a box the page was opened to show, drawn in the room', async () => {
    await open(`/p/${P.office}?locate=${T.cableBox}`);
    await findPicture('3d');
    expect(engine().calls).toEqual([`item ${T.cableBox} at once`]);
  });

  it('another floor, picked in the switch', async () => {
    const { user } = await open(HOME);
    const el = await findPicture('3d');
    await user.click(within(el).getByRole('radio', { name: 'Upstairs' }));
    expect(engine().calls.at(-1)).toBe(`floor ${UPSTAIRS}`);
  });
});

describe('from page to page', () => {
  it('keeps one engine and canvas, and flies from each page to the next and back', async () => {
    const { router } = await open(HOME);
    await findPicture('3d');
    const { canvas } = engine();
    const go = (id: string) => act(() => router.navigate({ to: '/p/$id', params: { id } }));
    await go(P.office);
    await findHeading('Office');
    await go(DESK);
    await findHeading('Desk drawer');
    await go(CELL);
    await findHeading('Top tray');
    await go(P.office);
    await findHeading('Office');
    await waitFor(() => expect(engine().calls).toHaveLength(5));
    expect(engines).toHaveLength(1);
    expect(engine().calls).toEqual([
      'floor _ at once',
      `room ${P.office}`,
      `item ${DESK}`,
      `item ${DESK} ${CELL}`,
      `room ${P.office}`,
    ]);
    expect(excerpt()).toContainElement(canvas);
    expect(excerpt()).toHaveAttribute('data-picture', '3d');
  });

  it('goes a moment after the last page with a map', async () => {
    const { router } = await open(HOME);
    await findPicture('3d');
    await act(() => router.navigate({ to: '/settings' }));
    await findHeading('Settings');
    expect(engine().disposed).toBe(false);
    await waitFor(() => expect(engine().disposed).toBe(true), { timeout: GRACE_MS * 3 });
  });
});

describe('a tap', () => {
  it('opens a room, then furniture in it, and nothing on the page’s own', async () => {
    const { router } = await open(HOME);
    await findPicture('3d');
    act(() => engine().onTap({ type: 'room', id: P.office }));
    await findHeading('Office');
    expect(pathOf(router)).toBe('/p/R00M4K');
    const entries = router.history.length;
    act(() => engine().onTap({ type: 'room', id: P.office }));
    expect(router.history.length).toBe(entries);
    act(() => engine().onTap({ type: 'item', id: DESK }));
    await findHeading('Desk drawer');
    expect(pathOf(router)).toBe(`/p/${DESK}`);
  });

  it('opens a box as the thing it is', async () => {
    const { router } = await open(`/p/${P.office}`);
    await findPicture('3d');
    act(() => engine().onTap({ type: 'item', id: T.cableBox }));
    await waitFor(() => expect(pathOf(router)).toMatch(/^\/t\//));
  });

  it('has the plan’s links under it, for the keyboard and screen readers', async () => {
    await open(`/p/${P.office}`);
    const el = await findPicture('3d');
    expect(within(el).getByRole('link', { name: 'Desk drawer' })).toHaveAttribute(
      'href',
      `/p/${DESK}`,
    );
    expect(within(el).getByRole('link', { name: '3D map' })).toBeInTheDocument();
    expect(el.querySelector('[data-map-3d]')).toHaveAttribute('aria-hidden', 'true');
  });
});

describe('the plan instead', () => {
  /** The 2D plan is there, whole, and no engine was made. */
  const expectPlan = async () => {
    const el = await findPicture('2d');
    expect(el.querySelector('[data-plan] svg')).toBeInTheDocument();
    expect(within(el).getByRole('link', { name: '3D map' })).toBeInTheDocument();
    return el;
  };
  /** Long enough for the 3D picture to have come, had it been asked for. */
  const settle = () => act(() => new Promise((r) => setTimeout(r, 100)));

  it('with 3D turned off', async () => {
    setMapExcerpt3d(false);
    await open(`/p/${P.office}`);
    const el = await expectPlan();
    await settle();
    await expectPlan();
    expect(el.querySelector('[data-map-3d]')).toBeNull();
    expect(engines).toHaveLength(0);
  });

  it('in a browser without WebGL', async () => {
    vi.stubGlobal('WebGL2RenderingContext', undefined);
    await open(`/p/${P.office}`);
    await expectPlan();
    await settle();
    await expectPlan();
    expect(engines).toHaveLength(0);
  });

  it('when WebGL doesn’t start', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    broken.now = true;
    await open(`/p/${P.office}`);
    await waitFor(() => expect(warn).toHaveBeenCalled());
    const el = await expectPlan();
    expect(el.querySelector('[data-map-3d]')).toBeNull();
  });

  it('when the browser takes the WebGL context', async () => {
    await open(`/p/${P.office}`);
    await findPicture('3d');
    const { canvas } = engine();
    act(() => void canvas.dispatchEvent(new Event('webglcontextlost')));
    const el = await expectPlan();
    expect(engine().disposed).toBe(true);
    expect(el).not.toContainElement(canvas);
  });

  it('is only the link where nothing is arranged', async () => {
    await renderApp(HOME);
    await findHeading('Home');
    expect(await screen.findByRole('link', { name: '3D map' })).toBeInTheDocument();
    await settle();
    expect(excerpt()).toBeNull();
    expect(engines).toHaveLength(0);
  });
});
