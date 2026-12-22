import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import { installAutoErrorFinder } from './lib/autoHeal.ts';
import './index.css';

installAutoErrorFinder();

if ('serviceWorker' in navigator) {
  if (import.meta.env.PROD) {
    let reloadedForNewSw = false;
    window.addEventListener('load', () => {
      navigator.serviceWorker
        .register('/sw.js', { updateViaCache: 'none' })
        .then((reg) => {
          reg.update().catch(() => undefined);

          if (reg.waiting) {
            reg.waiting.postMessage({ type: 'SKIP_WAITING' });
          }

          reg.addEventListener('updatefound', () => {
            const installing = reg.installing;
            if (!installing) return;
            installing.addEventListener('statechange', () => {
              if (installing.state === 'installed' && navigator.serviceWorker.controller) {
                installing.postMessage({ type: 'SKIP_WAITING' });
              }
            });
          });
        })
        .catch(() => undefined);

      navigator.serviceWorker.addEventListener('controllerchange', () => {
        if (reloadedForNewSw) return;
        reloadedForNewSw = true;
        window.location.reload();
      });
    });
  } else {
    // Keep dev preview free from stale cached Vite module shells
    navigator.serviceWorker
      .getRegistrations()
      .then((regs) => Promise.all(regs.map((r) => r.unregister())))
      .catch(() => undefined);
  }
}

createRoot(document.getElementById('root')!).render(<App />);
