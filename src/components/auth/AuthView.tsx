import type { User } from '@supabase/supabase-js';
import { AlertCircle, Eye, EyeOff, Loader2 } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { supabase } from '../../lib/supabase.ts';

interface AuthViewProps {
  onSuccess: (user: User) => void;
}

export function AuthView({ onSuccess }: AuthViewProps) {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [fullName, setFullName] = useState('');
  const [rollNumber, setRollNumber] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [passwordOpen, setPasswordOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  const [googleEnabled, setGoogleEnabled] = useState(false);

  // Show the Google button only once the provider is switched on in Supabase.
  useEffect(() => {
    fetch(`${import.meta.env.VITE_SUPABASE_URL}/auth/v1/settings`, {
      headers: { apikey: import.meta.env.VITE_SUPABASE_ANON_KEY as string },
    })
      .then((res) => res.json())
      .then((settings) => setGoogleEnabled(Boolean(settings?.external?.google)))
      .catch((err) => console.warn('[Attendance] Could not read sign-in providers:', err));
  }, []);

  const handleGoogle = async () => {
    setError(null);
    try {
      sessionStorage.removeItem('welcome-seen'); // show the welcome page after returning
    } catch {
      // Storage can be blocked.
    }
    const { error: oauthError } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: `${window.location.origin}${import.meta.env.BASE_URL}` },
    });
    if (oauthError) setError(oauthError.message);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfo(null);

    if (!email.trim() || !password) {
      setError('Please enter your email and password.');
      return;
    }

    if (mode === 'register' && password.length < 6) {
      setError('Password must be at least 6 characters.');
      return;
    }

    setLoading(true);
    try {
      if (mode === 'login') {
        const { data, error: signInError } = await supabase.auth.signInWithPassword({
          email: email.trim().toLowerCase(),
          password,
        });
        if (signInError) {
          console.error('[CampusLedger Auth] Sign-in failed:', signInError);
          throw signInError;
        }
        if (!data.session?.user) {
          throw new Error('Sign-in succeeded, but no session was returned. Please try again.');
        }
        console.info('[CampusLedger Auth] Sign-in succeeded for:', data.session.user.id);
        onSuccess(data.session.user);
      } else {
        const { data, error: signUpError } = await supabase.auth.signUp({
          email: email.trim().toLowerCase(),
          password,
          options: {
            data: {
              full_name: fullName.trim() || email.split('@')[0],
              roll_number: rollNumber.trim().toUpperCase() || null,
            },
          },
        });
        if (signUpError) {
          console.error('[CampusLedger Auth] Registration failed:', signUpError);
          throw signUpError;
        }
        if (data.session?.user) {
          console.info('[CampusLedger Auth] Registered and signed in:', data.session.user.id);
          onSuccess(data.session.user);
        } else {
          setInfo(
            'Account created. Check your email inbox to confirm your address, then sign in here.',
          );
          setMode('login');
        }
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Authentication failed. Please try again.';
      setError(msg);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="grid min-h-screen grid-cols-1 lg:grid-cols-12">
      {/* Left Institutional Panel (desktop) */}
      <div className="hidden flex-col justify-between auth-hero px-12 py-12 text-white lg:col-span-5 lg:flex">
        <div>
          <span className="font-display text-lg font-bold tracking-tight text-white">
            Attendance
          </span>
          <h1 className="mt-12 max-w-md text-4xl font-bold leading-tight tracking-tight text-white">
            Semester attendance for B.Tech departments.
          </h1>
          <p className="mt-4 max-w-md text-base leading-relaxed text-slate-300">
            Configure each semester timetable once across Monday to Friday. Every scheduled period
            defaults to Present up to today in your college timezone, excludes declared holidays,
            and keeps each student&apos;s record private.
          </p>
        </div>

        <img src={`${import.meta.env.BASE_URL}img/hero.svg`} alt="" width={640} height={380} className="my-6 h-auto w-full max-w-md" />

        <dl className="grid grid-cols-1 gap-6 border-t border-slate-800 pt-8">
          <div>
            <dt className="text-sm font-semibold text-white">Automatic present tracking</dt>
            <dd className="mt-1 text-sm text-slate-400">
              Students mark individual subjects or an entire day absent only when they miss class.
            </dd>
          </div>
          <div>
            <dt className="text-sm font-semibold text-white">Percentages that skip holidays</dt>
            <dd className="mt-1 text-sm text-slate-400">
              Declared holidays are locked automatically and removed from total conducted classes.
            </dd>
          </div>
          <div>
            <dt className="text-sm font-semibold text-white">A separate timetable per class</dt>
            <dd className="mt-1 text-sm text-slate-400">
              Branch, academic year, semester, and section updates reach matching students right
              away.
            </dd>
          </div>
        </dl>
      </div>

      {/* Right Auth Form */}
      <div className={`flex items-center justify-center bg-[#F7F8FA] px-4 py-10 sm:px-8 ${passwordOpen ? 'max-lg:pb-[55vh]' : ''} lg:col-span-7`}>
        <div className="w-full max-w-md">
          <div className="mb-8 text-center lg:hidden">
            <img src={`${import.meta.env.BASE_URL}img/hero.svg`} alt="" width={640} height={380} className="mb-4 h-auto w-full" />
            <span className="font-display text-lg font-bold tracking-tight text-slate-900">
              Attendance
            </span>
            <p className="mt-1 text-sm text-slate-500">
              B.Tech Student Attendance Management System
            </p>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-6 sm:p-8">
            <div className="mb-6">
              <h2 className="text-xl font-bold tracking-tight text-slate-900">
                {mode === 'login' ? 'Sign in to your account' : 'Create student account'}
              </h2>
              <p className="mt-1 text-sm text-slate-500">
                {mode === 'login'
                  ? 'Access your timetable, daily attendance, and reports.'
                  : 'Register with your college email to track semester attendance.'}
              </p>
            </div>

            {error && (
              <div
                role="alert"
                className="mb-4 flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-700" />
                <span>{error}</span>
              </div>
            )}

            {info && (
              <div
                role="status"
                className="mb-4 rounded-lg border border-blue-200 bg-blue-50 px-3 py-2 text-sm text-blue-900"
              >
                {info}
              </div>
            )}

            {googleEnabled && (
              <>
                <button
                  type="button"
                  onClick={handleGoogle}
                  className="btn-3d-light mb-4 inline-flex min-h-[46px] w-full items-center justify-center gap-3 rounded-lg border border-slate-200 bg-white px-4 text-sm font-semibold text-slate-800"
                >
                  <span aria-hidden="true" className="text-lg font-bold text-[#4285F4]">G</span>
                  Continue with Google
                </button>
                <p className="mb-4 text-center text-xs text-slate-400">or use email</p>
              </>
            )}

            <form
              onSubmit={handleSubmit}
              // Lift the tapped box above the phone keyboard, after the keyboard has opened.
              onFocus={(e) => {
                const field = e.target;
                if (field instanceof HTMLInputElement) {
                  window.setTimeout(() => field.scrollIntoView({ behavior: 'smooth', block: 'start' }), 350);
                }
              }}
              className="space-y-4 [&_input]:scroll-mt-24"
            >
              {mode === 'register' && (
                <>
                  <div>
                    <label htmlFor="full-name" className="block text-sm font-medium text-slate-700">
                      Full name
                    </label>
                    <input
                      id="full-name"
                      type="text"
                      required
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder="e.g. Aarav Reddy"
                      className="mt-1 block min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#1D4ED8] focus:ring-2 focus:ring-blue-100 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="roll-number"
                      className="block text-sm font-medium text-slate-700"
                    >
                      Roll number <span className="font-normal text-slate-400">(optional)</span>
                    </label>
                    <input
                      id="roll-number"
                      type="text"
                      value={rollNumber}
                      onChange={(e) => setRollNumber(e.target.value)}
                      placeholder="e.g. 23CSE104"
                      className="mt-1 block min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3 font-mono text-sm uppercase text-slate-900 placeholder:font-sans placeholder:normal-case placeholder:text-slate-400 focus:border-[#1D4ED8] focus:ring-2 focus:ring-blue-100 focus:outline-none"
                    />
                  </div>
                </>
              )}

              <div>
                <label htmlFor="email" className="block text-sm font-medium text-slate-700">
                  Email address
                </label>
                <input
                  id="email"
                  type="email"
                  required
                  autoComplete="email"
                  value={email}
                  onFocus={() => setPasswordOpen(true)}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@college.edu"
                  className="mt-1 block min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#1D4ED8] focus:ring-2 focus:ring-blue-100 focus:outline-none"
                />
              </div>

              {passwordOpen && (
                <div>
                  <label htmlFor="password" className="block text-sm font-medium text-slate-700">
                    Password
                  </label>
                  <div className="relative mt-1">
                    <input
                      id="password"
                      type={showPassword ? 'text' : 'password'}
                      required
                      minLength={mode === 'register' ? 6 : undefined}
                      autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder={mode === 'login' ? 'Enter password' : 'At least 6 characters'}
                      className="block min-h-[44px] w-full rounded-lg border border-slate-300 bg-white pl-3 pr-11 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#1D4ED8] focus:ring-2 focus:ring-blue-100 focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                      className="absolute right-1 top-1/2 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-md text-slate-400 hover:text-slate-700"
                    >
                      {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </div>
              )}

              <button
                type="submit"
                disabled={loading}
                className="mt-2 inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-lg bg-[#1D4ED8] px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-[#1E40AF] disabled:opacity-60"
              >
                {loading && <Loader2 className="h-4 w-4 animate-spin" />}
                {mode === 'login' ? 'Sign in' : 'Create account'}
              </button>
            </form>

            <p className="mt-4 text-center text-sm text-slate-500">
              {mode === 'login' ? 'New student?' : 'Already have an account?'}{' '}
              <button
                type="button"
                onClick={() => {
                  setMode(mode === 'login' ? 'register' : 'login');
                  setError(null);
                  setInfo(null);
                }}
                className="font-semibold text-[#1D4ED8] underline"
              >
                {mode === 'login' ? 'Register' : 'Sign in'}
              </button>
            </p>

            <p className="mt-4 text-center text-xs text-slate-500">
              Admin accounts are assigned automatically to authorized college administrators.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
