import type { User } from '@supabase/supabase-js';
import {
  Calculator,
  AlertCircle,
  BookOpen,
  Building2,
  CalendarClock,
  CalendarDays,
  CalendarOff,
  Check,
  Copy,
  ExternalLink,
  GraduationCap,
  LayoutDashboard,
  Loader2,
  LogOut,
  RefreshCw,
  School,
  Settings,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import fixPermissionsSql from '../supabase/fix_permissions.sql?raw';
import { AdminDashboard } from './components/admin/AdminDashboard.tsx';
import { BranchesManager } from './components/admin/BranchesManager.tsx';
import { CollegesManager } from './components/admin/CollegesManager.tsx';
import { ClassesManager } from './components/admin/ClassesManager.tsx';
import { HolidaysManager } from './components/admin/HolidaysManager.tsx';
import { SubjectsManager } from './components/admin/SubjectsManager.tsx';
import { TimetableBuilder } from './components/admin/TimetableBuilder.tsx';
import { AuthView } from './components/auth/AuthView.tsx';
import { OnboardingView } from './components/auth/OnboardingView.tsx';
import { HomeWelcome } from './components/welcome/HomeWelcome.tsx';
import { SignedOut } from './components/welcome/SignedOut.tsx';
import { Avatar } from './components/ui/Avatar.tsx';
import { AppShell, type NavItem } from './components/layout/AppShell.tsx';
import { SchemaSetupView } from './components/setup/SchemaSetupView.tsx';
import { BunkCalculator } from './components/student/BunkCalculator.tsx';
import { TimetableEditor } from './components/student/TimetableEditor.tsx';
import { MonthlyReport } from './components/student/MonthlyReport.tsx';
import { StudentDashboard } from './components/student/StudentDashboard.tsx';
import { StudentSubjects } from './components/student/StudentSubjects.tsx';
import { StudentTimetable } from './components/student/StudentTimetable.tsx';
import { EmptyState, ErrorBanner } from './components/ui/EmptyState.tsx';
import { LoadingState } from './components/ui/LoadingState.tsx';
import { Toast, type ToastMessage } from './components/ui/Toast.tsx';
import {
  PermissionDeniedError,
  SchemaNotReadyError,
  checkSchemaReady,
  ensureProfileForUser,
  getCurrentProfile,
  listHolidays,
  listStudentAttendance,
  listSubjects,
  listTimetable,
  setDayAttendance,
  setPeriodAttendance,
  syncStudentAttendance,
} from './lib/attendanceService.ts';
import { DEFAULT_COLLEGE_TIMEZONE, isSupabaseConfigured, supabase } from './lib/supabase.ts';
import { calculateAttendanceSummary, getTodayInTimezone } from './shared/attendanceMath.ts';

import type {
  AttendanceRecord,
  Holiday,
  Profile,
  Subject,
  TimetableSlot,
} from './types/database.ts';

// Set when Google sends the browser back here (read before Supabase cleans the URL).
const returnedFromOAuth = /access_token=|[?&]code=/.test(window.location.href);
const OAUTH_KEY = 'attendance.oauthFrom';

/** Drops the sign-in pages from the history, so back does not walk through them. */
function leaveSignInHistory() {
  if (!returnedFromOAuth) return;
  const from = Number(sessionStorage.getItem(OAUTH_KEY));
  sessionStorage.removeItem(OAUTH_KEY);
  const steps = window.history.length - from + 1;
  if (from > 1 && steps > 0 && steps < 20) window.history.go(-steps);
}

function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = window.setTimeout(() => {
      reject(new Error(`${label} timed out after ${Math.round(ms / 1000)}s. Please check your connection and retry.`));
    }, ms);
    promise.then(
      (value) => {
        window.clearTimeout(timer);
        resolve(value);
      },
      (err) => {
        window.clearTimeout(timer);
        reject(err);
      },
    );
  });
}

const ADMIN_NAV: NavItem[] = [
  { id: 'overview', label: 'Overview', shortLabel: 'Home', icon: LayoutDashboard },
  { id: 'colleges', label: 'Colleges', shortLabel: 'Colleges', icon: School },
  { id: 'branches', label: 'Branches', shortLabel: 'Branches', icon: Building2 },
  { id: 'classes', label: 'Classes & Years', shortLabel: 'Classes', icon: GraduationCap },
  { id: 'subjects', label: 'Subjects', shortLabel: 'Subjects', icon: BookOpen },
  { id: 'timetable', label: 'Timetable', shortLabel: 'Timetable', icon: CalendarClock },
  { id: 'holidays', label: 'Holidays', shortLabel: 'Holidays', icon: CalendarOff },
  { id: 'settings', label: 'Profile', shortLabel: 'Profile', icon: Settings },
];

const STUDENT_NAV: NavItem[] = [
  { id: 'dashboard', label: 'Dashboard', shortLabel: 'Home', icon: LayoutDashboard },
  { id: 'timetable', label: 'Timetable', shortLabel: 'Timetable', icon: CalendarClock },
  { id: 'subjects', label: 'Subjects', shortLabel: 'Subjects', icon: BookOpen },
  { id: 'report', label: 'Monthly Report', shortLabel: 'Report', icon: CalendarDays },
  { id: 'bunk', label: 'Bunk Calculator', shortLabel: 'Bunk', icon: Calculator, menuOnly: true },
  { id: 'settings', label: 'Profile', shortLabel: 'Profile', icon: Settings },
];

const ADMIN_TITLES: Record<string, string> = {
  overview: 'Admin Overview',
  colleges: 'Colleges',
  branches: 'Branches',
  classes: 'Academic Classes',
  subjects: 'Subjects',
  timetable: 'Semester Timetable',
  holidays: 'Holiday Management',
  settings: 'Profile',
};

const STUDENT_TITLES: Record<string, string> = {
  dashboard: 'Student Dashboard',
  timetable: 'Semester Timetable',
  subjects: 'Subject Attendance',
  report: 'Monthly Report',
  bunk: 'Bunk Calculator',
  settings: 'Profile',
};

function ProfileCard({
  profile,
  avatarUrl,
  onSignOut,
}: {
  profile: Profile;
  avatarUrl?: string;
  onSignOut: () => void;
}) {
  return (
    <div className="mx-auto mb-4 flex max-w-xl flex-col items-center rounded-2xl border border-slate-200 bg-white p-6 text-center">
      <Avatar url={avatarUrl} name={profile.full_name} className="h-24 w-24 text-4xl" />
      <p className="mt-3 text-lg font-bold">{profile.full_name}</p>
      <p className="break-all text-sm text-slate-500">{profile.email}</p>
      <button
        type="button"
        onClick={onSignOut}
        className="btn-3d-light mt-4 inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-slate-200 bg-white px-6 text-sm font-semibold text-red-700"
      >
        <LogOut className="h-4 w-4" />
        Log out
      </button>
    </div>
  );
}

export default function App() {
  const [booting, setBooting] = useState(true);
  const [schemaReady, setSchemaReady] = useState<boolean | null>(null);
  const [checkingSchema, setCheckingSchema] = useState(false);
  const [schemaError, setSchemaError] = useState<string | null>(null);

  const [profile, setProfile] = useState<Profile | null>(null);
  const [profileLoading, setProfileLoading] = useState(false);
  const [profileError, setProfileError] = useState<string | null>(null);
  const [profileNeedsPermissions, setProfileNeedsPermissions] = useState(false);
  const [copiedFixSql, setCopiedFixSql] = useState(false);

  const [sessionUser, setSessionUser] = useState<User | null>(null);
  const [activeTab, setActiveTab] = useState<string>('dashboard');
  const [toast, setToast] = useState<ToastMessage | null>(null);

  const [entered, setEntered] = useState(() => Boolean(window.history.state?.app));
  const pendingTabRef = useRef<string | null>(null);

  const homeTab = profile?.role === 'admin' ? 'overview' : 'dashboard';

  // History is welcome page -> home tab -> one other tab, so back goes: home, welcome page.
  const selectTab = useCallback((id: string) => {
    const state = window.history.state;
    if (state?.menu) {
      pendingTabRef.current = id; // applied once the menu entry has been popped
      window.history.back();
      return;
    }
    if (!state?.app) {
      window.history.pushState({ app: true, tab: homeTab }, '');
      if (id !== homeTab) window.history.pushState({ app: true, tab: id }, '');
    } else if (id === homeTab) {
      if (state.tab !== homeTab) window.history.back();
    } else if (state.tab === homeTab) window.history.pushState({ app: true, tab: id }, '');
    else window.history.replaceState({ app: true, tab: id }, '');
    setActiveTab(id);
    window.scrollTo(0, 0);
  }, [homeTab]);

  useEffect(() => {
    const onPop = (e: PopStateEvent) => {
      const pending = pendingTabRef.current;
      pendingTabRef.current = null;
      if (pending && e.state?.app) {
        selectTab(pending);
        return;
      }
      setEntered(Boolean(e.state?.app));
      if (e.state?.app) setActiveTab(e.state.tab ?? homeTab);
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, [homeTab, selectTab]);

  const inFlightProfileUidRef = useRef<string | null>(null);
  const currentSessionUidRef = useRef<string | null>(null);

  // Student live data
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [timetable, setTimetable] = useState<TimetableSlot[]>([]);
  const [holidays, setHolidays] = useState<Holiday[]>([]);
  const [records, setRecords] = useState<AttendanceRecord[]>([]);
  const [studentLoading, setStudentLoading] = useState(false);
  const [studentError, setStudentError] = useState<string | null>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);

  const notify = useCallback((type: 'success' | 'error' | 'info', message: string) => {
    setToast({ id: Date.now(), type, message });
  }, []);

  const verifySchema = useCallback(async () => {
    setCheckingSchema(true);
    setSchemaError(null);
    try {
      const ready = await withTimeout(checkSchemaReady(), 15000, 'Connection check');
      setSchemaReady(ready);
      return ready;
    } catch (err) {
      console.error('[CampusLedger] verifySchema failed:', err);
      setSchemaReady(false);
      setSchemaError(err instanceof Error ? err.message : 'Unable to connect. Check your internet and try again.');
      return false;
    } finally {
      setCheckingSchema(false);
    }
  }, []);

  const loadAuthenticatedProfile = useCallback(async (user: User, force = false) => {
    if (!force && inFlightProfileUidRef.current === user.id) {
      console.info('[CampusLedger] Skipping duplicate profile fetch for:', user.id);
      return;
    }

    inFlightProfileUidRef.current = user.id;
    currentSessionUidRef.current = user.id;
    setProfileLoading(true);
    setProfileError(null);
    setProfileNeedsPermissions(false);

    try {
      const prof = await withTimeout(
        ensureProfileForUser({
          id: user.id,
          email: user.email ?? '',
          fullName:
            (typeof user.user_metadata?.full_name === 'string' && user.user_metadata.full_name) ||
            (user.email?.split('@')[0] ?? 'Student'),
          rollNumber:
            typeof user.user_metadata?.roll_number === 'string'
              ? user.user_metadata.roll_number
              : undefined,
        }),
        15000,
        'Loading your profile',
      );

      // Ignore stale responses if the user signed out or switched accounts mid-flight
      if (currentSessionUidRef.current !== user.id) return;

      setProfile(prof);
      setActiveTab(window.history.state?.tab ?? (prof.role === 'admin' ? 'overview' : 'dashboard'));
    } catch (err) {
      if (currentSessionUidRef.current !== user.id) return;
      console.error('[CampusLedger] Failed to load authenticated profile:', err);

      if (err instanceof SchemaNotReadyError) {
        setSchemaReady(false);
      } else if (err instanceof PermissionDeniedError) {
        setProfileNeedsPermissions(true);
        setProfileError(err.message);
      } else {
        setProfileError(
          err instanceof Error
            ? err.message
            : 'Unable to load your account profile. Please try again.',
        );
      }
    } finally {
      if (inFlightProfileUidRef.current === user.id) {
        inFlightProfileUidRef.current = null;
      }
      setProfileLoading(false);
    }
  }, []);

  // Boot: verify config, verify schema, restore session once, and subscribe to auth changes
  useEffect(() => {
    let mounted = true;
    const init = async () => {
      try {
        if (!isSupabaseConfigured) {
          console.warn('[CampusLedger] Supabase credentials are not configured.');
          return;
        }
        const ready = await verifySchema();
        if (!mounted) return;
        if (ready) {
          const { data, error: sessionErr } = await withTimeout(
            supabase.auth.getSession(),
            12000,
            'Restoring session',
          );
          if (sessionErr) {
            console.error('[CampusLedger Auth] getSession error:', sessionErr);
          }
          const user = data.session?.user ?? null;
          if (!mounted) return;
          setSessionUser(user);
          currentSessionUidRef.current = user?.id ?? null;
          if (user) {
            leaveSignInHistory();
            await loadAuthenticatedProfile(user);
          }
        }
      } catch (err) {
        console.error('[CampusLedger] Boot error:', err);
        if (mounted) {
          setSchemaError(
            err instanceof Error ? err.message : 'Unable to initialize the application.',
          );
          setSchemaReady(false);
        }
      } finally {
        if (mounted) setBooting(false);
      }
    };
    init();

    const { data: subscription } = supabase.auth.onAuthStateChange((event, session) => {
      console.info('[CampusLedger Auth] Event:', event, 'hasSession:', Boolean(session));
      const user = session?.user ?? null;
      currentSessionUidRef.current = user?.id ?? null;
      setSessionUser(user);

      if (!user) {
        inFlightProfileUidRef.current = null;
        setProfile(null);
        setProfileError(null);
        setProfileNeedsPermissions(false);
        setProfileLoading(false);
        setSubjects([]);
        setTimetable([]);
        setHolidays([]);
        setRecords([]);
        setStudentError(null);
      }
    });

    return () => {
      mounted = false;
      subscription.subscription.unsubscribe();
    };
  }, [verifySchema, loadAuthenticatedProfile]);

  // Trigger profile fetch when session becomes available (e.g. token refresh / OAuth redirect)
  // Does NOT re-loop when profileError is already set.
  useEffect(() => {
    if (schemaReady && sessionUser && !profile && !profileLoading && !profileError) {
      loadAuthenticatedProfile(sessionUser);
    }
  }, [schemaReady, sessionUser, profile, profileLoading, profileError, loadAuthenticatedProfile]);

  // Load Student data & run automatic attendance sync (default PRESENT up to today)
  const loadStudentData = useCallback(async (studentId: string, classId: string) => {
    setStudentLoading(true);
    setStudentError(null);
    try {
      await withTimeout(syncStudentAttendance(), 15000, 'Syncing automatic attendance');
      const [subs, tt, hols, recs] = await withTimeout(
        Promise.all([
          listSubjects(classId),
          listTimetable(classId),
          listHolidays(),
          listStudentAttendance(studentId),
        ]),
        15000,
        'Loading student dashboard',
      );
      setSubjects(subs);
      setTimetable(tt);
      setHolidays(hols);
      setRecords(recs);
    } catch (err) {
      console.error('[CampusLedger] loadStudentData failed:', err);
      if (err instanceof SchemaNotReadyError) {
        setSchemaReady(false);
      } else {
        setStudentError(
          err instanceof Error ? err.message : 'Could not load your attendance data.',
        );
      }
    } finally {
      setStudentLoading(false);
    }
  }, []);

  useEffect(() => {
    if (profile?.role === 'student' && profile.class_id) {
      loadStudentData(profile.id, profile.class_id);
    }
  }, [profile?.id, profile?.role, profile?.class_id, loadStudentData]);

  const timezone = profile?.academic_classes?.timezone || DEFAULT_COLLEGE_TIMEZONE;
  const todayStr = useMemo(() => getTodayInTimezone(timezone), [timezone]);
  const semesterStartDate = profile?.academic_classes?.semester_start_date || todayStr;

  const summary = useMemo(
    () =>
      calculateAttendanceSummary({
        subjects,
        timetable,
        holidays,
        records,
        semesterStartDate,
        todayStr,
      }),
    [subjects, timetable, holidays, records, semesterStartDate, todayStr],
  );

  const handleTogglePeriod = async (
    date: string,
    timetableId: string,
    status: 'present' | 'absent',
  ) => {
    const key = `slot_${date}_${timetableId}`;
    setBusyKey(key);
    try {
      const updated = await setPeriodAttendance({ attendanceDate: date, timetableId, status });
      setRecords((prev) => {
        const idx = prev.findIndex(
          (r) => r.attendance_date === date && r.timetable_id === timetableId,
        );
        if (idx === -1) return [updated, ...prev];
        const copy = [...prev];
        copy[idx] = updated;
        return copy;
      });
      notify('success', `Marked period ${status === 'absent' ? 'Absent' : 'Present'}.`);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Could not update attendance.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleSetDayAttendance = async (date: string, status: 'present' | 'absent') => {
    if (!profile) return;
    const key = `day_${date}`;
    setBusyKey(key);
    try {
      const count = await setDayAttendance({ attendanceDate: date, status });
      const freshRecords = await listStudentAttendance(profile.id);
      setRecords(freshRecords);
      notify(
        'success',
        `Marked ${count} scheduled period${count === 1 ? '' : 's'} as ${
          status === 'absent' ? 'Absent' : 'Present'
        }.`,
      );
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Could not update day-wise attendance.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleSignOut = async () => {
    const state = window.history.state;
    if (state?.app) {
      window.history.go(-(1 + (state.tab === homeTab ? 0 : 1) + (state.menu ? 1 : 0)));
    }
    await supabase.auth.signOut();
    setEntered(false);
    inFlightProfileUidRef.current = null;
    currentSessionUidRef.current = null;
    setProfile(null);
    setProfileError(null);
    setProfileNeedsPermissions(false);
    setProfileLoading(false);
    setSessionUser(null);
  };

  const openFromWelcome = (tab: string) => {
    selectTab(tab);
    setEntered(true);
  };

  const [deleting, setDeleting] = useState(false);

  const handleDeleteAccount = async () => {
    if (!window.confirm('Delete your account? Your profile and all attendance records will be removed for good.')) return;
    setDeleting(true);
    const { error } = await supabase.rpc('delete_own_account');
    if (error) {
      notify('error', `Could not delete the account. ${error.message}`);
      setDeleting(false);
      return;
    }
    await supabase.auth.signOut({ scope: 'local' });
    await handleSignOut();
    setDeleting(false);
  };

  const handleCopyFixSql = async () => {
    try {
      await navigator.clipboard.writeText(fixPermissionsSql);
      setCopiedFixSql(true);
      window.setTimeout(() => setCopiedFixSql(false), 2500);
    } catch {
      const textarea = document.createElement('textarea');
      textarea.value = fixPermissionsSql;
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand('copy');
      document.body.removeChild(textarea);
      setCopiedFixSql(true);
      window.setTimeout(() => setCopiedFixSql(false), 2500);
    }
  };

  // Google sign-in supplies the account photo; email logins have none.
  const avatarUrl = (sessionUser?.user_metadata?.avatar_url ??
    sessionUser?.user_metadata?.picture) as string | undefined;

  // 1. Missing env config
  if (!isSupabaseConfigured) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F7F8FA] p-6">
        <div className="max-w-md rounded-2xl border border-slate-200 bg-white p-6 text-center">
          <h1 className="text-xl font-bold text-slate-900">Supabase credentials missing</h1>
          <p className="mt-2 text-sm text-slate-600">
            Set <span className="font-mono text-xs">VITE_SUPABASE_URL</span> and{' '}
            <span className="font-mono text-xs">VITE_SUPABASE_ANON_KEY</span> in your environment
            and restart the server.
          </p>
        </div>
      </div>
    );
  }

  // 2. Boot spinner
  if (booting) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F7F8FA]">
        <div className="flex items-center gap-2 text-sm font-medium text-slate-600">
          <Loader2 className="h-4 w-4 animate-spin text-[#1D4ED8]" />
          Loading...
        </div>
      </div>
    );
  }

  // 3. Schema not created yet in Supabase
  if (!schemaReady) {
    return (
      <SchemaSetupView
        checking={checkingSchema}
        errorMessage={schemaError}
        onRecheck={async () => {
          const ok = await verifySchema();
          if (ok) {
            const { data } = await supabase.auth.getSession();
            if (data.session?.user) {
              setSessionUser(data.session.user);
              await loadAuthenticatedProfile(data.session.user, true);
            }
          }
        }}
      />
    );
  }

  // 4. Unauthenticated -> Login / Register
  if (!sessionUser) {
    return (
      <>
        <SignedOut>
          <AuthView
            onSuccess={async (user) => {
              if (window.history.state?.login) window.history.back();
              setSessionUser(user);
              await loadAuthenticatedProfile(user, true);
            }}
          />
        </SignedOut>
        <Toast toast={toast} onDismiss={() => setToast(null)} />
      </>
    );
  }

  // 5. Profile error state (NEVER traps the user on an infinite loading screen!)
  if (profileError) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F7F8FA] px-4 py-10">
        <div className="w-full max-w-xl rounded-2xl border border-slate-200 bg-white p-6 sm:p-8">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-red-50 text-red-700">
              <AlertCircle className="h-5 w-5" />
            </div>
            <div className="min-w-0 flex-1">
              <h1 className="text-lg font-bold text-slate-900">
                {profileNeedsPermissions
                  ? 'Database permissions required'
                  : 'Unable to load your account'}
              </h1>
              <p className="mt-1 text-sm text-slate-600">{profileError}</p>
            </div>
          </div>

          {profileNeedsPermissions && (
            <div className="mt-4 space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm text-slate-700">
              <p className="font-medium text-slate-900">
                Your Supabase tables exist, but the <span className="font-mono text-xs">authenticated</span>{' '}
                role needs explicit table privileges (no data will be deleted or reset).
              </p>
              <ol className="list-decimal space-y-1 pl-4 text-xs text-slate-600">
                <li>
                  Open your{' '}
                  <a
                    href="https://supabase.com/dashboard/project/fwdtoelklnijyseebnjx/sql/new"
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 font-medium text-[#1D4ED8] underline underline-offset-2"
                  >
                    Supabase SQL Editor
                    <ExternalLink className="h-3 w-3" />
                  </a>
                  .
                </li>
                <li>Click Copy Permissions SQL below, paste it, and click Run.</li>
                <li>Return here and click Retry.</li>
              </ol>
              <div className="overflow-hidden rounded-lg border border-slate-200">
                <div className="flex items-center justify-between border-b border-slate-200 bg-white px-3 py-2">
                  <span className="font-mono text-xs font-medium text-slate-600">
                    supabase/fix_permissions.sql
                  </span>
                  <button
                    type="button"
                    onClick={handleCopyFixSql}
                    className="inline-flex min-h-[32px] items-center gap-1 rounded-md border border-slate-300 bg-white px-2 py-1 text-xs font-medium text-slate-800 hover:bg-slate-100 whitespace-nowrap"
                  >
                    {copiedFixSql ? (
                      <Check className="h-3.5 w-3.5 text-emerald-700" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" />
                    )}
                    {copiedFixSql ? 'Copied SQL' : 'Copy Permissions SQL'}
                  </button>
                </div>
                <pre className="max-h-48 overflow-auto bg-slate-950 p-3 font-mono text-xs leading-relaxed text-slate-200">
                  {fixPermissionsSql}
                </pre>
              </div>
            </div>
          )}

          <div className="mt-6 flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => loadAuthenticatedProfile(sessionUser, true)}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-[#1D4ED8] px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-[#1E40AF] whitespace-nowrap"
            >
              <RefreshCw className="h-4 w-4" />
              Retry
            </button>
            <button
              type="button"
              onClick={handleSignOut}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap"
            >
              <LogOut className="h-4 w-4" />
              Sign out
            </button>
          </div>
        </div>
      </div>
    );
  }

  // 6. Loading profile (strictly while an active request is in flight)
  if (!profile) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F7F8FA]">
        <div className="flex items-center gap-2 text-sm font-medium text-slate-600">
          <Loader2 className="h-4 w-4 animate-spin text-[#1D4ED8]" />
          Loading your account...
        </div>
      </div>
    );
  }

  if (!entered) {
    return (
      <>
        <HomeWelcome
          profile={profile}
          avatarUrl={avatarUrl}
          percentage={
            profile.role === 'student' && summary.totalConducted > 0
              ? (summary.totalPresent / summary.totalConducted) * 100
              : null
          }
          onOpen={openFromWelcome}
        />
        <Toast toast={toast} onDismiss={() => setToast(null)} />
      </>
    );
  }

  // 7. Admin Panel
  if (profile.role === 'admin') {
    return (
      <>
        <AppShell
          avatarUrl={avatarUrl}
          profile={profile}
          navItems={ADMIN_NAV}
          activeTab={activeTab}
          onSelectTab={selectTab}
          onSignOut={handleSignOut}
          pageTitle={ADMIN_TITLES[activeTab] ?? 'Admin Panel'}
        >
          {activeTab === 'overview' && <AdminDashboard onNavigate={selectTab} />}
          {activeTab === 'colleges' && <CollegesManager onNotify={notify} />}
          {activeTab === 'branches' && <BranchesManager onNotify={notify} />}
          {activeTab === 'classes' && <ClassesManager onNotify={notify} />}
          {activeTab === 'subjects' && <SubjectsManager onNotify={notify} />}
          {activeTab === 'timetable' && <TimetableBuilder onNotify={notify} />}
          {activeTab === 'holidays' && <HolidaysManager adminId={profile.id} onNotify={notify} />}
          {activeTab === 'settings' && (
            <ProfileCard profile={profile} avatarUrl={avatarUrl} onSignOut={handleSignOut} />
          )}
        </AppShell>
        <Toast toast={toast} onDismiss={() => setToast(null)} />
      </>
    );
  }

  // 8. Student Dashboard
  return (
    <>
      <AppShell
        avatarUrl={avatarUrl}
        profile={profile}
        navItems={STUDENT_NAV}
        activeTab={activeTab}
        onSelectTab={selectTab}
        onSignOut={handleSignOut}
        pageTitle={STUDENT_TITLES[activeTab] ?? 'Student Dashboard'}
        headerAction={
          <button
            type="button"
            disabled={studentLoading || !profile.class_id}
            onClick={() => profile.class_id && loadStudentData(profile.id, profile.class_id)}
            aria-label="Sync attendance and timetable"
            className="inline-flex min-h-[40px] items-center gap-1 rounded-lg border border-white/40 bg-white/20 px-3 text-xs font-medium text-white transition-colors hover:bg-white/30 disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${studentLoading ? 'animate-spin' : ''}`} />
            <span className="hidden sm:inline">Refresh</span>
          </button>
        }
      >
        {studentError && (
          <div className="mb-6">
            <ErrorBanner
              message={studentError}
              onRetry={() => profile.class_id && loadStudentData(profile.id, profile.class_id)}
            />
          </div>
        )}

        {!profile.class_id && activeTab !== 'settings' ? (
          <EmptyState
            title="Choose your class"
            description="Select your college and class to see your timetable."
            action={
              <button
                type="button"
                onClick={() => selectTab('settings')}
                className="min-h-[44px] rounded-lg bg-[#1D4ED8] px-4 text-sm font-semibold text-white"
              >
                Choose class
              </button>
            }
          />
        ) : studentLoading && timetable.length === 0 && activeTab !== 'settings' && profile.academic_classes?.owner_id !== profile.id ? (
          <LoadingState rows={5} />
        ) : (
          <>
            {activeTab === 'settings' && (
              <ProfileCard profile={profile} avatarUrl={avatarUrl} onSignOut={handleSignOut} />
            )}
            {activeTab === 'settings' && (
              <OnboardingView
                key={profile.class_id ?? 'none'}
                profile={profile}
                todayStr={todayStr}
                onComplete={async (saved) => {
                  const updated = saved ?? (await getCurrentProfile(profile.id));
                  if (!updated) return;
                  if (updated.class_id !== profile.class_id) {
                    setSubjects([]);
                    setTimetable([]);
                    setRecords([]);
                  }
                  setProfile(updated);
                  notify('success', saved ? 'Profile saved.' : 'Class created. Add subjects and timetable below.');
                }}
              />
            )}
            {(activeTab === 'settings' || activeTab === 'timetable') && (
              <TimetableEditor
                profile={profile}
                subjects={subjects}
                timetable={timetable}
                onDataChanged={async () => {
                  if (profile.class_id) await loadStudentData(profile.id, profile.class_id);
                }}
                onNotify={notify}
              />
            )}
            {activeTab === 'settings' && (
              <div className="mx-auto mt-6 max-w-xl rounded-2xl border border-red-200 bg-white p-6 text-center">
                <p className="text-sm text-slate-600">
                  Deleting removes your profile and attendance records. This cannot be undone.
                </p>
                <button
                  type="button"
                  disabled={deleting}
                  onClick={handleDeleteAccount}
                  className="mt-4 min-h-[44px] rounded-lg border border-red-300 bg-red-50 px-6 text-sm font-semibold text-red-700 disabled:opacity-50"
                >
                  {deleting ? 'Deleting…' : 'Delete account'}
                </button>
              </div>
            )}
            {activeTab === 'dashboard' && (
              <StudentDashboard
                profile={profile}
                todayStr={todayStr}
                timezone={timezone}
                timetable={timetable}
                holidays={holidays}
                records={records}
                summary={summary}
                busyKey={busyKey}
                onTogglePeriod={handleTogglePeriod}
                onSetDayAttendance={handleSetDayAttendance}
                onOpenReport={() => selectTab('report')}
              />
            )}
            {activeTab === 'bunk' &&
              (summary.totalConducted > 0 ? (
                <BunkCalculator summary={summary} alwaysOpen />
              ) : (
                <EmptyState
                  title="No classes yet"
                  description="The bunk calculator appears after your first conducted class."
                />
              ))}
            {activeTab === 'timetable' && (
              <StudentTimetable profile={profile} todayStr={todayStr} timetable={timetable} />
            )}
            {activeTab === 'subjects' && (
              <StudentSubjects summary={summary} todayStr={todayStr} />
            )}
            {activeTab === 'report' && (
              <MonthlyReport
                todayStr={todayStr}
                semesterStartDate={semesterStartDate}
                subjects={subjects}
                timetable={timetable}
                holidays={holidays}
                records={records}
                busyKey={busyKey}
                onTogglePeriod={handleTogglePeriod}
                onSetDayAttendance={handleSetDayAttendance}
              />
            )}
          </>
        )}
      </AppShell>
      <Toast toast={toast} onDismiss={() => setToast(null)} />
    </>
  );
}

