import { Loader2 } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { listAcademicClasses, listColleges, updateStudentAcademicSetup } from '../../lib/attendanceService.ts';
import { supabase } from '../../lib/supabase.ts';
import { formatClassLabel } from '../../shared/attendanceMath.ts';
import type { AcademicClass, College, Profile } from '../../types/database.ts';
import { ErrorBanner } from '../ui/EmptyState.tsx';

interface OnboardingViewProps {
  profile: Profile;
  todayStr: string;
  onComplete: (updated: Profile | null) => void;
}

const INPUT = 'mt-1 block min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3 text-sm';
const BUTTON = 'min-h-[44px] w-full rounded-lg bg-[#1D4ED8] px-4 text-sm font-semibold text-white disabled:opacity-50';
const NEW = 'new';

/** Profile setup: college first, then a class (timetable) of that college. */
export function OnboardingView({ profile, todayStr, onComplete }: OnboardingViewProps) {
  const [colleges, setColleges] = useState<College[]>([]);
  const [classes, setClasses] = useState<AcademicClass[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [fullName, setFullName] = useState(profile.full_name || '');
  const [rollNumber, setRollNumber] = useState(profile.roll_number || '');
  const [collegeId, setCollegeId] = useState(profile.academic_classes?.college_id ?? '');
  const [classId, setClassId] = useState(profile.class_id ?? '');
  const [collegeName, setCollegeName] = useState('');
  const [title, setTitle] = useState('');
  const [startDate, setStartDate] = useState(todayStr);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const [cols, cls] = await Promise.all([listColleges(), listAcademicClasses()]);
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
  const collegeClasses = classes.filter((c) => c.college_id === collegeId);
  const creating = classId === NEW;

  const save = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      if (creating) {
        const { error: rpcError } = await supabase.rpc('create_class', {
          p_college: collegeId,
          p_title: title,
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
        const selected = collegeClasses.find((c) => c.id === classId);
        if (!selected) throw new Error('Select your class.');
        onComplete(
          await updateStudentAcademicSetup({
            userId: profile.id,
            fullName,
            rollNumber,
            branchId: selected.branch_id,
            classId,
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
      setClassId('');
      setCollegeName('');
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
                setClassId('');
              }}
              className={INPUT}
            >
              <option value="" disabled>Select college</option>
              {colleges.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
              <option value={NEW}>My college is not listed</option>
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
                  Class timetable
                  <select required value={classId} onChange={(e) => setClassId(e.target.value)} className={INPUT}>
                    <option value="" disabled>Select class</option>
                    {collegeClasses.map((c) => (
                      <option key={c.id} value={c.id}>
                        {formatClassLabel({ ...c, colleges: null })}
                        {c.academic_year ? ` (${c.academic_year})` : ''}
                      </option>
                    ))}
                    {!college.is_official && <option value={NEW}>Create my class timetable</option>}
                  </select>
                </label>
                {creating && (
                  <>
                    <label className="block">
                      Class name
                      <input required minLength={3} maxLength={60} placeholder="e.g. CSE 3rd year A" value={title} onChange={(e) => setTitle(e.target.value)} className={INPUT} />
                    </label>
                    <label className="block">
                      Semester start date
                      <input type="date" required value={startDate} onChange={(e) => setStartDate(e.target.value)} className={INPUT} />
                    </label>
                  </>
                )}
                <button type="submit" disabled={saving} className={BUTTON}>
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
