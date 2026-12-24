import { useEffect, useState, type ReactNode } from 'react';
import { WelcomeView } from './WelcomeView.tsx';

const KEY = 'welcome-seen';

/** Call before or after signing in so the welcome page shows again. */
export function showWelcomeAgain() {
  try {
    sessionStorage.removeItem(KEY);
  } catch {
    // Storage can be blocked.
  }
  window.dispatchEvent(new Event('show-welcome'));
}

/**
 * Shows the welcome page over the app. The app keeps loading underneath, and the
 * phone's back button returns here instead of closing the app.
 */
export function WelcomeGate({ children }: { children: ReactNode }) {
  const [seen, setSeen] = useState(() => {
    try {
      return sessionStorage.getItem(KEY) === '1';
    } catch {
      return false;
    }
  });

  useEffect(() => {
    // After a reload, rebuild the history entry that lets Back reach the welcome page.
    if (seen && !window.history.state?.app) window.history.pushState({ app: true }, '');
    const onPop = (e: PopStateEvent) => setSeen(Boolean(e.state?.app));
    const onShow = () => setSeen(false);
    window.addEventListener('popstate', onPop);
    window.addEventListener('show-welcome', onShow);
    return () => {
      window.removeEventListener('popstate', onPop);
      window.removeEventListener('show-welcome', onShow);
    };
    // Runs once; later changes are handled by the listeners.
  }, []);

  return (
    <>
      <div inert={!seen}>{children}</div>
      {!seen && (
        <WelcomeView
          onStart={() => {
            try {
              sessionStorage.setItem(KEY, '1');
            } catch {
              // Storage can be blocked; the page still continues.
            }
            if (!window.history.state?.app) window.history.pushState({ app: true }, '');
            setSeen(true);
          }}
        />
      )}
    </>
  );
}
