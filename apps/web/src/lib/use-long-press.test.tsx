/** useLongPress: what fires it, what cancels it, and what it keeps from the page afterwards. */
import { act, cleanup, createEvent, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { type LongPressOptions, useLongPress } from './use-long-press';

const onLongPress = vi.fn();
const onClick = vi.fn();
const onDragStart = vi.fn();

function Row(options: LongPressOptions) {
  const { props, pressing } = useLongPress(onLongPress, options);
  return (
    <div {...props} data-testid="row" data-pressing={pressing}>
      <button type="button" draggable onClick={onClick} onDragStart={onDragStart}>
        Drill
      </button>
    </div>
  );
}

const target = () => screen.getByRole('button', { name: 'Drill' });
const at = { pointerId: 1, isPrimary: true, button: 0, clientX: 50, clientY: 50 };
const down = (init = {}) =>
  fireEvent.pointerDown(target(), { ...at, pointerType: 'touch', ...init });
const wait = (ms: number) => act(() => vi.advanceTimersByTime(ms));
/** A pointer's click has a count; the keyboard's has none. */
const click = (detail = 1) => fireEvent.click(target(), { detail });

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  cleanup();
  vi.runOnlyPendingTimers();
  vi.useRealTimers();
  vi.clearAllMocks();
  Reflect.deleteProperty(navigator, 'vibrate');
});

describe('firing', () => {
  it('fires once after 450 ms, and says it is pressing until the release', () => {
    render(<Row />);
    down();
    expect(screen.getByTestId('row')).toHaveAttribute('data-pressing', 'true');
    wait(449);
    expect(onLongPress).not.toHaveBeenCalled();
    wait(1);
    expect(onLongPress).toHaveBeenCalledTimes(1);
    fireEvent.pointerUp(target(), at);
    expect(screen.getByTestId('row')).toHaveAttribute('data-pressing', 'false');
    wait(2000);
    expect(onLongPress).toHaveBeenCalledTimes(1);
  });

  it('vibrates where the device can, and still fires where that throws', () => {
    const vibrate = vi.fn(() => {
      throw new Error('blocked');
    });
    Object.defineProperty(navigator, 'vibrate', { value: vibrate, configurable: true });
    render(<Row />);
    down();
    wait(450);
    expect(vibrate).toHaveBeenCalledExactlyOnceWith(10);
    expect(onLongPress).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["a mouse's second button", { button: 2, pointerType: 'mouse' }],
    ["a Mac's Ctrl-click", { ctrlKey: true, pointerType: 'mouse' }],
  ])('not for %s, whose menu still opens', (_, init) => {
    render(<Row />);
    down(init);
    expect(fireEvent.contextMenu(target())).toBe(true);
    wait(1000);
    expect(onLongPress).not.toHaveBeenCalled();
  });

  it('not for a second finger', () => {
    render(<Row />);
    down({ isPrimary: false, pointerId: 2 });
    expect(fireEvent.contextMenu(target())).toBe(false);
    wait(1000);
    expect(onLongPress).not.toHaveBeenCalled();
  });

  it('not when disabled, and the menu opens', () => {
    render(<Row enabled={false} />);
    down();
    expect(fireEvent.contextMenu(target())).toBe(true);
    wait(1000);
    expect(onLongPress).not.toHaveBeenCalled();
  });
});

describe('cancelling', () => {
  it('a tap does not fire, and its click passes', () => {
    render(<Row />);
    down();
    wait(100);
    fireEvent.pointerUp(target(), at);
    click();
    wait(1000);
    expect(onLongPress).not.toHaveBeenCalled();
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it('moving more than 16 px cancels; drifting less does not', () => {
    render(<Row />);
    down();
    fireEvent.pointerMove(target(), { ...at, clientY: 67 });
    wait(1000);
    expect(onLongPress).not.toHaveBeenCalled();
    fireEvent.pointerUp(target(), at);

    down();
    fireEvent.pointerMove(target(), { ...at, clientY: 65 });
    wait(450);
    expect(onLongPress).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['pointercancel', () => fireEvent.pointerCancel(target(), at)],
    ['leaving the element', () => fireEvent.pointerLeave(screen.getByTestId('row'), at)],
    ['unmounting', () => cleanup()],
  ])('%s cancels', (_, happens) => {
    render(<Row />);
    down();
    happens();
    wait(1000);
    expect(onLongPress).not.toHaveBeenCalled();
  });

  it("a mouse's drag wins over the press", () => {
    render(<Row />);
    down({ pointerType: 'mouse' });
    expect(fireEvent.dragStart(target())).toBe(true);
    expect(onDragStart).toHaveBeenCalledTimes(1);
    wait(1000);
    expect(onLongPress).not.toHaveBeenCalled();
  });

  it("a touch screen's own long-press drag does not", () => {
    render(<Row />);
    down();
    wait(400);
    expect(fireEvent.dragStart(target())).toBe(false);
    wait(50);
    expect(onDragStart).not.toHaveBeenCalled();
    expect(onLongPress).toHaveBeenCalledTimes(1);
  });
});

describe('the rest of a long press', () => {
  it('swallows the click after it, and only that one', () => {
    render(<Row />);
    down();
    wait(450);
    fireEvent.pointerUp(target(), at);
    const event = createEvent.click(target(), { detail: 1 });
    fireEvent(target(), event);
    expect(event.defaultPrevented).toBe(true);
    expect(onClick).not.toHaveBeenCalled();
    click();
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it('swallows it even when the pressed element is gone', () => {
    const { rerender } = render(<Row key="tile" />);
    down();
    wait(450);
    rerender(<Row key="row" />);
    fireEvent.pointerUp(target(), at);
    click();
    expect(onClick).not.toHaveBeenCalled();
  });

  it("leaves the keyboard's click, the next press's and a late one alone", () => {
    render(<Row />);
    down();
    wait(450);
    click(0);
    expect(onClick).toHaveBeenCalledTimes(1);
    fireEvent.pointerUp(target(), at);
    down();
    fireEvent.pointerUp(target(), at);
    click();
    expect(onClick).toHaveBeenCalledTimes(2);

    down();
    wait(450);
    fireEvent.pointerUp(target(), at);
    wait(500);
    click();
    expect(onClick).toHaveBeenCalledTimes(3);
  });

  it("keeps a touch's context menu away even with no press pending, not the mouse's", () => {
    render(<Row />);
    down();
    fireEvent.pointerCancel(target(), at);
    expect(fireEvent.contextMenu(target())).toBe(false);
    down({ button: 2, pointerType: 'mouse' });
    expect(fireEvent.contextMenu(target())).toBe(true);
  });

  it('keeps the context menu and a drag away during the press, not after it', () => {
    render(<Row />);
    expect(fireEvent.contextMenu(target())).toBe(true);
    down({ pointerType: 'mouse' });
    expect(fireEvent.contextMenu(target())).toBe(false);
    wait(450);
    expect(fireEvent.contextMenu(target())).toBe(false);
    expect(fireEvent.dragStart(target())).toBe(false);
    expect(onDragStart).not.toHaveBeenCalled();
    fireEvent.pointerUp(target(), at);
    click();
    expect(fireEvent.contextMenu(target())).toBe(true);
    expect(fireEvent.dragStart(target())).toBe(true);
  });
});
