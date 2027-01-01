/**
 * The 3D map's camera follows what is selected (map/focus.ts): furniture, then a compartment of
 * it, and Escape, the breadcrumb and the card go back a step at a time; a place's page flies to
 * the place. Arrange and the plan view keep their own view. The 3D engine is a stand-in (jsdom
 * draws no WebGL): what the page asks of it is what is checked.
 */
import { act, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { INV_IDS } from '@/api/inventory/mock/fixtures';
import { mockMapView } from '@/api/map/mock';
import { mapPaths } from '@/api/map/paths';
import { IDS, ownerScenario } from '@/api/mock/fixtures';
import { renderApp } from '@/test/app';

type Sel = { type: 'room' | 'item'; id: string };
type State = {
  levelKey: string;
  allFloors: boolean;
  focused: string | null;
  focusedItem: string | null;
  focusedPart: string | null;
  selected: Sel | null;
  planView: boolean;
  arranging: boolean;
  tool: 'move' | 'room';
};
type Events = {
  onState: (s: State) => void;
  onPart: (itemId: string, partId: string | null) => void;
};

const { engines, FakeEngine } = vi.hoisted(() => {
  const engines: FakeEngine[] = [];
  class FakeEngine {
    s: State;
    plan: { items: { id: string; roomId: string }[] };
    events: Events;
    /** The camera's moves, in order. */
    moves: string[] = [];
    constructor(opts: { levelKey: string; plan: FakeEngine['plan']; events: Events }) {
      this.s = {
        levelKey: opts.levelKey,
        allFloors: false,
        focused: null,
        focusedItem: null,
        focusedPart: null,
        selected: null,
        planView: false,
        arranging: false,
        tool: 'move',
      };
      this.plan = opts.plan;
      this.events = opts.events;
      engines.push(this);
      // biome-ignore lint/correctness/noConstructorReturn: a catch-all stand-in for the WebGL engine
      return new Proxy(this, {
        get: (t, k) => (k in t ? t[k as keyof FakeEngine] : () => {}),
      });
    }
    get state(): State {
      return { ...this.s };
    }
    private set(change: Partial<State>) {
      this.s = { ...this.s, ...change };
      this.events.onState(this.state);
    }
    drill(roomId: string, animate = true) {
      this.moves.push(`room ${roomId}${animate ? '' : ' at once'}`);
      this.set({ focused: roomId, focusedItem: null, focusedPart: null });
    }
    select(sel: Sel | null) {
      this.set({ selected: sel });
    }
    focusItem(itemId: string, partId: string | null, animate = true) {
      this.moves.push(`item ${itemId}${partId ? ` ${partId}` : ''}${animate ? '' : ' at once'}`);
      const focused = this.plan.items.find((i) => i.id === itemId)?.roomId ?? null;
      this.set({ focused, focusedItem: itemId, focusedPart: partId });
    }
    unfocusItem() {
      if (!this.s.focusedItem) return;
      this.moves.push('back to the room');
      this.set({ focusedItem: null, focusedPart: null });
    }
    up() {
      this.moves.push('floor');
      this.set({ focused: null, focusedItem: null, focusedPart: null });
    }
    setArranging(on: boolean) {
      this.set({ arranging: on, focusedItem: null, focusedPart: null });
    }
    setPlanView(on: boolean) {
      this.set({ planView: on, focusedItem: null, focusedPart: null });
    }
  }
  return { engines, FakeEngine };
});
type FakeEngine = InstanceType<typeof FakeEngine>;

vi.mock('@/map/engine/engine', () => ({ MapEngine: FakeEngine }));

const P = INV_IDS.place;
const DESK = P.deskDrawer;
const CELL = '01926f00-0000-7000-8000-000000000981';
const desk = { type: 'item', id: DESK } as const;

beforeEach(() => {
  engines.length = 0;
});

/** Home's map, its Desk drawer furniture with a compartment, "Top tray". */
async function open(path = `/loc/${IDS.home}?view=map`) {
  const state = ownerScenario();
  const app = await renderApp(path, {
    state,
    setup: (mock) =>
      mock.on('GET', mapPaths.map(':id'), () => {
        const v = mockMapView(state, IDS.home);
        if (!v) throw new Error('Home has a map');
        const cell = { shortCode: null, labelPrinted: false, n: 1, row: 1, col: 1 };
        return {
          ...v,
          nodes: v.nodes.map((n) =>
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
  await waitFor(() => expect(engines.length).toBeGreaterThan(0), { timeout: 10_000 });
  return { ...app, e: engines.at(-1) as FakeEngine };
}
const crumb = () => screen.getByRole('navigation', { name: 'Where you are on the map' });

describe('the camera on what is selected', () => {
  it('flies to furniture and its compartment, and Escape goes back a step at a time', async () => {
    const { user, e } = await open();
    act(() => e.select(desk));
    expect(e.moves).toEqual([`item ${DESK}`]);
    expect(crumb()).toHaveTextContent(/›Office›Desk drawer$/);

    act(() => e.events.onPart(DESK, CELL));
    expect(e.moves.at(-1)).toBe(`item ${DESK} ${CELL}`);
    expect(crumb()).toHaveTextContent(/›Office›Desk drawer›Top tray$/);

    await user.keyboard('{Escape}');
    expect(e.moves.at(-1)).toBe(`item ${DESK}`);
    expect(e.s.selected).toEqual(desk);
    await user.keyboard('{Escape}');
    expect(e.moves.at(-1)).toBe('back to the room');
    expect(e.s).toMatchObject({ selected: null, focused: P.office });
    await user.keyboard('{Escape}');
    expect(e.moves).toEqual([
      `item ${DESK}`,
      `item ${DESK} ${CELL}`,
      `item ${DESK}`,
      'back to the room',
      'floor',
    ]);
  });

  it('goes back by the breadcrumb: the furniture, then the room', async () => {
    const { user, e } = await open();
    act(() => e.select(desk));
    act(() => e.events.onPart(DESK, CELL));
    await user.click(within(crumb()).getByRole('button', { name: 'Desk drawer' }));
    expect(e.moves.at(-1)).toBe(`item ${DESK}`);
    await user.click(within(crumb()).getByRole('button', { name: 'Office' }));
    expect(e.moves.at(-1)).toBe('back to the room');
    expect(e.s.selected).toBeNull();
    // In the room, its name is where you are, not a way back.
    expect(within(crumb()).queryByRole('button', { name: 'Office' })).toBeNull();
    expect(crumb()).toHaveTextContent(/›Office$/);
  });

  it('goes back from a compartment to all of the furniture when the map says so', async () => {
    const { e } = await open();
    act(() => e.select(desk));
    act(() => e.events.onPart(DESK, CELL));
    act(() => e.events.onPart(DESK, null));
    expect(e.moves).toEqual([`item ${DESK}`, `item ${DESK} ${CELL}`, `item ${DESK}`]);
    expect(crumb()).toHaveTextContent(/›Office›Desk drawer$/);
  });

  it('goes back to the room when the card closes', async () => {
    const { user, e } = await open();
    act(() => e.select(desk));
    const card = (await screen.findByRole('heading', { name: 'Desk drawer' })).closest('aside');
    await user.click(within(card as HTMLElement).getByRole('button', { name: 'Close' }));
    expect(e.moves).toEqual([`item ${DESK}`, 'back to the room']);
  });

  it('doesn’t move for a room, in the plan view or while arranging', async () => {
    const { e } = await open();
    act(() => e.select({ type: 'room', id: P.office }));
    act(() => e.select(null));
    act(() => e.setPlanView(true));
    act(() => e.select(desk));
    act(() => e.select(null));
    act(() => e.setPlanView(false));
    act(() => e.setArranging(true));
    act(() => e.select(desk));
    expect(e.moves).toEqual([]);
  });

  it('flies from the room to the place whose page it is', async () => {
    const { e } = await open(`/p/${DESK}?view=map`);
    await waitFor(() => expect(e.moves).toEqual([`room ${P.office} at once`, `item ${DESK}`]));
  });
});
