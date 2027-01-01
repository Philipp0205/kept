/**
 * What the 3D map's camera frames, and the way back from it: a piece of furniture when it is
 * selected, a compartment or a drawn box inside it one level further, then back through the
 * furniture, its room and the floor. Pure: no three.js, no DOM (engine/engine.ts moves the camera).
 */
import { baseModel, type MapModelKey, type MapShapeKey, mapModel } from '@kept/shared';
import type { MapThingView } from '@/api/map/types';
import type { Item, Plan } from './layout';
import type { ScopeAt } from './scope';

type Selected = { type: 'room' | 'item'; id: string } | null;

/** An item the camera frames, or one of its compartments. */
export type FocusTarget = { kind: 'item'; itemId: string; partId?: string };

const target = (it: Item, partId: string | null | undefined): FocusTarget => {
  const has = !!partId && it.compartments?.some((c) => c.id === partId);
  return has ? { kind: 'item', itemId: it.id, partId } : { kind: 'item', itemId: it.id };
};

/**
 * What to frame for what is selected, or null for a room or nothing. `part` is the picked
 * compartment; `inner` a thing opened inside the card: itself when the map draws it, else what
 * holds it (`innerPart`, the compartment it is in, or a rack's own place for it; else the
 * furniture).
 */
export function focusFor(
  plan: Pick<Plan, 'items'>,
  selected: Selected,
  part: string | null,
  inner: string | null,
  innerPart: string | null = null,
): FocusTarget | null {
  const drawn = inner ? plan.items.find((i) => i.id === inner) : undefined;
  if (drawn) return target(drawn, null);
  const it = selected?.type === 'item' ? plan.items.find((i) => i.id === selected.id) : undefined;
  if (!it) return null;
  if (!inner) return target(it, part);
  // A rack's gear is a compartment of its front under its own id (#373).
  return target(it, it.rack ? inner : innerPart);
}

/**
 * Whether a tap on an item goes on to its compartments: only once the camera is on it. The first
 * tap, from across the room or from a box opened inside it, goes to the item as a whole. Where the
 * camera frames nothing (the plan view) the selected item counts.
 */
export const tapsInside = (
  s: { focusedItem: string | null; selected: Selected },
  itemId: string,
): boolean => (s.focusedItem ?? (s.selected?.type === 'item' ? s.selected.id : null)) === itemId;

/** The room left around furniture the camera frames, as a share of its size. */
const ITEM_PAD = 1.3;
/** The same around a compartment or a box, which then fills 55%: enough to see what is beside it. */
const PART_PAD = 1.8;

/** A storage box (a crate, a basket), or a container standing on something; not furniture. */
const isBox = (it: Pick<Item, 'model' | 'on' | 'isContainer'>): boolean => {
  const m = mapModel(it.model);
  return (m.kind === 'storage' && m.small === true) || (it.isContainer && it.on !== null);
};

/** How much wider than the framed item, or its compartment `partId`, the camera's view is. */
export const framePad = (
  it: Pick<Item, 'model' | 'on' | 'isContainer'>,
  partId: string | null,
): number => (partId || isBox(it) ? PART_PAD : ITEM_PAD);

/** What the small 3D map on a phone's page frames: a floor, a room on it, or something in there. */
export type ExcerptAim = { levelKey: string; roomId: string | null; target: FocusTarget | null };

/** The drawn thing that a thing or box is or is in, however deep, and the compartment of it. */
function drawnHolder(
  plan: Pick<Plan, 'items'>,
  things: readonly MapThingView[],
  id: string,
): { it: Item; part: string | null } | null {
  let inside: MapThingView | undefined;
  let at = id;
  for (let i = 0; i < 50; i++) {
    const here = at;
    const it = plan.items.find((x) => x.id === here);
    // As in focusFor, a rack's gear is a compartment under its own id.
    if (it) return { it, part: (it.rack ? inside?.id : inside?.compartmentId) ?? null };
    inside = things.find((x) => x.id === here);
    if (!inside) return null;
    at = inside.parentId;
  }
  return null;
}

/**
 * What a page's small 3D map frames. `at` is where its place is on the map and `path` the place
 * and what it is in (none on the location's own page, which shows a floor); `locate` is a thing or
 * box the page was opened to show, framed instead when it is in the same room.
 */
export function excerptAim(
  plan: Pick<Plan, 'items'>,
  things: readonly MapThingView[],
  at: Exclude<ScopeAt, { at: 'off' }>,
  path: readonly string[] = [],
  locate?: string,
): ExcerptAim {
  if (at.at === 'floor') return { levelKey: at.levelKey, roomId: null, target: null };
  const room = { levelKey: at.levelKey, roomId: at.roomId };
  const held = locate ? drawnHolder(plan, things, locate) : null;
  if (held?.it.roomId === at.roomId) {
    const target = focusFor(plan, { type: 'item', id: held.it.id }, held.part, null);
    return { ...room, target };
  }
  const id = at.at === 'node' ? at.nodeId : at.at === 'inside' ? at.holderId : null;
  const it = id ? plan.items.find((x) => x.id === id) : undefined;
  const part = it?.compartments?.find((c) => path.includes(c.id))?.id ?? null;
  return { ...room, target: focusFor(plan, it ? { type: 'item', id: it.id } : null, part, null) };
}

/** Where the map is, for the next step back. */
export type FocusState = {
  /** The room the map is in. */
  focused: string | null;
  selected: Selected;
  part: string | null;
  inner: string | null;
  /** The card is open in full. */
  detail?: boolean;
};

/**
 * One step back: out of the compartment or box (`inside`), the full card back to its strip
 * (`detail`), the card closed and so back to the room (`selection`), out of the room to the floor
 * (`room`); null on the floor.
 */
export type UpStep = 'inside' | 'detail' | 'selection' | 'room';

export function upStep(s: FocusState): UpStep | null {
  if (s.part || s.inner) return 'inside';
  if (s.detail) return 'detail';
  if (s.selected) return 'selection';
  return s.focused ? 'room' : null;
}

/** Things with a clear front; furniture and storage all have one. */
const FRONTED: ReadonlySet<MapModelKey> = new Set([
  'ac_unit',
  'aquarium',
  'boombox',
  'camera',
  'clock',
  'coffee_machine',
  'console',
  'dishwasher',
  'floor_speaker',
  'fridge',
  'guitar',
  'laptop',
  'microwave',
  'monitor',
  'nas',
  'network_switch',
  'oven',
  'patch_panel',
  'pc_tower',
  'picture',
  'printer',
  'soundbar',
  'speaker',
  'tv',
  'ups',
  'wall_guitar',
  'wall_tv',
  'washer',
  'water_purifier',
  'webcam',
]);

/** Whether a shape is best seen from its front (a shelf, a fridge), not a plant or a lamp. */
export const hasFront = (model: MapShapeKey): boolean =>
  mapModel(model).kind !== 'thing' || FRONTED.has(baseModel(model));

/**
 * The turn that looks straight at a thing's front. The engine turns a thing by −rot about y, so
 * its front (+z) points to (sin −rot, cos −rot), and the camera stands at (sin az, cos az) from
 * what it looks at: the same angle.
 */
export const frontAz = (rot: number): number => (rot ? -(rot * Math.PI) / 180 : 0);
