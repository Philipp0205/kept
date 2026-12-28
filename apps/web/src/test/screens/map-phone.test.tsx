/**
 * The map on a phone (below 768 px, lib/media.ts WIDE): full screen over the page with a way out
 * that keeps the address, one bar with Cancel, Done and More, a tip that can be put away, and the
 * rest of Arrange's tools, the pins and the models in More. A wide map keeps its controls over
 * itself. The 3D engine is a stand-in (jsdom draws no WebGL); a finger's reach to a room's corner
 * is map/engine/reach.test.ts's.
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { act, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { INV_IDS } from '@/api/inventory/mock/fixtures';
import { IDS, ownerScenario } from '@/api/mock/fixtures';
import type { Plan } from '@/map/layout';
import { findHeading, renderApp } from '@/test/app';

type Sel = { type: 'room' | 'item'; id: string };
type State = {
  levelKey: string;
  allFloors: boolean;
  focused: string | null;
  selected: Sel | null;
  planView: boolean;
  arranging: boolean;
  tool: 'move' | 'room';
};
type Events = { onState: (s: State) => void; onHint: (h: string) => void };

const { engines, FakeEngine } = vi.hoisted(() => {
  const engines: FakeEngine[] = [];
  class FakeEngine {
    s: State;
    plan: Plan;
    events: Events;
    calls: string[] = [];
    pins: unknown;
    constructor(opts: { levelKey: string; plan: Plan; events: Events }) {
      this.s = {
        levelKey: opts.levelKey,
        allFloors: false,
        focused: null,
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
    setArranging(on: boolean) {
      this.s = { ...this.s, arranging: on };
      this.events.onState(this.state);
    }
    select(sel: Sel | null) {
      this.s = { ...this.s, selected: sel };
      this.events.onState(this.state);
    }
    setPins(pins: unknown) {
      this.pins = pins;
    }
    focus(id: string) {
      this.s = { ...this.s, focused: id };
      this.events.onState(this.state);
    }
    showAll() {
      this.calls.push('showAll');
    }
    refit() {
      this.calls.push('refit');
    }
    reveal() {
      this.calls.push('reveal');
    }
  }
  return { engines, FakeEngine };
});
type FakeEngine = InstanceType<typeof FakeEngine>;

vi.mock('@/map/engine/engine', () => ({ MapEngine: FakeEngine }));

/** jsdom has no matchMedia, which reads as a phone: a test opts in to a wide window. */
function wide() {
  vi.stubGlobal('matchMedia', (q: string) => ({
    matches: q === '(min-width: 768px)',
    media: q,
    onchange: null,
    addEventListener() {},
    removeEventListener() {},
    dispatchEvent: () => false,
  }));
}

const TIP =
  'Drag a thing to move it. Tap a room, then drag it, or drag its amber corner to resize it.';
const ALL_OF_IT = /^Drag anything to move it\. Drop small things on a counter/;

beforeEach(() => {
  engines.length = 0;
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

/** A rule of map.css, read from disk: vitest hands CSS imports back empty (map-arrange-card.test.tsx). */
function rule(sel: string) {
  const here = dirname(fileURLToPath(import.meta.url));
  const css = readFileSync(join(here, '../../map/map.css'), 'utf8');
  const at = css.indexOf(`\n${sel} {`);
  if (at < 0) throw new Error(`no rule ${sel}`);
  return css.slice(at, css.indexOf('}', at));
}

async function openMap() {
  const app = await renderApp(`/loc/${IDS.home}?view=map`, { state: ownerScenario() });
  await findHeading('Home');
  await waitFor(() => expect(engines.length).toBeGreaterThan(0));
  const stage = await screen.findByRole('region', { name: 'Map of Home' });
  return {
    ...app,
    e: engines.at(-1) as FakeEngine,
    stage,
    map: stage.parentElement as HTMLElement,
  };
}
async function arranging() {
  const app = await openMap();
  await app.user.click(within(app.stage).getByRole('button', { name: 'Arrange' }));
  await waitFor(() => expect(app.e.s.arranging).toBe(true));
  return app;
}

describe('the map on a phone', () => {
  it('opens full screen, and leaves it for the page around it at the same address', async () => {
    const { user, router, stage, map, e } = await openMap();
    expect(map).toHaveClass('kmap-full');
    const { href } = router.state.location;
    const entries = window.history.length;

    await user.click(within(stage).getByRole('button', { name: 'Leave full screen' }));
    expect(map).not.toHaveClass('kmap-full');
    expect(router.state.location.href).toBe(href);
    expect(window.history.length).toBe(entries);
    // The page's own way to List and Grid, and the list below, are there; the same map is too.
    expect(screen.getByRole('radiogroup', { name: 'Layout' })).toBeInTheDocument();
    expect(screen.getByRole('searchbox', { name: 'Find a thing' })).toBeInTheDocument();
    await waitFor(() => expect(e.calls).toEqual(['refit']));
    expect(engines).toHaveLength(1);

    await user.click(within(stage).getByRole('button', { name: 'Full screen' }));
    expect(map).toHaveClass('kmap-full');
  });

  it('is full screen again to arrange, with Cancel as the way out', async () => {
    const { user, stage, map, e } = await openMap();
    await user.click(within(stage).getByRole('button', { name: 'Leave full screen' }));
    await user.click(within(stage).getByRole('button', { name: 'Arrange' }));
    await waitFor(() => expect(map).toHaveClass('kmap-full'));
    expect(within(stage).queryByRole('button', { name: 'Leave full screen' })).toBeNull();
    await user.click(within(stage).getByRole('button', { name: 'Cancel' }));
    await waitFor(() => expect(e.s.arranging).toBe(false));
  });

  it('keeps one bar in Arrange: the other tools are in More', async () => {
    const { user, stage } = await arranging();
    const bar = stage.querySelector('.kmap-bar') as HTMLElement;
    for (const name of ['Cancel', 'Done', 'More'])
      expect(within(bar).getByRole('button', { name })).toBeInTheDocument();
    for (const name of ['Add a floor', 'From a plan'])
      expect(within(stage).queryByRole('button', { name })).toBeNull();
    expect(within(stage).queryByText('Detailed models')).toBeNull();

    await user.click(within(bar).getByRole('button', { name: 'More' }));
    const more = await screen.findByRole('dialog', { name: 'More' });
    expect(within(more).getByRole('button', { name: 'Add a floor' })).toBeEnabled();
    expect(within(more).getByRole('button', { name: 'From a plan' })).toBeInTheDocument();
    expect(within(more).getByText(ALL_OF_IT)).toBeInTheDocument();
    expect(within(more).getByRole('switch', { name: 'Detailed models' })).toBeChecked();
  });

  it('turns pins on and off in More', async () => {
    const { user, stage, e } = await openMap();
    await user.click(within(stage).getByRole('button', { name: 'More' }));
    const more = await screen.findByRole('dialog', { name: 'More' });
    // Not arranging: nothing of Arrange's.
    expect(within(more).queryByRole('button', { name: 'Add a floor' })).toBeNull();
    await user.click(within(more).getByRole('switch', { name: 'Lent out' }));
    await waitFor(() => expect(e.pins).toEqual({ low: true, lent: false, due: true }));
  });

  it('puts the tip away, and still says why a room stopped', async () => {
    const { user, stage, e } = await arranging();
    expect(within(stage).getByText(TIP)).toBeInTheDocument();
    await user.click(within(stage).getByRole('button', { name: 'Dismiss' }));
    expect(within(stage).queryByText(TIP)).toBeNull();
    act(() => e.events.onHint('blocked'));
    expect(within(stage).getByText('Rooms can’t overlap.')).toBeInTheDocument();
    act(() => e.events.onHint('move'));
    expect(within(stage).queryByText('Rooms can’t overlap.')).toBeNull();
    expect(within(stage).queryByText(TIP)).toBeNull();
  });

  it('brings a selected room clear of its card while arranging', async () => {
    const { e, stage } = await arranging();
    act(() => e.select({ type: 'room', id: INV_IDS.place.kitchen }));
    await within(stage).findByRole('heading', { name: 'Kitchen' });
    await waitFor(() => expect(e.calls).toContain('reveal'));
  });

  it('opens where you are at its end, and its steps still go up', async () => {
    // jsdom has no layout: a path wider than its room, so scrolling to its end shows.
    vi.spyOn(Element.prototype, 'scrollWidth', 'get').mockReturnValue(400);
    const { user, e, stage } = await arranging();
    const crumb = within(stage).getByRole('navigation', { name: 'Where you are on the map' });
    crumb.scrollLeft = 0;
    act(() => e.focus(INV_IDS.place.kitchen));
    expect(crumb).toHaveTextContent(/Home.*›Kitchen$/);
    expect(crumb.scrollLeft).toBe(400);
    await user.click(within(crumb).getByRole('button', { name: 'Home' }));
    expect(e.calls).toContain('showAll');
  });

  it.each(['ltr', 'rtl'])('opens where you are at a whole step, no separator (%s)', async (dir) => {
    const { e, stage } = await arranging();
    const crumb = within(stage).getByRole('navigation', { name: 'Where you are on the map' });
    crumb.style.direction = dir;
    // jsdom has no layout: each step 40 px wide and 10 apart, in a view 30 px short of them all.
    const sign = dir === 'rtl' ? -1 : 1;
    const width = () => crumb.children.length * 50 - 10;
    const view = () => width() - 30;
    let left = 0;
    Object.defineProperties(crumb, {
      clientWidth: { get: view },
      scrollWidth: { get: () => width() + (Number.parseFloat(crumb.style.paddingInlineEnd) || 0) },
      scrollLeft: {
        get: () => left,
        // Stops at the content's end, as a browser does.
        set: (to: number) => {
          left = sign * Math.max(0, Math.min(sign * to, crumb.scrollWidth - view()));
        },
      },
    });
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (
      this: Element,
    ) {
      const at = Array.from(crumb.children).indexOf(this);
      if (at < 0)
        return dir === 'rtl' ? new DOMRect(-view(), 0, view()) : new DOMRect(0, 0, view());
      const start = at * 50 - sign * left;
      return new DOMRect(dir === 'rtl' ? -start - 40 : start, 0, 40);
    });
    act(() => e.focus(INV_IDS.place.kitchen));
    // Its end is 30 px on, inside the first step; the separator after it starts at 50, and the
    // step after that at 100.
    expect(crumb.children[1]).toHaveTextContent(/^›$/);
    expect(crumb.scrollLeft).toBe(sign * 100);
    // Scrolling back still reaches the first step.
    crumb.scrollLeft = 0;
    expect(crumb.children[0]?.getBoundingClientRect().left).toBe(dir === 'rtl' ? -40 : 0);
  });

  it('keeps where you are on one line that scrolls, on a phone only', () => {
    const crumb = rule('.kmap-phone .kmap-crumb');
    for (const line of ['flex-wrap: nowrap;', 'white-space: nowrap;', 'overflow-x: auto;'])
      expect(crumb).toContain(line);
    expect(crumb).toContain('min-width: 0;');
    expect(crumb).not.toContain('overflow-wrap');
    // Its steps keep their width, so they scroll instead of being squeezed over each other.
    expect(rule('.kmap-phone .kmap-crumb > *')).toContain('flex: none;');
    // A wide map's still wraps.
    expect(rule('.kmap-crumb')).toContain('flex-wrap: wrap;');
  });

  it('covers the screen under the sheets, inside the safe areas', () => {
    expect(rule('.kmap-full .kmap-stage')).toMatch(/position: fixed;\s+inset: 0;\s+z-index: 40;/);
    expect(rule('.kmap-full .kmap-stack > .kmap-bar')).toContain('env(safe-area-inset-top)');
    expect(rule('.kmap-full .kmap-ctl')).toContain('env(safe-area-inset-bottom)');
    expect(rule(':root:has(.kmap-full)')).toMatch(/overflow: hidden/);
  });
});

describe('the map on a wide window', () => {
  it('keeps its controls over it, in the page', async () => {
    wide();
    const { map, stage } = await arranging();
    expect(map).not.toHaveClass('kmap-phone');
    expect(map).not.toHaveClass('kmap-full');
    for (const name of ['Add a floor', 'From a plan', 'Cancel', 'Done', 'Low stock'])
      expect(within(stage).getByRole('button', { name })).toBeInTheDocument();
    expect(within(stage).getByText(ALL_OF_IT)).toBeInTheDocument();
    expect(within(stage).getByRole('switch', { name: 'Detailed models' })).toBeInTheDocument();
    for (const name of ['More', 'Leave full screen', 'Full screen'])
      expect(within(stage).queryByRole('button', { name })).toBeNull();
  });
});
