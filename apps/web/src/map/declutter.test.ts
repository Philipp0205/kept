import { describe, expect, it } from 'vitest';
import {
  declutter,
  LABEL_GAP,
  type LabelBox,
  LABEL_PRIORITY as P,
  type Rect,
  stagger,
} from './declutter';

const VIEW = { w: 400, h: 300 };
const box = (x: number, y: number, priority: number, w = 80, h = 20): LabelBox => ({
  x,
  y,
  w,
  h,
  priority,
});

describe('declutter (map labels never overlap)', () => {
  it('shows labels that are apart', () => {
    expect(declutter([box(10, 10, P.room), box(200, 10, P.room)], VIEW)).toEqual([true, true]);
  });

  it('hides the lower priority of two that overlap: a room name beats contents', () => {
    // "TV unit, 5" written over "Living room": the room's name stays.
    const shown = declutter([box(40, 40, P.contents), box(60, 45, P.room)], VIEW);
    expect(shown).toEqual([false, true]);
  });

  it('keeps the earlier of two of the same priority', () => {
    expect(declutter([box(10, 10, P.contents), box(20, 15, P.contents)], VIEW)).toEqual([
      true,
      false,
    ]);
  });

  it('keeps a small gap between labels that only touch', () => {
    // 10 + 80 = 90; a box at 91 is 1 px away, inside the 3 px gap.
    expect(declutter([box(10, 10, P.room), box(91, 10, P.room)], VIEW)).toEqual([true, false]);
    expect(declutter([box(10, 10, P.room), box(94, 10, P.room)], VIEW)).toEqual([true, true]);
  });

  it('always shows the selected or hovered thing, over rooms and controls', () => {
    const shown = declutter([box(40, 40, P.room), box(50, 45, P.focus)], VIEW, [
      { x: 0, y: 0, w: 400, h: 60 },
    ]);
    expect(shown).toEqual([false, true]);
  });

  it('hides what would sit under a control on the map, or outside it', () => {
    const controls = [{ x: 300, y: 0, w: 100, h: 300 }];
    expect(declutter([box(310, 100, P.room), box(10, 100, P.room)], VIEW, controls)).toEqual([
      false,
      true,
    ]);
    expect(declutter([box(10, -5, P.room), box(10, 290, P.room)], VIEW)).toEqual([false, false]);
  });

  it('never cuts a label: a label is shown whole or not at all', () => {
    const long = box(10, 10, P.room, 500);
    expect(declutter([long], VIEW)).toEqual([false]);
  });

  it('lets contents appear once zooming in makes room', () => {
    const at = (spread: number) =>
      declutter([box(100, 100, P.room), box(100 + spread, 100 + spread, P.contents)], VIEW);
    expect(at(10)).toEqual([true, false]);
    expect(at(90)).toEqual([true, true]);
  });
});

describe('stagger (names of rooms side by side on a phone)', () => {
  const PHONE = { w: 390, h: 600 };
  const H = 38;
  const TOP = 200;
  const FRONT = 330;
  const ABOVE = TOP - LABEL_GAP - H;
  const BELOW = FRONT + LABEL_GAP;
  /** A room's name in the row at TOP, slid in from the map's edge as the engine does. */
  const room = (center: number, w: number) => ({
    ...box(Math.min(Math.max(center - w / 2, 6), PHONE.w - w - 6), TOP, P.room, w, H),
    below: FRONT,
  });
  // Living room, Kitchen, Office, Hallway closet, Bedroom: rooms 72 px wide.
  const five = [room(51, 86), room(123, 66), room(195, 62), room(267, 104), room(339, 74)];

  const apart = (a: Rect, b: Rect) =>
    a.x + a.w + LABEL_GAP <= b.x ||
    b.x + b.w + LABEL_GAP <= a.x ||
    a.y + a.h + LABEL_GAP <= b.y ||
    b.y + b.h + LABEL_GAP <= a.y;
  const expectAllApartInside = (boxes: readonly Rect[]) => {
    boxes.forEach((a, i) => {
      expect(a.x).toBeGreaterThanOrEqual(0);
      expect(a.y).toBeGreaterThanOrEqual(0);
      expect(a.x + a.w).toBeLessThanOrEqual(PHONE.w);
      expect(a.y + a.h).toBeLessThanOrEqual(PHONE.h);
      for (const b of boxes.slice(i + 1)) expect(apart(a, b)).toBe(true);
    });
  };

  it('shows all five names where every other one was hidden', () => {
    expect(declutter(five, PHONE)).toEqual([true, false, true, false, true]);
    const out = stagger(five, PHONE);
    expect(declutter(out, PHONE)).toEqual([true, true, true, true, true]);
    expect(out.map((b) => b.y)).toEqual([TOP, ABOVE, TOP, ABOVE, TOP]);
    expect(out.map((b) => b.x)).toEqual(five.map((b) => b.x));
    expectAllApartInside(out);
  });

  it('goes under the rooms where a control or the map’s edge is above them', () => {
    const bar = [{ x: 0, y: 0, w: 390, h: ABOVE + 10 }];
    const out = stagger(five, PHONE, bar);
    expect(out.map((b) => b.y)).toEqual([TOP, BELOW, TOP, BELOW, TOP]);
    expect(declutter(out, PHONE, bar)).toEqual([true, true, true, true, true]);
    expectAllApartInside(out);

    const high = five.map((b) => ({ ...b, y: 10 }));
    const under = stagger(high, PHONE);
    expect(under.map((b) => b.y)).toEqual([10, BELOW, 10, BELOW, 10]);
    expectAllApartInside(under);
  });

  it('leaves names that fit where they are, and places them first', () => {
    const fit = [room(60, 80), room(195, 80), room(330, 80)];
    expect(stagger(fit, PHONE)).toEqual(fit);
    // The third name already stands above the second: the second goes under its room instead.
    const above = { ...room(123, 66), y: ABOVE };
    const out = stagger([room(51, 86), room(123, 66), above], PHONE);
    expect(out.map((b) => b.y)).toEqual([TOP, BELOW, ABOVE]);
  });

  it('still hides a name with no free row', () => {
    const controls = [
      { x: 0, y: 0, w: 390, h: ABOVE + 10 },
      { x: 0, y: FRONT, w: 390, h: 270 },
    ];
    const out = stagger(five, PHONE, controls);
    expect(out).toEqual(five);
    expect(declutter(out, PHONE, controls)).toEqual([true, false, true, false, true]);
  });

  it('moves only room names that may go under their room', () => {
    const contents = box(60, TOP + 5, P.contents);
    const fixed = box(90, TOP, P.room);
    expect(stagger([room(51, 86), contents, fixed], PHONE)).toEqual([
      room(51, 86),
      contents,
      fixed,
    ]);
  });
});
