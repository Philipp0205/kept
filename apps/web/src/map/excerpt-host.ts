/**
 * The one small 3D map on top of a phone's place pages (excerpt-3d.tsx). Every page mounts its own
 * panel; the engine, its canvas and its scene stay alive between them and move into the next one,
 * so nothing is built again and the camera flies on from what the last page showed.
 *
 * It goes away a moment after the last panel did, for another location, or when the browser takes
 * its WebGL context.
 */
import { MapEngine, type Sel } from './engine/engine';
import type { ExcerptAim } from './focus';
import type { Plan } from './layout';
import { storedQuality } from './quality';

/** How long it outlives its panel: enough for the next page to load. */
export const GRACE_MS = 800;

export type Panel = {
  onTap: (sel: Sel) => void;
  /** It is gone: the browser took its WebGL context. */
  onLost: () => void;
};

type Host = {
  locationId: string;
  el: HTMLElement;
  engine: MapEngine;
  plan: Plan;
  /** What it frames, to leave a camera that is there or on its way alone. */
  aim: string;
  panel: Panel | null;
};

let host: Host | null = null;
let leaving: number | undefined;

export const isHosting = (locationId: string): boolean => host?.locationId === locationId;

function dispose(): void {
  window.clearTimeout(leaving);
  const gone = host;
  host = null;
  gone?.engine.dispose();
  gone?.el.remove();
}

/** The labels are placed in the canvas's own pixels: it is never mirrored (M9). */
const LABELS =
  'pointer-events-none absolute inset-0 overflow-hidden [&>*]:absolute [&>*]:start-0 [&>*]:top-0 [&>*]:whitespace-nowrap [&>*]:rounded-md [&>*]:border [&>*]:border-line [&>*]:bg-surface/90 [&>*]:px-1.5 [&>*]:py-0.5 [&>*]:font-semibold [&>*]:text-[11.5px] [&>*]:text-ink';

function build(slot: HTMLElement, locationId: string, plan: Plan, aim: ExcerptAim): Host {
  const el = document.createElement('div');
  el.dir = 'ltr';
  el.className = 'absolute inset-0 select-none';
  const canvas = document.createElement('canvas');
  // No touch-action: a finger on it scrolls the page.
  canvas.className = 'block size-full';
  const labels = document.createElement('div');
  labels.className = LABELS;
  const tip = document.createElement('div');
  tip.hidden = true;
  el.append(canvas, labels, tip);
  slot.append(el);
  try {
    const engine = new MapEngine({
      stage: el,
      canvas,
      labels,
      tip,
      plan,
      quality: storedQuality(),
      levelKey: aim.levelKey,
      compact: true,
      info: {
        countIn: () => null,
        flags: () => [],
        preview: () => [],
        insideCount: () => 0,
        // Only the hover tip and the plan view have words, and it has neither.
        text: {
          onIt: () => '',
          more: () => '',
          inside: () => '',
          openFloor: '',
          changeFloor: '',
          sep: '',
        },
      },
      events: {
        onState: () => {},
        onChange: () => {},
        onDrawRoom: () => {},
        onHint: () => {},
        onTap: (sel) => host?.panel?.onTap(sel),
      },
    });
    const made: Host = { locationId, el, engine, plan, aim: '', panel: null };
    canvas.addEventListener('webglcontextlost', () => {
      // Its own disposal loses the context too.
      if (host !== made) return;
      dispose();
      made.panel?.onLost();
    });
    return made;
  } catch (e) {
    el.remove();
    throw e;
  }
}

/** Moves the camera to what the page is about; from the last page's view when `animate`. */
function aimAt(engine: MapEngine, { levelKey, roomId, target }: ExcerptAim, animate: boolean) {
  if (target) engine.focusItem(target.itemId, target.partId ?? null, animate);
  else if (roomId) engine.drill(roomId, animate);
  else {
    if (engine.state.focused) engine.up();
    if (engine.state.levelKey !== levelKey) engine.setLevel(levelKey, false);
    engine.refit(animate);
  }
  engine.setPart(target?.itemId ?? null, target?.partId ?? null);
}

/** Shows a page's plan and what it is about, if the map is this location's. */
export function show(locationId: string, plan: Plan, aim: ExcerptAim, animate = true): void {
  if (host?.locationId !== locationId) return;
  const key = JSON.stringify(aim);
  if (host.plan === plan && host.aim === key) return;
  if (host.plan !== plan) host.engine.setPlan(plan);
  host.plan = plan;
  host.aim = key;
  aimAt(host.engine, aim, animate);
}

/**
 * Puts the map into a page's panel, built if it isn't there yet (throws where WebGL can't start).
 * Returns the way out of it.
 */
export function attach(
  slot: HTMLElement,
  locationId: string,
  plan: Plan,
  aim: ExcerptAim,
  panel: Panel,
): () => void {
  window.clearTimeout(leaving);
  if (host && host.locationId !== locationId) dispose();
  if (host) {
    slot.append(host.el);
    host.engine.wake();
  } else {
    host = build(slot, locationId, plan, aim);
    show(locationId, plan, aim, false);
  }
  host.panel = panel;
  return () => {
    // The next page's panel may have it already.
    if (host?.panel !== panel) return;
    host.panel = null;
    leaving = window.setTimeout(dispose, GRACE_MS);
  };
}
