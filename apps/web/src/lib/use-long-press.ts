/**
 * A long press (touch or mouse) on an element: spread `props` on it, and style it while `pressing`.
 *
 *   const { props, pressing } = useLongPress(() => select(id), { enabled: canEdit });
 *
 * Moving (more than a finger drifts while holding), letting go or leaving first cancels it, so a
 * scroll, a tap and a drag stay what they were. While enabled, a touch never opens the browser's
 * own long-press menu here; a mouse's right-click still does. Once it fires, the rest of that press
 * is swallowed: the click on release (a row is a link), the context menu, a drag and a text
 * selection. That is done on the window, because the callback may take the pressed element off the
 * page (a Grid's tile gives way to a row) or move another one under the pointer.
 */
import {
  type DragEvent,
  type MouseEvent,
  type PointerEvent,
  useEffect,
  useRef,
  useState,
} from 'react';

export type LongPressOptions = {
  /** How long to hold, in ms. */
  delay?: number;
  /** How far the pointer may drift, in px, before it's a scroll or a drag. */
  moveThreshold?: number;
  enabled?: boolean;
};

/** A touch's click comes a little after its release; later than this, there was none. */
const CLICK_GRACE = 500;

type Press = {
  timer: ReturnType<typeof setTimeout>;
  pointerId: number;
  touch: boolean;
  x: number;
  y: number;
};

export function useLongPress(
  onLongPress: () => void,
  { delay = 450, moveThreshold = 16, enabled = true }: LongPressOptions = {},
) {
  const [pressing, setPressing] = useState(false);
  /** The press waiting to become a long one. */
  const pending = useRef<Press | null>(null);
  /** Whether the last pointer down here was a touch: not every browser's contextmenu event says. */
  const lastTouch = useRef(false);

  const cancel = () => {
    if (!pending.current) return;
    clearTimeout(pending.current.timer);
    pending.current = null;
    setPressing(false);
  };
  useEffect(
    () => () => {
      if (pending.current) clearTimeout(pending.current.timer);
      pending.current = null;
    },
    [],
  );

  const cancelOwn = (e: PointerEvent) => {
    if (e.pointerId === pending.current?.pointerId) cancel();
  };

  const props = {
    onPointerDown: (e: PointerEvent) => {
      lastTouch.current = e.pointerType === 'touch';
      // Ctrl-click is a Mac's right-click.
      if (!enabled || !e.isPrimary || e.button !== 0 || e.ctrlKey) return;
      cancel();
      const { pointerId } = e;
      const timer = setTimeout(() => {
        pending.current = null;
        swallowRest(pointerId, () => setPressing(false));
        vibrate();
        onLongPress();
      }, delay);
      pending.current = {
        timer,
        pointerId,
        touch: e.pointerType === 'touch',
        x: e.clientX,
        y: e.clientY,
      };
      setPressing(true);
    },
    onPointerMove: (e: PointerEvent) => {
      const p = pending.current;
      if (p && Math.hypot(e.clientX - p.x, e.clientY - p.y) > moveThreshold) cancelOwn(e);
    },
    onPointerUp: cancelOwn,
    onPointerCancel: cancelOwn,
    // A mouse let go outside the element never tells it so.
    onPointerLeave: cancelOwn,
    onContextMenu: (e: MouseEvent) => {
      if (pending.current || (enabled && lastTouch.current)) e.preventDefault();
    },
    onDragStartCapture: (e: DragEvent) => {
      if (!pending.current) return;
      // Holding still is how a touch screen starts a drag, and it may do so before `delay` is up:
      // there the hold is ours. A mouse drags by moving, so its drag wins.
      if (pending.current.touch) {
        e.preventDefault();
        e.stopPropagation();
      } else cancel();
    },
  };

  return { props, pressing };
}

/** Keeps what's left of a press that has fired, up to the click after its release, from the page. */
function swallowRest(pointerId: number, onRelease: () => void) {
  let grace: ReturnType<typeof setTimeout> | undefined;
  const swallow = (e: Event) => {
    e.preventDefault();
    e.stopPropagation();
  };
  const onClick = (e: globalThis.MouseEvent) => {
    // The keyboard's click (Enter on a link) has no click count, and isn't this press's.
    if (e.detail === 0) return;
    swallow(e);
    end();
  };
  const onUp = (e: globalThis.PointerEvent) => {
    if (e.pointerId !== pointerId) return;
    onRelease();
    clearTimeout(grace);
    grace = setTimeout(end, CLICK_GRACE);
  };
  const onDown = (e: globalThis.PointerEvent) => {
    if (e.isPrimary) end();
  };
  const end = () => {
    clearTimeout(grace);
    window.removeEventListener('click', onClick, true);
    for (const type of ['contextmenu', 'dragstart', 'selectstart'])
      window.removeEventListener(type, swallow, true);
    window.removeEventListener('pointerup', onUp, true);
    window.removeEventListener('pointercancel', onUp, true);
    window.removeEventListener('pointerdown', onDown, true);
    onRelease();
  };
  window.addEventListener('click', onClick, true);
  for (const type of ['contextmenu', 'dragstart', 'selectstart'])
    window.addEventListener(type, swallow, true);
  window.addEventListener('pointerup', onUp, true);
  window.addEventListener('pointercancel', onUp, true);
  window.addEventListener('pointerdown', onDown, true);
}

/** A light tap in the hand, where the device has one to give. */
function vibrate() {
  try {
    if (typeof navigator.vibrate === 'function') navigator.vibrate(10);
  } catch {
    // Blocked by the browser: the press still counts.
  }
}
