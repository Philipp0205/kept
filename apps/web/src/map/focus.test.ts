import { turnOffset } from '@kept/shared';
import { describe, expect, it } from 'vitest';
import type { MapCompartment } from '@/api/map/types';
import { type FocusState, focusFor, frontAz, hasFront, upStep } from './focus';
import type { Item } from './layout';

// What the 3D map's camera frames for what is selected, and the steps back out of it.

const item = (id: string, over: Partial<Item> = {}): Item => ({
  id,
  subject: 'place',
  roomId: 'room',
  name: id,
  shortCode: null,
  model: 'bookcase',
  x: 1,
  z: 1,
  rot: 0,
  on: null,
  parentId: 'room',
  isContainer: false,
  quantity: 1,
  auto: false,
  ...over,
});
const cell = (id: string, row: number): MapCompartment => ({
  id,
  name: id,
  shortCode: null,
  labelPrinted: false,
  n: row,
  row,
  col: 1,
  rows: 1,
  cols: 1,
});

const plan = {
  items: [
    item('shelf', { compartments: [cell('top', 1), cell('bottom', 2)] }),
    item('box', { model: 'box', on: 'shelf', parentId: 'shelf' }),
    item('rack', {
      model: 'rack_24u',
      rack: { units: 24, numbering: 'bottom', mount: 'floor', gear: [] },
      compartments: [cell('switch', 1)],
    }),
  ],
};
const shelf = { type: 'item', id: 'shelf' } as const;

describe('focusFor', () => {
  it('frames the selected furniture', () => {
    expect(focusFor(plan, shelf, null, null)).toEqual({ kind: 'item', itemId: 'shelf' });
  });

  it('frames the picked compartment of it', () => {
    expect(focusFor(plan, shelf, 'bottom', null)).toEqual({
      kind: 'item',
      itemId: 'shelf',
      partId: 'bottom',
    });
  });

  it('frames the furniture when it has no such compartment', () => {
    expect(focusFor(plan, shelf, 'gone', null)).toEqual({ kind: 'item', itemId: 'shelf' });
  });

  it('frames a box inside that is drawn on the map', () => {
    expect(focusFor(plan, shelf, null, 'box')).toEqual({ kind: 'item', itemId: 'box' });
  });

  it('frames what holds a box that isn’t drawn: the furniture, or its compartment', () => {
    expect(focusFor(plan, shelf, null, 'hidden')).toEqual({ kind: 'item', itemId: 'shelf' });
    expect(focusFor(plan, shelf, null, 'hidden', 'top')).toEqual({
      kind: 'item',
      itemId: 'shelf',
      partId: 'top',
    });
  });

  it('frames a rack’s gear where it is mounted', () => {
    expect(focusFor(plan, { type: 'item', id: 'rack' }, null, 'switch')).toEqual({
      kind: 'item',
      itemId: 'rack',
      partId: 'switch',
    });
  });

  it('frames nothing for a room, no selection or an item that is gone', () => {
    expect(focusFor(plan, { type: 'room', id: 'room' }, null, null)).toBeNull();
    expect(focusFor(plan, { type: 'room', id: 'room' }, null, 'hidden')).toBeNull();
    expect(focusFor(plan, null, null, null)).toBeNull();
    expect(focusFor(plan, { type: 'item', id: 'gone' }, null, null)).toBeNull();
  });
});

describe('upStep', () => {
  /** What the map does for each step, until it is on the floor. */
  const walk = (from: FocusState) => {
    const steps: string[] = [];
    let s = from;
    for (let step = upStep(s); step && steps.length < 9; step = upStep(s)) {
      steps.push(step);
      if (step === 'inside') s = { ...s, part: null, inner: null };
      else if (step === 'detail') s = { ...s, detail: false };
      else if (step === 'selection') s = { ...s, selected: null };
      else s = { ...s, focused: null };
    }
    return steps;
  };
  const at: FocusState = { focused: 'room', selected: shelf, part: null, inner: null };

  it('goes from a compartment to the furniture, the room, the floor', () => {
    expect(walk({ ...at, part: 'top' })).toEqual(['inside', 'selection', 'room']);
  });

  it('goes from a box to the furniture, the room, the floor', () => {
    expect(walk({ ...at, inner: 'box' })).toEqual(['inside', 'selection', 'room']);
  });

  it('leaves a rack’s gear in one step, picked as a compartment and opened as a thing', () => {
    expect(walk({ ...at, part: 'switch', inner: 'switch' })).toEqual([
      'inside',
      'selection',
      'room',
    ]);
  });

  it('closes the full card to its strip before leaving the furniture', () => {
    expect(walk({ ...at, inner: 'box', detail: true })).toEqual([
      'inside',
      'detail',
      'selection',
      'room',
    ]);
  });

  it('stays on the floor', () => {
    expect(upStep({ focused: null, selected: null, part: null, inner: null })).toBeNull();
  });
});

describe('hasFront', () => {
  it('is true for furniture, storage and appliances, whatever their size', () => {
    for (const m of ['sofa', 'wardrobe', 'bookcase_60x28x106_3', 'box'] as const)
      expect(hasFront(m), m).toBe(true);
    for (const m of ['fridge', 'washer', 'dishwasher', 'oven', 'microwave', 'tv'] as const)
      expect(hasFront(m), m).toBe(true);
    expect(hasFront('monitor')).toBe(true);
  });

  it('is false for plants, lamps and round things', () => {
    for (const m of ['plant', 'tall_plant', 'succulent', 'lamp', 'table_lamp'] as const)
      expect(hasFront(m), m).toBe(false);
    for (const m of ['water_tank', 'smart_speaker', 'item'] as const)
      expect(hasFront(m), m).toBe(false);
  });
});

describe('frontAz', () => {
  it.each([0, 90, 180, 270])('stands the camera straight in front of a thing turned %i', (rot) => {
    const az = frontAz(rot);
    // The camera stands at (sin az, cos az); the thing's front points the way +z is turned.
    const front = turnOffset(0, 1, rot);
    expect(Math.sin(az)).toBeCloseTo(front.x);
    expect(Math.cos(az)).toBeCloseTo(front.z);
  });
});
