/**
 * Recovering from a stale tab. After a deploy the old hashed chunks are gone, so a lazy import of
 * one fails while the browser is online. Vite reports it as `vite:preloadError`; this reloads the
 * current URL once, after the service worker has taken the new version (its precached index.html
 * would otherwise reopen the old one). Guarded against loops by a timestamp in sessionStorage
 * (never cleared), and by the update gates (never mid-capture or during uploads). Offline, or when
 * the reload is skipped, the error reaches the usual error UI untouched.
 */
import { updateIsSafe } from './register';

const KEY = 'kept.chunkReload';
const WINDOW_MS = 60_000;
const SW_WAIT_MS = 10_000;

const CHUNK_FAILED =
  /dynamically imported module|Importing a module script failed|error loading dynamically imported|Unable to preload CSS|Loading (CSS )?chunk .* failed/i;

/** Whether `error` is a failed chunk load rather than the module itself throwing. */
export function isChunkLoadError(error: unknown): boolean {
  const message = error instanceof Error ? error.message : typeof error === 'string' ? error : '';
  return CHUNK_FAILED.test(message);
}

let recovering = false;

/**
 * Brings the registered worker up to date and active, so the reload opens the new version. Resolves
 * when it controls the page, when there is nothing to wait for, or when the new worker fails.
 */
async function updateWorker(): Promise<void> {
  const reg = await navigator.serviceWorker?.getRegistration();
  if (!reg) return;
  const sw = navigator.serviceWorker;
  await new Promise<void>((resolve) => {
    const done = () => {
      sw.removeEventListener('controllerchange', done);
      resolve();
    };
    sw.addEventListener('controllerchange', done);
    const watch = (w: ServiceWorker) => {
      const check = () => {
        if (w.state === 'installed') w.postMessage({ type: 'SKIP_WAITING' });
        else if (w.state === 'redundant') done();
        else if (w.state === 'activated') done();
      };
      w.addEventListener('statechange', check);
      check();
    };
    reg
      .update()
      .then(() => {
        const next = reg.waiting ?? reg.installing;
        if (next) watch(next);
        else done();
      })
      .catch(done);
  });
}

/** Reloads once for a chunk-load error; returns whether it did. */
export async function recoverFromChunkError(error: unknown): Promise<boolean> {
  if (recovering || !isChunkLoadError(error) || navigator.onLine === false) return false;
  recovering = true;
  try {
    const last = Number(sessionStorage.getItem(KEY));
    if (last && Date.now() - last < WINDOW_MS) return false;
    if (!(await updateIsSafe())) return false;
    // Written first, so a failure to store it means no reload (never a loop).
    sessionStorage.setItem(KEY, String(Date.now()));
    // The whole update is bounded: reload anyway when it fails or takes too long.
    await Promise.race([updateWorker(), new Promise((r) => setTimeout(r, SW_WAIT_MS))]).catch(
      () => undefined,
    );
    if (!(await updateIsSafe())) return false;
    window.location.reload();
    return true;
  } catch {
    return false;
  } finally {
    // Concurrent failures are dropped while one runs; after a reload the stored timestamp holds.
    recovering = false;
  }
}

/**
 * TanStack Router's lazyRouteComponent reloads at once, the first time a route's import fails,
 * guarded by this sessionStorage key (internal to TanStack, built from the error message). That
 * reload would reopen the old precached app. Setting the key first, synchronously, before the
 * error reaches rendering, leaves the one reload to `recoverFromChunkError`; when that declines,
 * the error UI shows and nothing loops.
 */
function suppressRouterReload(error: unknown): void {
  try {
    sessionStorage.setItem(`tanstack_router_reload:${(error as Error).message}`, '1');
  } catch {}
}

/** Listens for failed chunk loads; the error still reaches its usual handlers. */
export function watchChunkErrors(): void {
  window.addEventListener('vite:preloadError', (e) => {
    const error = (e as Event & { payload?: unknown }).payload;
    if (!isChunkLoadError(error)) return;
    suppressRouterReload(error);
    void recoverFromChunkError(error);
  });
  window.addEventListener('unhandledrejection', (e) => {
    void recoverFromChunkError(e.reason);
  });
}
