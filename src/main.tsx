import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import { WelcomeGate } from './components/welcome/WelcomeGate.tsx';
import './index.css';

createRoot(document.getElementById('root')!).render(<>
    <WelcomeGate>
      <App />
    </WelcomeGate>
    <p className="made-by">✨ Created by Naveen</p>
  </>,
);

// Makes the app installable. Skipped in development so it never serves stale files.
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker
      .register(`${import.meta.env.BASE_URL}sw.js`)
      .catch((err) => console.warn('[CampusLedger] Service worker registration failed:', err));
  });
}
