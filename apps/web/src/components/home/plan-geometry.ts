/**
 * The floor plan's geometry (floor-plan.tsx), over the location map's answer: which floors have
 * rooms, which of those rooms somebody arranged, and how a floor fits its drawing. Whole
 * centimetres in, as the layout stores them; a room nobody arranged never gets a position.
 */
import type { MapLevelView, MapRoomLayout, MapRoomView, MapView } from '@/api/map/types';

export type ArrangedRoom = MapRoomView & { layout: MapRoomLayout };
export type PlanFloor = {
  id: string | null;
  name: string | null;
  arranged: ArrangedRoom[];
  /** On this floor, but not on its plan yet. */
  unarranged: MapRoomView[];
};
export type PlanRect = { x: number; z: number; w: number; d: number };

export const isArranged = (room: MapRoomView): room is ArrangedRoom => room.layout !== null;

/** The floors that have rooms, in the map's order. */
export function floorsOf(view: Pick<MapView, 'levels' | 'rooms'>): PlanFloor[] {
  return view.levels.flatMap(({ id, name }: MapLevelView) => {
    const rooms = view.rooms.filter((r) => r.levelId === id);
    if (rooms.length === 0) return [];
    return [
      {
        id,
        name,
        arranged: rooms.filter(isArranged),
        unarranged: rooms.filter((r) => !isArranged(r)),
      },
    ];
  });
}

/** The rectangle around all of these; null around none. */
export function boundsOf(rects: readonly PlanRect[]): PlanRect | null {
  if (rects.length === 0) return null;
  const x = Math.min(...rects.map((r) => r.x));
  const z = Math.min(...rects.map((r) => r.z));
  return {
    x,
    z,
    w: Math.max(...rects.map((r) => r.x + r.w)) - x,
    d: Math.max(...rects.map((r) => r.z + r.d)) - z,
  };
}

/** The bounds with a little room for the outer walls: this share of the longer side, all round. */
const PADDING = 0.02;
export function frameOf(bounds: PlanRect): PlanRect {
  const pad = Math.max(bounds.w, bounds.d) * PADDING;
  return {
    x: bounds.x - pad,
    z: bounds.z - pad,
    w: bounds.w + 2 * pad,
    d: bounds.d + 2 * pad,
  };
}

/** A room with what is next to it: this share of its longer side all round, and nothing past the
 * floor's own frame. */
const AROUND_ROOM = 0.2;
export function roomFrameOf(room: PlanRect, floor: PlanRect): PlanRect {
  const pad = Math.max(room.w, room.d) * AROUND_ROOM;
  const x = Math.max(floor.x, room.x - pad);
  const z = Math.max(floor.z, room.z - pad);
  return {
    x,
    z,
    w: Math.min(floor.x + floor.w, room.x + room.w + pad) - x,
    d: Math.min(floor.z + floor.d, room.z + room.d + pad) - z,
  };
}

export const sameRect = (a: PlanRect, b: PlanRect) =>
  a.x === b.x && a.z === b.z && a.w === b.w && a.d === b.d;

export const overlaps = (a: PlanRect, b: PlanRect) =>
  a.x < b.x + b.w && b.x < a.x + a.w && a.z < b.z + b.d && b.z < a.z + a.d;

/** Whether a room is in the frame, all but this share of each side: enough to write its name. */
const CUT_OFF = 0.02;
export function fitsIn(frame: PlanRect, room: PlanRect): boolean {
  const w = Math.min(frame.x + frame.w, room.x + room.w) - Math.max(frame.x, room.x);
  const d = Math.min(frame.z + frame.d, room.z + room.d) - Math.max(frame.z, room.z);
  return w >= room.w * (1 - CUT_OFF) && d >= room.d * (1 - CUT_OFF);
}

/** The rectangle `t` of the way from one to another, 0 to 1. */
export function between(from: PlanRect, to: PlanRect, t: number): PlanRect {
  const at = (a: number, b: number) => a + (b - a) * t;
  return {
    x: at(from.x, to.x),
    z: at(from.z, to.z),
    w: at(from.w, to.w),
    d: at(from.d, to.d),
  };
}

/** Where something in a room (`it`, from the room's own corner) is on the floor, kept inside the
 * room's walls. */
export function rectInRoom(room: PlanRect, it: PlanRect): PlanRect {
  const w = Math.min(it.w, room.w);
  const d = Math.min(it.d, room.d);
  return {
    x: room.x + Math.min(Math.max(0, it.x), room.w - w),
    z: room.z + Math.min(Math.max(0, it.z), room.d - d),
    w,
    d,
  };
}

/** Where a room is in the frame, in percent of the frame's own sides. */
export function placeIn(frame: PlanRect, room: PlanRect): PlanRect {
  return {
    x: ((room.x - frame.x) / frame.w) * 100,
    z: ((room.z - frame.z) / frame.d) * 100,
    w: (room.w / frame.w) * 100,
    d: (room.d / frame.d) * 100,
  };
}
