import { describe, expect, it } from 'vitest';
import { type Corner, cornerNear, TOUCH_REACH } from './reach';

// Resizing a room with a finger: the amber corner's target in canvas pixels.

const corner = (id: string, x: number, y: number, more: Partial<Corner> = {}): Corner => ({
  id,
  x,
  y,
  side: 200,
  selected: false,
  ...more,
});

describe('the corner a finger is on', () => {
  it('is a 44 px target', () => {
    const c = [corner('hall', 100, 100)];
    expect(TOUCH_REACH * 2).toBe(44);
    expect(cornerNear({ x: 122, y: 100 }, c, null)).toBe('hall');
    expect(cornerNear({ x: 123, y: 100 }, c, null)).toBeNull();
    expect(cornerNear({ x: 80, y: 95 }, c, { type: 'room', roomId: 'hall' })).toBe('hall');
  });

  it('is the nearest of two', () => {
    const c = [corner('hall', 100, 100), corner('study', 130, 100)];
    expect(cornerNear({ x: 112, y: 100 }, c, null)).toBe('hall');
    expect(cornerNear({ x: 118, y: 100 }, c, null)).toBe('study');
  });

  it('leaves most of a small room to be tapped and moved', () => {
    const c = [corner('closet', 100, 100, { side: 30 })];
    const on = { type: 'room', roomId: 'closet' } as const;
    expect(cornerNear({ x: 91, y: 100 }, c, on)).toBe('closet');
    expect(cornerNear({ x: 89, y: 100 }, c, on)).toBeNull();
    // From outside the room, the whole target.
    expect(cornerNear({ x: 120, y: 100 }, c, null)).toBe('closet');
  });

  it('gives way to a thing under the finger, except in the selected room', () => {
    const on = { type: 'item', roomId: 'hall' } as const;
    const at = { x: 90, y: 100 };
    expect(cornerNear(at, [corner('hall', 100, 100)], on)).toBeNull();
    expect(cornerNear(at, [corner('hall', 100, 100, { selected: true })], on)).toBe('hall');
  });
});
