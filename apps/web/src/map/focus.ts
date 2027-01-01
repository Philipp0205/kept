/**
 * What the 3D map's camera frames, and the way back from it: a piece of furniture when it is
 * selected, a compartment or a drawn box inside it one level further, then back through the
 * furniture, its room and the floor. Pure: no three.js, no DOM (engine/engine.ts moves the camera).
 */
import { baseModel, type MapModelKey, type MapShapeKey, mapModel } from '@kept/shared';
import type { Item, Plan } from './layout';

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
