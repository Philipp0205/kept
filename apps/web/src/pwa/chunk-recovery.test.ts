import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { isChunkLoadError, recoverFromChunkError, watchChunkErrors } from './chunk-recovery';
import { addUpdateGate } from './register';

const chunk = new TypeError('Failed to fetch dynamically imported module: /assets/x.js');
const reload = vi.fn();
let online = true;

function setServiceWorker(sw: unknown) {
  Object.defineProperty(navigator, 'serviceWorker', { value: sw, configurable: true });
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(1_000_000);
  sessionStorage.clear();
  reload.mockClear();
  online = true;
  vi.spyOn(navigator, 'onLine', 'get').mockImplementation(() => online);
  vi.stubGlobal('location', { ...window.location, reload });
  setServiceWorker(undefined);
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('isChunkLoadError', () => {
  it.each([
    'Failed to fetch dynamically imported module: /a.js',
    'Importing a module script failed.',
    'error loading dynamically imported module: /a.js',
    'Unable to preload CSS for /assets/a.css',
    'Loading chunk 12 failed.',
  ])('knows %s', (m) => expect(isChunkLoadError(new Error(m))).toBe(true));

  it('ignores other errors', () => {
    expect(isChunkLoadError(new Error('x is not a function'))).toBe(false);
    expect(isChunkLoadError(undefined)).toBe(false);
  });
});

describe('watchChunkErrors', () => {
  it('sets the router reload key synchronously, for online and offline chunk errors', () => {
    watchChunkErrors();
    const key = `tanstack_router_reload:${chunk.message}`;
    for (const o of [true, false]) {
      online = o;
      sessionStorage.removeItem(key);
      const event = Object.assign(new Event('vite:preloadError', { cancelable: true }), {
        payload: chunk,
      });
      window.dispatchEvent(event);
      expect(sessionStorage.getItem(key)).toBe('1');
      expect(event.defaultPrevented).toBe(false);
    }
  });

  it('leaves unrelated errors alone', () => {
    watchChunkErrors();
    const boom = new Error('boom');
    window.dispatchEvent(Object.assign(new Event('vite:preloadError'), { payload: boom }));
    expect(sessionStorage.getItem('tanstack_router_reload:boom')).toBeNull();
  });

  it('does not throw when sessionStorage throws', () => {
    watchChunkErrors();
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('denied');
    });
    expect(() =>
      window.dispatchEvent(Object.assign(new Event('vite:preloadError'), { payload: chunk })),
    ).not.toThrow();
  });
});

describe('recoverFromChunkError', () => {
  it('reloads once on a chunk error, not again for repeats', async () => {
    await expect(recoverFromChunkError(chunk)).resolves.toBe(true);
    await expect(recoverFromChunkError(chunk)).resolves.toBe(false);
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('runs once for concurrent failures', async () => {
    await Promise.all([recoverFromChunkError(chunk), recoverFromChunkError(chunk)]);
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('does not reload again within the window, but does after it', async () => {
    await recoverFromChunkError(chunk);
    vi.setSystemTime(1_000_000 + 30_000);
    await recoverFromChunkError(chunk);
    expect(reload).toHaveBeenCalledTimes(1);
    vi.setSystemTime(1_000_000 + 61_000);
    await recoverFromChunkError(chunk);
    expect(reload).toHaveBeenCalledTimes(2);
  });

  it('ignores unrelated errors', async () => {
    await expect(recoverFromChunkError(new Error('boom'))).resolves.toBe(false);
    expect(reload).not.toHaveBeenCalled();
  });

  it('does not reload offline', async () => {
    online = false;
    await expect(recoverFromChunkError(chunk)).resolves.toBe(false);
    expect(reload).not.toHaveBeenCalled();
  });

  it('does not reload when sessionStorage throws', async () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('denied');
    });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('denied');
    });
    await expect(recoverFromChunkError(chunk)).resolves.toBe(false);
    expect(reload).not.toHaveBeenCalled();
  });

  it('does not reload while an update gate says no', async () => {
    const remove = addUpdateGate(() => false);
    await expect(recoverFromChunkError(chunk)).resolves.toBe(false);
    remove();
    expect(reload).not.toHaveBeenCalled();
  });

  it('activates a waiting worker before reloading', async () => {
    const events: string[] = [];
    const listeners: Record<string, () => void> = {};
    const waiting = {
      state: 'installed',
      postMessage: vi.fn((m: unknown) => {
        events.push(`post ${JSON.stringify(m)}`);
        queueMicrotask(() => listeners.controllerchange?.());
      }),
      addEventListener: vi.fn(),
    };
    const reg = {
      waiting,
      installing: null,
      update: vi.fn(async () => {
        events.push('update');
      }),
    };
    setServiceWorker({
      getRegistration: async () => reg,
      addEventListener: (n: string, fn: () => void) => {
        listeners[n] = fn;
      },
      removeEventListener: vi.fn(),
    });
    reload.mockImplementation(() => events.push('reload'));
    await expect(recoverFromChunkError(chunk)).resolves.toBe(true);
    expect(events).toEqual(['update', 'post {"type":"SKIP_WAITING"}', 'reload']);
  });

  it('reloads at once when the installing worker turns redundant', async () => {
    let onState: () => void = () => undefined;
    const installing = {
      state: 'installing',
      postMessage: vi.fn(),
      addEventListener: (_: string, fn: () => void) => {
        onState = fn;
      },
    };
    const reg = { waiting: null, installing, update: vi.fn(async () => undefined) };
    setServiceWorker({
      getRegistration: async () => reg,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    });
    const done = recoverFromChunkError(chunk);
    await vi.advanceTimersByTimeAsync(0);
    installing.state = 'redundant';
    onState();
    await expect(done).resolves.toBe(true);
    expect(installing.postMessage).not.toHaveBeenCalled();
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('reloads after the timeout when the registration never answers', async () => {
    setServiceWorker({ getRegistration: () => new Promise(() => undefined) });
    const done = recoverFromChunkError(chunk);
    await vi.advanceTimersByTimeAsync(10_000);
    await expect(done).resolves.toBe(true);
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('reloads after the timeout when the worker never activates', async () => {
    const reg = {
      waiting: { state: 'installed', postMessage: vi.fn(), addEventListener: vi.fn() },
      update: vi.fn(async () => undefined),
    };
    setServiceWorker({
      getRegistration: async () => reg,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    });
    const done = recoverFromChunkError(chunk);
    await vi.advanceTimersByTimeAsync(10_000);
    await expect(done).resolves.toBe(true);
    expect(reload).toHaveBeenCalledTimes(1);
  });
});
