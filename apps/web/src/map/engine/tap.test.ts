/** A tap on the small 3D map opens what is under it; a finger that scrolls the page never does. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TAP_MS, TAP_SLOP, watchTaps } from './tap';

const el = document.createElement('div');
const onTap = vi.fn();
let stop: () => void;

beforeEach(() => {
  onTap.mockClear();
  stop = watchTaps(el, onTap);
});
afterEach(() => {
  stop();
  vi.unstubAllGlobals();
});

/** An event at a point and a time; false when something prevented it. */
function fire(type: string, x: number, y: number, at = 0, init: PointerEventInit = {}): boolean {
  const e = new PointerEvent(type, {
    clientX: x,
    clientY: y,
    pointerId: 1,
    isPrimary: true,
    cancelable: true,
    ...init,
  });
  Object.defineProperty(e, 'timeStamp', { value: at });
  return el.dispatchEvent(e);
}

describe('watchTaps', () => {
  it('is a tap where a finger goes down and up, a little off', () => {
    fire('pointerdown', 50, 60);
    fire('pointermove', 50, 60 + TAP_SLOP);
    fire('pointerup', 50, 60 + TAP_SLOP, TAP_MS);
    expect(onTap.mock.calls).toEqual([[50, 60 + TAP_SLOP]]);
  });

  it('isn’t one once the finger has moved on, even if it comes back', () => {
    fire('pointerdown', 50, 60);
    fire('pointermove', 50, 60 + TAP_SLOP + 1);
    fire('pointermove', 50, 60);
    fire('pointerup', 50, 60, 100);
    fire('pointerdown', 50, 60);
    fire('pointerup', 50, 60 + TAP_SLOP + 1, 100);
    expect(onTap).not.toHaveBeenCalled();
  });

  it('isn’t one when the browser takes the finger to scroll', () => {
    fire('pointerdown', 50, 60);
    fire('pointercancel', 50, 62, 40);
    fire('pointerup', 50, 62, 50);
    expect(onTap).not.toHaveBeenCalled();
  });

  it('isn’t one when the page scrolled under it', () => {
    vi.stubGlobal('scrollY', 100);
    fire('pointerdown', 50, 60);
    vi.stubGlobal('scrollY', 104);
    fire('pointerup', 50, 60, 50);
    expect(onTap).not.toHaveBeenCalled();
  });

  it('isn’t one when held, with a second finger or with another button', () => {
    fire('pointerdown', 50, 60);
    fire('pointerup', 50, 60, TAP_MS + 1);
    fire('pointerdown', 50, 60);
    fire('pointerdown', 90, 60, 10, { pointerId: 2, isPrimary: false });
    fire('pointerup', 90, 60, 20, { pointerId: 2, isPrimary: false });
    fire('pointerup', 50, 60, 30);
    fire('pointerdown', 50, 60, 0, { button: 2 });
    fire('pointerup', 50, 60, 10, { button: 2 });
    expect(onTap).not.toHaveBeenCalled();
  });

  it('leaves every event to the page, and stops listening', () => {
    expect(fire('pointerdown', 50, 60)).toBe(true);
    expect(fire('pointermove', 50, 90)).toBe(true);
    expect(fire('pointerup', 50, 90)).toBe(true);
    stop();
    fire('pointerdown', 50, 60);
    fire('pointerup', 50, 60, 10);
    expect(onTap).not.toHaveBeenCalled();
  });
});
