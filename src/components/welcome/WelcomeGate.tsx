import { useState, type ReactNode } from 'react';
import { WelcomeView } from './WelcomeView.tsx';

const KEY = 'welcome-seen';

/** Shows the welcome page once each time the app is opened. */
export function WelcomeGate({ children }: { children: ReactNode }) {
  const [seen, setSeen] = useState(() => {
    try {
      return sessionStorage.getItem(KEY) === '1';
    } catch {
      return false;
    }
  });

  if (seen) return <>{children}</>;

  return (
    <WelcomeView
      onStart={() => {
        try {
          sessionStorage.setItem(KEY, '1');
        } catch {
          // Storage can be blocked; the page still continues.
        }
        window.scrollTo(0, 0);
        setSeen(true);
      }}
    />
  );
}
