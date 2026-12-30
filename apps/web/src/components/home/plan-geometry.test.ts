/** The floor plan's geometry: its floors, what is arranged on them, and how a floor fits. */
import { describe, expect, it } from 'vitest';
import type { MapRoomView } from '@/api/map/types';
import {
  boundsOf,
  fitsIn,
  floorsOf,
  frameOf,
  isArranged,
  placeIn,
  rectInRoom,
  roomFrameOf,
} from './plan-geometry';

const room = (
  id: string,
  levelId: string | null,
  at?: [x: number, z: number, w: number, d: number],
): MapRoomView => ({
  id,
  name: id,
  shortCode: null,
  levelId,
  kindKey: 'room',
  layout: at ? { x: at[0], z: at[1], w: at[2], d: at[3], kind: 'room', surface: 'wood' } : null,
});

describe('isArranged', () => {
  it('is a room with a layout, at the origin too', () => {
    expect(isArranged(room('office', null, [0, 0, 300, 400]))).toBe(true);
    expect(isArranged(room('office', null))).toBe(false);
  });
});

describe('floorsOf', () => {
  it('keeps the map’s order, splits arranged from not, and leaves out a floor with no rooms', () => {
    const floors = floorsOf({
      levels: [
        { id: null, name: null },
        { id: 'ground', name: 'Ground floor' },
        { id: 'attic', name: 'Attic' },
      ],
      rooms: [
        room('kitchen', 'ground', [0, 0, 300, 300]),
        room('shed', null),
        room('hall', 'ground'),
      ],
    });
    expect(
      floors.map((f) => [f.id, f.name, f.arranged.map((r) => r.id), f.unarranged.map((r) => r.id)]),
    ).toEqual([
      [null, null, [], ['shed']],
      ['ground', 'Ground floor', ['kitchen'], ['hall']],
    ]);
  });
});

describe('boundsOf', () => {
  it('is the rectangle around every room, negative positions included', () => {
    expect(
      boundsOf([
        { x: -200, z: 100, w: 300, d: 200 },
        { x: 100, z: -50, w: 400, d: 250 },
      ]),
    ).toEqual({ x: -200, z: -50, w: 700, d: 350 });
  });

  it('is nothing around no rooms', () => {
    expect(boundsOf([])).toBeNull();
  });
});

describe('rectInRoom', () => {
  const kitchen = { x: 300, z: 100, w: 400, d: 200 };

  it('counts from the room’s corner', () => {
    expect(rectInRoom(kitchen, { x: 20, z: 50, w: 100, d: 60 })).toEqual({
      x: 320,
      z: 150,
      w: 100,
      d: 60,
    });
  });

  it('stays inside the walls, and no larger than the room', () => {
    expect(rectInRoom(kitchen, { x: 390, z: -10, w: 100, d: 60 })).toEqual({
      x: 600,
      z: 100,
      w: 100,
      d: 60,
    });
    expect(rectInRoom(kitchen, { x: 50, z: 50, w: 900, d: 900 })).toEqual(kitchen);
  });
});

describe('a room close up', () => {
  const floor = { x: -20, z: -20, w: 1040, d: 1040 };

  it('has a fifth of its longer side around it', () => {
    expect(roomFrameOf({ x: 300, z: 400, w: 200, d: 100 }, floor)).toEqual({
      x: 260,
      z: 360,
      w: 280,
      d: 180,
    });
  });

  it('goes no further than the floor', () => {
    expect(roomFrameOf({ x: 0, z: 600, w: 500, d: 400 }, floor)).toEqual({
      x: -20,
      z: 500,
      w: 620,
      d: 520,
    });
  });
});

describe('fitsIn', () => {
  const frame = { x: 0, z: 0, w: 500, d: 400 };

  it.each([
    ['inside', { x: 100, z: 100, w: 200, d: 200 }, true],
    ['the frame itself', frame, true],
    ['a hair past the edge', { x: 302, z: 0, w: 200, d: 200 }, true],
    ['cut at the side', { x: 400, z: 0, w: 200, d: 200 }, false],
    ['cut at the top', { x: 0, z: -50, w: 200, d: 200 }, false],
    ['larger than the frame', { x: -100, z: 0, w: 700, d: 400 }, false],
    ['outside', { x: 600, z: 500, w: 200, d: 200 }, false],
  ])('%s', (_, rect, fits) => {
    expect(fitsIn(frame, rect)).toBe(fits);
  });
});

describe('fitting a floor', () => {
  it('pads every side by the same length', () => {
    expect(frameOf({ x: 0, z: 100, w: 1000, d: 500 })).toEqual({ x: -20, z: 80, w: 1040, d: 540 });
  });

  it('places a room in percent of the frame', () => {
    expect(
      placeIn({ x: -100, z: -100, w: 1000, d: 500 }, { x: 0, z: 150, w: 500, d: 100 }),
    ).toEqual({ x: 10, z: 50, w: 50, d: 20 });
  });
});
