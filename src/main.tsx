import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import { installAutoErrorFinder } from './lib/autoHeal.ts';
import './index.css';

installAutoErrorFinder();

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => undefined);
  });
}

createRoot(document.getElementById('root')!).render(<App />);
