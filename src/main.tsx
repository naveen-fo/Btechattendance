import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import { isNative, setupNative } from './lib/native.ts';
import './index.css';

setupNative();

// With the phone browser's "Desktop site" setting on, the installed app gets a very wide page
// and everything looks tiny. Scale it back to phone size.
if (window.matchMedia('(display-mode: standalone) and (pointer: coarse)').matches) {
  const fit = () => {
    const isPhone = Math.min(window.screen.width, window.screen.height) < 600;
    const scale = isPhone ? window.innerWidth / window.screen.width : 1;
    document.documentElement.style.zoom = scale > 1.3 ? String(scale) : '';
  };
  fit();
  window.addEventListener('resize', fit);
}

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
