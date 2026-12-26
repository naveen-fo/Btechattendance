import { App } from '@capacitor/app';
import { Browser } from '@capacitor/browser';
import { Capacitor } from '@capacitor/core';
import { nativeBack } from './backExit.ts';
import { supabase } from './supabase.ts';

/** True inside the Android app, false on the website. */
export const isNative = Capacitor.isNativePlatform();

// Must also be listed under Supabase: Authentication > URL Configuration > Redirect URLs.
const APP_REDIRECT = 'com.naveen.attendance://login';

/** Google blocks sign in inside app web views, so it opens in the phone's browser. */
export async function nativeGoogleSignIn() {
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: 'google',
    options: { redirectTo: APP_REDIRECT, skipBrowserRedirect: true },
  });
  if (data?.url) await Browser.open({ url: data.url });
  return error;
}

async function finishSignIn(url: string) {
  if (!url.startsWith(APP_REDIRECT)) return;
  const parsed = new URL(url);
  const hash = new URLSearchParams(parsed.hash.slice(1));
  const code = parsed.searchParams.get('code');
  const access_token = hash.get('access_token');
  const refresh_token = hash.get('refresh_token');
  const { error } = code
    ? await supabase.auth.exchangeCodeForSession(code)
    : access_token && refresh_token
      ? await supabase.auth.setSession({ access_token, refresh_token })
      : { error: new Error(hash.get('error_description') ?? 'Sign in was cancelled.') };
  if (error) console.warn('Sign in failed:', error.message);
  await Browser.close().catch(() => {});
}

export function setupNative() {
  if (!isNative) return;
  document.documentElement.classList.add('native');
  App.addListener('appUrlOpen', ({ url }) => void finishSignIn(url));
  // Back steps through the app's screens; on the first one it takes two presses to leave.
  App.addListener('backButton', ({ canGoBack }) => nativeBack(canGoBack, () => void App.exitApp()));
}
