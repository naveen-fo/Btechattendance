import { Loader2 } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import {
  listAcademicClasses,
  listBranches,
  listColleges,
  updateStudentAcademicSetup,
} from '../../lib/attendanceService.ts';
import { supabase } from '../../lib/supabase.ts';
import type { AcademicClass, Branch, College, Profile } from '../../types/database.ts';
import { ErrorBanner } from '../ui/EmptyState.tsx';

interface OnboardingViewProps {
  profile: Profile;
  todayStr: string;
  onComplete: (updated: Profile | null) => void;
}

const INPUT = 'mt-1 block min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3 text-sm';
const BUTTON = 'min-h-[44px] w-full rounded-lg bg-[#1D4ED8] px-4 text-sm font-semibold text-white disabled:opacity-50';
const NEW = 'new';
const SECTIONS = ['A', 'B', 'C', 'D', 'E'];

/** Profile setup: college, branch, semester, then that class's timetable. */
export function OnboardingView({ profile, todayStr, onComplete }: OnboardingViewProps) {
  const [colleges, setColleges] = useState<College[]>([]);
  const [classes, setClasses] = useState<AcademicClass[]>([]);
  const [branches, setBranches] = useState<Branch[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [fullName, setFullName] = useState(profile.full_name || '');
  const [rollNumber, setRollNumber] = useState(profile.roll_number || '');
  const [collegeId, setCollegeId] = useState(profile.academic_classes?.college_id ?? '');
  const [branchId, setBranchId] = useState(profile.academic_classes?.branch_id ?? '');
  const [semester, setSemester] = useState(profile.academic_classes?.branch_id ? String(profile.academic_classes.semester) : '');
  const [section, setSection] = useState(profile.academic_classes?.section ?? 'A');
  const [classId, setClassId] = useState(profile.class_id ?? '');
  const [collegeName, setCollegeName] = useState('');
  const [branchName, setBranchName] = useState('');
  const [startDate, setStartDate] = useState(todayStr);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const [cols, cls, brs] = await Promise.all([listColleges(), listAcademicClasses(), listBranches()]);
      setBranches(brs);
      setColleges(cols);
      setClasses(cls);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load colleges.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const college = colleges.find((c) => c.id === collegeId);
  const isOfficial = Boolean(college?.is_official);
  const collegeClasses = classes.filter((c) => c.college_id === collegeId && c.branch_id);

  // The admin's college offers only what the admin has set up; other colleges offer everything.
  const branchOptions = isOfficial
    ? branches.filter((b) => collegeClasses.some((c) => c.branch_id === b.id))
    : branches;
  const branchClasses = collegeClasses.filter((c) => c.branch_id === branchId);
  const semesterOptions = isOfficial
    ? Array.from(new Set(branchClasses.map((c) => c.semester))).sort((a, b) => a - b)
    : [1, 2, 3, 4, 5, 6, 7, 8];
  const matches = branchClasses
    .filter((c) => c.semester === Number(semester))
    .sort((a, b) => b.academic_year.localeCompare(a.academic_year) || a.section.localeCompare(b.section));
  const selected = isOfficial
    ? (matches.find((c) => c.id === classId) ?? matches[0])
    : matches.find((c) => c.section === section);
  const ready = Boolean(college && branchId && branchId !== NEW && semester);
  const creating = ready && !isOfficial && !selected;

  const save = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      if (creating) {
        const { error: rpcError } = await supabase.rpc('create_class', {
          p_college: collegeId,
          p_branch: branchId,
          p_semester: Number(semester),
          p_section: section,
          p_start_date: startDate,
        });
        if (rpcError) throw new Error(rpcError.message);
        const { error: nameError } = await supabase
          .from('profiles')
          .update({ full_name: fullName.trim(), roll_number: rollNumber.trim().toUpperCase() || null })
          .eq('id', profile.id);
        onComplete(null);
        if (nameError) throw new Error(nameError.message);
      } else {
        if (!selected) throw new Error('Select your branch and semester.');
        onComplete(
          await updateStudentAcademicSetup({
            userId: profile.id,
            fullName,
            rollNumber,
            branchId: selected.branch_id,
            classId: selected.id,
          }),
        );
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save.');
    } finally {
      setSaving(false);
    }
  };

  const addCollege = async () => {
    setSaving(true);
    setError(null);
    const { data, error: rpcError } = await supabase.rpc('add_college', { p_name: collegeName });
    if (rpcError) setError(rpcError.message);
    else {
      await load();
      setCollegeId(data as string);
      setBranchId('');
      setSemester('');
      setCollegeName('');
    }
    setSaving(false);
  };

  const addBranch = async () => {
    setSaving(true);
    setError(null);
    const { data, error: rpcError } = await supabase.rpc('add_branch', { p_name: branchName });
    if (rpcError) setError(rpcError.message);
    else {
      await load();
      setBranchId(data as string);
      setSemester('');
      setBranchName('');
    }
    setSaving(false);
  };

  return (
    <div className="mx-auto max-w-xl rounded-2xl border border-slate-200 bg-white p-6">
      <h1 className="text-2xl font-bold tracking-tight">Profile setup</h1>
      {error && (
        <div className="mt-4">
          <ErrorBanner message={error} onRetry={colleges.length === 0 ? load : undefined} />
        </div>
      )}
      {loading ? (
        <div className="flex justify-center py-10">
          <Loader2 className="h-5 w-5 animate-spin text-[#1D4ED8]" />
        </div>
      ) : (
        <form onSubmit={save} className="mt-4 space-y-4 text-sm font-medium text-slate-700">
          <label className="block">
            Full name
            <input required value={fullName} onChange={(e) => setFullName(e.target.value)} className={INPUT} />
          </label>
          <label className="block">
            Roll number
            <input value={rollNumber} onChange={(e) => setRollNumber(e.target.value)} className={`${INPUT} uppercase`} />
          </label>
          <label className="block">
            College
            <select
              required
              value={collegeId}
              onChange={(e) => {
                setCollegeId(e.target.value);
                setBranchId('');
                setSemester('');
              }}
              className={INPUT}
            >
              <option value="" disabled>Select college</option>
              {colleges.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
              <option value={NEW}>+ Add your college</option>
            </select>
          </label>

          {collegeId === NEW ? (
            <div className="space-y-2">
              <label className="block">
                College name
                <input maxLength={100} value={collegeName} onChange={(e) => setCollegeName(e.target.value)} className={INPUT} />
              </label>
              <button type="button" disabled={saving || collegeName.trim().length < 3} onClick={addCollege} className={BUTTON}>
                Add college
              </button>
            </div>
          ) : (
            college && (
              <>
                <label className="block">
                  Branch
                  <select
                    required
                    value={branchId}
                    onChange={(e) => {
                      setBranchId(e.target.value);
                      setSemester('');
                    }}
                    className={INPUT}
                  >
                    <option value="" disabled>Select branch</option>
                    {branchOptions.map((b) => (
                      <option key={b.id} value={b.id}>{b.code} — {b.name}</option>
                    ))}
                    {!isOfficial && <option value={NEW}>+ Add your branch</option>}
                  </select>
                </label>
                {branchId === NEW && (
                  <div className="space-y-2">
                    <label className="block">
                      Branch name
                      <input maxLength={60} placeholder="e.g. Information Technology" value={branchName} onChange={(e) => setBranchName(e.target.value)} className={INPUT} />
                    </label>
                    <button type="button" disabled={saving || branchName.trim().length < 2} onClick={addBranch} className={BUTTON}>
                      Add branch
                    </button>
                  </div>
                )}
                <label className="block">
                  Semester
                  <select required disabled={!branchId || branchId === NEW} value={semester} onChange={(e) => setSemester(e.target.value)} className={INPUT}>
                    <option value="" disabled>Select semester</option>
                    {semesterOptions.map((n) => (
                      <option key={n} value={n}>Semester {n}</option>
                    ))}
                  </select>
                </label>
                {ready && !isOfficial && (
                  <label className="block">
                    Section
                    <select value={section} onChange={(e) => setSection(e.target.value)} className={INPUT}>
                      {Array.from(new Set([...SECTIONS, ...matches.map((c) => c.section)])).map((x) => (
                        <option key={x} value={x}>Section {x}</option>
                      ))}
                    </select>
                  </label>
                )}
                {ready && isOfficial && matches.length > 1 && (
                  <label className="block">
                    Section
                    <select value={selected?.id} onChange={(e) => setClassId(e.target.value)} className={INPUT}>
                      {matches.map((c) => (
                        <option key={c.id} value={c.id}>Section {c.section} ({c.academic_year})</option>
                      ))}
                    </select>
                  </label>
                )}
                {creating && (
                  <>
                    <p className="font-normal text-slate-500">
                      No timetable for this class yet. Create it, then add subjects and timetable below.
                    </p>
                    <label className="block">
                      Semester start date
                      <input type="date" required value={startDate} onChange={(e) => setStartDate(e.target.value)} className={INPUT} />
                    </label>
                  </>
                )}
                <button type="submit" disabled={saving || !ready} className={BUTTON}>
                  {creating ? 'Create class' : 'Save'}
                </button>
              </>
            )
          )}
        </form>
      )}
    </div>
  );
}
