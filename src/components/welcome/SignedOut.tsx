import { useEffect, useState, type ReactNode } from 'react';
import { WelcomeView } from './WelcomeView.tsx';

/** Welcome page first; the Login button opens the login page. Back returns to the welcome page. */
export function SignedOut({ children }: { children: ReactNode }) {
  const [login, setLogin] = useState(() => Boolean(window.history.state?.login));

  useEffect(() => {
    const onPop = (e: PopStateEvent) => setLogin(Boolean(e.state?.login));
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  if (!login) {
    return (
      <WelcomeView
        onLogin={() => {
          window.history.pushState({ login: true }, '');
          window.scrollTo(0, 0);
          setLogin(true);
        }}
      />
    );
  }

  return (
    <main className="wl wl-page">
      <div className="wl-in">
        <button type="button" className="wl-back" onClick={() => window.history.back()}>
          ← Back
        </button>
        <div className="wl-login">{children}</div>
      </div>
    </main>
  );
}
