import { Loader2, LogOut } from 'lucide-react';
import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  listAcademicClasses,
  listBranches,
  updateStudentAcademicSetup,
} from '../../lib/attendanceService.ts';
import type { AcademicClass, Branch, Profile } from '../../types/database.ts';
import { ErrorBanner } from '../ui/EmptyState.tsx';

interface OnboardingViewProps {
  profile: Profile;
  onComplete: (updated: Profile) => void;
  onSignOut: () => void;
  /** 'settings' renders the same form inside the student app shell. */
  mode?: 'onboarding' | 'settings';
}

export function OnboardingView({ profile, onComplete, onSignOut, mode = 'onboarding' }: OnboardingViewProps) {
  const isSettings = mode === 'settings';
  const current = profile.academic_classes;
  const [branches, setBranches] = useState<Branch[]>([]);
  const [classes, setClasses] = useState<AcademicClass[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [fullName, setFullName] = useState(profile.full_name || '');
  const [rollNumber, setRollNumber] = useState(profile.roll_number || '');
  const [branchId, setBranchId] = useState(profile.branch_id || '');
  const [academicYear, setAcademicYear] = useState(current?.academic_year ?? '');
  const [semester, setSemester] = useState(current ? String(current.semester) : '');
  const [section, setSection] = useState(current?.section ?? '');

  const loadOptions = async () => {
    setLoading(true);
    setError(null);
    try {
      const [b, c] = await Promise.all([listBranches(), listAcademicClasses()]);
      setBranches(b);
      setClasses(c.filter((item) => !item.is_private));
      if (!branchId && b.length > 0) {
        setBranchId(b[0].id);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load academic options.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadOptions();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const classesForBranch = useMemo(
    () => classes.filter((c) => c.branch_id === branchId),
    [classes, branchId],
  );

  const availableYears = useMemo(
    () => Array.from(new Set(classesForBranch.map((c) => c.academic_year))),
    [classesForBranch],
  );

  const availableSemesters = useMemo(
    () =>
      Array.from(
        new Set(
          classesForBranch
            .filter((c) => !academicYear || c.academic_year === academicYear)
            .map((c) => c.semester),
        ),
      ).sort((a, b) => a - b),
    [classesForBranch, academicYear],
  );

  const availableSections = useMemo(
    () =>
      classesForBranch
        .filter(
          (c) =>
            (!academicYear || c.academic_year === academicYear) &&
            (!semester || c.semester === Number(semester)),
        )
        .map((c) => c.section)
        .sort(),
    [classesForBranch, academicYear, semester],
  );

  // Auto-cascade selections cleanly when parent dropdown changes
  useEffect(() => {
    if (loading) return;
    if (!availableYears.includes(academicYear)) {
      setAcademicYear(availableYears[0] ?? '');
    }
  }, [loading, availableYears, academicYear]);

  useEffect(() => {
    if (loading) return;
    if (!availableSemesters.map(String).includes(semester)) {
      setSemester(availableSemesters[0] ? String(availableSemesters[0]) : '');
    }
  }, [loading, availableSemesters, semester]);

  useEffect(() => {
    if (loading) return;
    if (!availableSections.includes(section)) {
      setSection(availableSections[0] ?? '');
    }
  }, [loading, availableSections, section]);

  const matchedClass = useMemo(
    () =>
      classesForBranch.find(
        (c) =>
          c.academic_year === academicYear &&
          c.semester === Number(semester) &&
          c.section === section,
      ) ?? null,
    [classesForBranch, academicYear, semester, section],
  );

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!matchedClass) {
      setError('Please select a valid branch, academic year, semester, and section.');
      return;
    }
    if (!fullName.trim()) {
      setError('Please enter your full name.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const updated = await updateStudentAcademicSetup({
        userId: profile.id,
        fullName,
        rollNumber,
        branchId,
        classId: matchedClass.id,
      });
      onComplete(updated);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save academic setup.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className={isSettings ? '' : 'min-h-screen bg-[#F7F8FA] px-4 py-10 sm:px-6'}>
      <div className="mx-auto max-w-xl">
        {!isSettings && (
          <div className="mb-8 flex items-center justify-between">
            <span className="font-display text-lg font-bold tracking-tight text-slate-900">
              Attendance
            </span>
            <button
              type="button"
              onClick={onSignOut}
              className="inline-flex min-h-[40px] items-center gap-1 rounded-lg px-3 text-sm font-medium text-slate-600 hover:bg-slate-200/60 hover:text-slate-900 whitespace-nowrap"
            >
              <LogOut className="h-4 w-4" />
              Sign out
            </button>
          </div>
        )}

        <div className="rounded-2xl border border-slate-200 bg-white p-6 sm:p-8">
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            {isSettings ? 'Branch & section' : 'Set up your academic profile'}
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Choose your branch, academic year, semester, and section so your dashboard loads the
            matching timetable and subjects.
            {isSettings && ' Your dashboard and percentages will show the class you select here.'}
          </p>

          {error && (
            <div className="mt-4">
              <ErrorBanner message={error} onRetry={classes.length === 0 ? loadOptions : undefined} />
            </div>
          )}

          {loading ? (
            <div className="flex items-center justify-center py-12 text-sm text-slate-500">
              <Loader2 className="mr-2 h-4 w-4 animate-spin text-[#1D4ED8]" />
              Loading academic classes...
            </div>
          ) : classes.length === 0 ? (
            <div className="mt-6 rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm text-slate-600">
              <p className="font-semibold text-slate-900">No academic classes configured yet</p>
              <p className="mt-1">
                Ask your college administrator to add your branch, academic year, semester, and
                section in the Admin Panel, then click Refresh.
              </p>
              <button
                type="button"
                onClick={loadOptions}
                className="mt-4 min-h-[44px] rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-800 hover:bg-slate-100"
              >
                Refresh list
              </button>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="mt-6 space-y-4">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="onb-name" className="block text-sm font-medium text-slate-700">
                    Full name
                  </label>
                  <input
                    id="onb-name"
                    type="text"
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    className="mt-1 block min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-[#1D4ED8] focus:ring-2 focus:ring-blue-100 focus:outline-none"
                  />
                </div>
                <div>
                  <label htmlFor="onb-roll" className="block text-sm font-medium text-slate-700">
                    Roll number
                  </label>
                  <input
                    id="onb-roll"
                    type="text"
                    value={rollNumber}
                    onChange={(e) => setRollNumber(e.target.value)}
                    placeholder="e.g. 23CSE104"
                    className="mt-1 block min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3 font-mono text-sm uppercase text-slate-900 placeholder:font-sans placeholder:normal-case focus:border-[#1D4ED8] focus:ring-2 focus:ring-blue-100 focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="onb-branch" className="block text-sm font-medium text-slate-700">
                  Branch
                </label>
                <select
                  id="onb-branch"
                  value={branchId}
                  onChange={(e) => setBranchId(e.target.value)}
                  className="mt-1 block min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-[#1D4ED8] focus:ring-2 focus:ring-blue-100 focus:outline-none"
                >
                  {branches.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.code} — {b.name}
                    </option>
                  ))}
                </select>
              </div>

              {classesForBranch.length === 0 ? (
                <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
                  No semesters or sections have been added for this branch yet.
                </p>
              ) : (
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                  <div>
                    <label htmlFor="onb-year" className="block text-sm font-medium text-slate-700">
                      Academic year
                    </label>
                    <select
                      id="onb-year"
                      value={academicYear}
                      onChange={(e) => setAcademicYear(e.target.value)}
                      className="mt-1 block min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-[#1D4ED8] focus:ring-2 focus:ring-blue-100 focus:outline-none"
                    >
                      {availableYears.map((y) => (
                        <option key={y} value={y}>
                          {y}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label htmlFor="onb-sem" className="block text-sm font-medium text-slate-700">
                      Semester
                    </label>
                    <select
                      id="onb-sem"
                      value={semester}
                      onChange={(e) => setSemester(e.target.value)}
                      className="mt-1 block min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-[#1D4ED8] focus:ring-2 focus:ring-blue-100 focus:outline-none"
                    >
                      {availableSemesters.map((s) => (
                        <option key={s} value={s}>
                          Semester {s}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label htmlFor="onb-sec" className="block text-sm font-medium text-slate-700">
                      Section
                    </label>
                    <select
                      id="onb-sec"
                      value={section}
                      onChange={(e) => setSection(e.target.value)}
                      className="mt-1 block min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-[#1D4ED8] focus:ring-2 focus:ring-blue-100 focus:outline-none"
                    >
                      {availableSections.map((s) => (
                        <option key={s} value={s}>
                          Section {s}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              )}

              {matchedClass && (
                <div className="rounded-lg bg-slate-50 px-4 py-3 text-xs text-slate-600">
                  Selected class: Year {matchedClass.year_of_study} · Semester{' '}
                  {matchedClass.semester} · Section {matchedClass.section} · Semester starts{' '}
                  <span className="font-mono tabular-nums">{matchedClass.semester_start_date}</span>{' '}
                  · Timezone <span className="font-mono">{matchedClass.timezone}</span>
                </div>
              )}

              <button
                type="submit"
                disabled={saving || !matchedClass}
                className="mt-2 inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-lg bg-[#1D4ED8] px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-[#1E40AF] disabled:opacity-50"
              >
                {saving && <Loader2 className="h-4 w-4 animate-spin" />}
                {isSettings ? 'Save changes' : 'Save & open dashboard'}
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
