/** On the welcome page the app closes only when back is pressed twice. */
const HINT_MS = 2000;

let hint: HTMLElement | null = null;
let timer = 0;

function hideHint() {
  window.clearTimeout(timer);
  hint?.remove();
  hint = null;
}

function showHint(onTimeout?: () => void) {
  hideHint();
  hint = document.createElement('div');
  hint.className = 'exit-hint';
  hint.setAttribute('role', 'status');
  hint.textContent = 'Press back again to exit';
  document.body.appendChild(hint);
  timer = window.setTimeout(() => {
    hideHint();
    onTimeout?.();
  }, HINT_MS);
}

/** Android app: history entries without state are the first page. */
export function nativeBack(canGoBack: boolean, exit: () => void) {
  if (canGoBack && window.history.state) window.history.back();
  else if (hint) exit();
  else showHint();
}

/**
 * Installed website: the browser closes the app itself, so keep one spare history
 * entry above the first page. It is added on a tap because browsers skip entries
 * added without one.
 */
export function setupInstalledBackExit() {
  if (!window.matchMedia('(display-mode: standalone)').matches) return;
  const arm = () => {
    if (!window.history.state) window.history.pushState({ guard: true }, '');
  };
  window.addEventListener('click', arm, true);
  window.addEventListener('popstate', (e) => {
    if (e.state) hideHint();
    else showHint(arm);
  });
}
