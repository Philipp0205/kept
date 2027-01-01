/**
 * Taps on a part of the page that scrolls with it: the small 3D map on top of a phone's place pages.
 * It only listens, never captures a pointer or prevents anything, so a finger that starts on it
 * scrolls the page. Pure DOM: no three.js.
 */

/** The furthest a finger moves in a tap, in pixels, and the longest it stays down, in ms. */
export const TAP_SLOP = 8;
export const TAP_MS = 350;

/** Calls `onTap` where one finger (or the main mouse button) went down and up again at once. */
export function watchTaps(el: HTMLElement, onTap: (x: number, y: number) => void): () => void {
  let down: { id: number; x: number; y: number; at: number; scrollY: number } | null = null;
  const far = (e: PointerEvent, from: { x: number; y: number }) =>
    Math.hypot(e.clientX - from.x, e.clientY - from.y) > TAP_SLOP;

  const onDown = (e: PointerEvent) => {
    // A second finger is a pinch.
    down =
      e.isPrimary && e.button === 0
        ? { id: e.pointerId, x: e.clientX, y: e.clientY, at: e.timeStamp, scrollY: window.scrollY }
        : null;
  };
  const onMove = (e: PointerEvent) => {
    if (down?.id === e.pointerId && far(e, down)) down = null;
  };
  // The browser took the finger over, to scroll.
  const onCancel = () => {
    down = null;
  };
  const onUp = (e: PointerEvent) => {
    const from = down;
    down = null;
    if (from?.id !== e.pointerId || far(e, from)) return;
    if (e.timeStamp - from.at > TAP_MS || window.scrollY !== from.scrollY) return;
    onTap(e.clientX, e.clientY);
  };

  el.addEventListener('pointerdown', onDown);
  el.addEventListener('pointermove', onMove);
  el.addEventListener('pointerup', onUp);
  el.addEventListener('pointercancel', onCancel);
  return () => {
    el.removeEventListener('pointerdown', onDown);
    el.removeEventListener('pointermove', onMove);
    el.removeEventListener('pointerup', onUp);
    el.removeEventListener('pointercancel', onCancel);
  };
}
