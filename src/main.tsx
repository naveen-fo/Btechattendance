import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import { setupInstalledBackExit } from './lib/backExit.ts';
import { isNative, setupNative } from './lib/native.ts';
import './index.css';

setupNative();
if (!isNative) setupInstalledBackExit();

// A page restored from the back/forward cache still shows its old sign-in state.
window.addEventListener('pageshow', (e) => {
  if (e.persisted && !isNative) window.location.reload();
});

createRoot(document.getElementById('root')!).render(<>
    <App />
    <p className="made-by">✨ Created by Naveen</p>
  </>,
);

// Makes the app installable. Skipped in development so it never serves stale files.
if (!isNative && import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker
      .register(`${import.meta.env.BASE_URL}sw.js`)
      .catch((err) => console.warn('[CampusLedger] Service worker registration failed:', err));
  });
}
