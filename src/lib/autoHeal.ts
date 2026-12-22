// Client-side Auto Error Finder & Safe Auto-Recovery

const IGNORED_PATTERNS = [
  /ResizeObserver loop/i,
  /WebSocket/i,
  /Script error\.?$/i,
  /AbortError/i,
];

let installed = false;
let reportedCount = 0;

function shouldIgnore(message: string): boolean {
  return IGNORED_PATTERNS.some((p) => p.test(message));
}

function sendErrorReport(kind: string, message: string) {
  if (reportedCount >= 8) return; // cap per session to avoid flooding server
  reportedCount += 1;
  try {
    fetch('/api/health/report', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        kind,
        message: message.slice(0, 300),
        path: window.location.pathname,
      }),
      keepalive: true,
    }).catch(() => undefined);
  } catch {
    // never throw from error reporter
  }
}

async function tryRecoverChunkError(): Promise<void> {
  const key = 'pc_chunk_healed';
  try {
    if (window.sessionStorage.getItem(key) === '1') return;
    window.sessionStorage.setItem(key, '1');
    if ('caches' in window) {
      const names = await caches.keys();
      await Promise.all(names.map((n) => caches.delete(n)));
    }
    if ('serviceWorker' in navigator) {
      const regs = await navigator.serviceWorker.getRegistrations();
      await Promise.all(regs.map((r) => r.update().catch(() => undefined)));
    }
    window.location.reload();
  } catch {
    // ignore recovery failure
  }
}

export function installAutoErrorFinder() {
  if (installed || typeof window === 'undefined') return;
  installed = true;

  // Reset chunk-heal guard once page renders cleanly
  window.setTimeout(() => {
    try {
      window.sessionStorage.removeItem('pc_chunk_healed');
    } catch {
      // ignore
    }
  }, 6000);

  window.addEventListener('error', (event) => {
    const msg = event.message || String(event.error || 'Unknown error');
    if (shouldIgnore(msg)) return;
    sendErrorReport('runtime_error', msg);
    if (/Loading chunk|Failed to fetch dynamically imported module|Importing a module script failed/i.test(msg)) {
      void tryRecoverChunkError();
    }
  });

  window.addEventListener('unhandledrejection', (event) => {
    const reason = event.reason instanceof Error ? event.reason.message : String(event.reason || '');
    if (!reason || shouldIgnore(reason)) return;
    sendErrorReport('unhandled_rejection', reason);
    if (/Loading chunk|Failed to fetch dynamically imported module/i.test(reason)) {
      void tryRecoverChunkError();
    }
  });
}

/**
 * Resilient fetch with automatic retry & exponential backoff for transient 5xx/network hiccups.
 */
export async function resilientFetch(
  input: string,
  init?: RequestInit,
  retries = 2
): Promise<Response> {
  let lastErr: unknown;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const res = await fetch(input, init);
      if (res.status >= 500 && res.status <= 504 && attempt < retries) {
        await new Promise((r) => window.setTimeout(r, 250 * (attempt + 1)));
        continue;
      }
      return res;
    } catch (err) {
      lastErr = err;
      if (err instanceof DOMException && err.name === 'AbortError') throw err;
      if (attempt < retries) {
        await new Promise((r) => window.setTimeout(r, 250 * (attempt + 1)));
        continue;
      }
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error('Network connection interrupted.');
}
