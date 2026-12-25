import { supabase } from '../../lib/supabase.ts';
import { GraduationCap, Loader2, Pencil, Plus, Trash2 } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import {
  createAcademicClass,
  deleteAcademicClass,
  listAcademicClasses,
  listBranches,
  updateAcademicClass,
} from '../../lib/attendanceService.ts';
import { DEFAULT_COLLEGE_TIMEZONE } from '../../lib/supabase.ts';
import { COMMON_TIMEZONES, getTodayInTimezone } from '../../shared/attendanceMath.ts';
import type { AcademicClass, Branch } from '../../types/database.ts';
import { EmptyState, ErrorBanner } from '../ui/EmptyState.tsx';
import { LoadingState } from '../ui/LoadingState.tsx';
import { Modal } from '../ui/Modal.tsx';

interface ClassesManagerProps {
  onNotify: (type: 'success' | 'error' | 'info', message: string) => void;
}

function ClassCode({ id }: { id: string }) {
  const [code, setCode] = useState<string | null>(null);
  useEffect(() => {
    supabase.rpc('get_class_code', { p_class: id }).then(({ data }) => setCode(data ?? null));
  }, [id]);
  if (!code) return null;
  const link = `${window.location.origin}${import.meta.env.BASE_URL}?join=${code}`;
  const invite = async () => {
    const text = `Open this link and sign in to see our class timetable:\n${link}`;
    try {
      if (navigator.share) await navigator.share({ text });
      else {
        await navigator.clipboard.writeText(text);
        window.alert('Invite link copied.');
      }
    } catch {
      // share sheet closed
    }
  };
  return (
    <span className="block text-xs">
      <span className="font-mono">Code: {code}</span>{' '}
      <button type="button" onClick={invite} className="min-h-[40px] px-2 font-semibold text-[#1D4ED8]">
        Share link
      </button>
    </span>
  );
}

export function ClassesManager({ onNotify }: ClassesManagerProps) {
  const [branches, setBranches] = useState<Branch[]>([]);
  const [classes, setClasses] = useState<AcademicClass[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filterBranchId, setFilterBranchId] = useState('all');

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<AcademicClass | null>(null);
  const [branchId, setBranchId] = useState('');
  const [academicYear, setAcademicYear] = useState('2026-27');
  const [yearOfStudy, setYearOfStudy] = useState(2);
  const [semester, setSemester] = useState(3);
  const [section, setSection] = useState('A');
  const [semesterStartDate, setSemesterStartDate] = useState(() =>
    getTodayInTimezone(DEFAULT_COLLEGE_TIMEZONE),
  );
  const [timezone, setTimezone] = useState(DEFAULT_COLLEGE_TIMEZONE);
  const [saving, setSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<AcademicClass | null>(null);
  const [deleting, setDeleting] = useState(false);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const [b, c] = await Promise.all([listBranches(), listAcademicClasses()]);
      setBranches(b);
      setClasses(c.filter((item) => !item.is_private));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load academic classes.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const filtered =
    filterBranchId === 'all' ? classes : classes.filter((c) => c.branch_id === filterBranchId);

  const openCreate = () => {
    setEditing(null);
    setBranchId(branches[0]?.id ?? '');
    setAcademicYear('2026-27');
    setYearOfStudy(2);
    setSemester(3);
    setSection('A');
    setSemesterStartDate(getTodayInTimezone(DEFAULT_COLLEGE_TIMEZONE));
    setTimezone(DEFAULT_COLLEGE_TIMEZONE);
    setModalOpen(true);
  };

  const openEdit = (cls: AcademicClass) => {
    setEditing(cls);
    setBranchId(cls.branch_id);
    setAcademicYear(cls.academic_year);
    setYearOfStudy(cls.year_of_study);
    setSemester(cls.semester);
    setSection(cls.section);
    setSemesterStartDate(cls.semester_start_date);
    setTimezone(cls.timezone);
    setModalOpen(true);
  };

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    if (!branchId) {
      onNotify('error', 'Please create and select a branch first.');
      return;
    }
    setSaving(true);
    try {
      const payload = {
        branch_id: branchId,
        academic_year: academicYear,
        year_of_study: yearOfStudy,
        semester,
        section,
        semester_start_date: semesterStartDate,
        timezone,
      };
      if (editing) {
        const updated = await updateAcademicClass(editing.id, payload);
        setClasses((prev) => prev.map((c) => (c.id === updated.id ? updated : c)));
        onNotify('success', 'Academic class updated.');
      } else {
        const created = await createAcademicClass(payload);
        setClasses((prev) => [created, ...prev]);
        onNotify('success', 'Academic class created.');
      }
      setModalOpen(false);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Could not save academic class.');
    } finally {
      setSaving(false);
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await deleteAcademicClass(deleteTarget.id);
      setClasses((prev) => prev.filter((c) => c.id !== deleteTarget.id));
      onNotify('success', 'Academic class deleted.');
      setDeleteTarget(null);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Could not delete class.');
    } finally {
      setDeleting(false);
    }
  };

  if (loading) return <LoadingState rows={5} />;

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div className="flex flex-wrap items-center gap-3">
          <p className="text-sm text-slate-500">
            Configure academic years, semesters, sections, start dates, and college timezone.
          </p>
        </div>
        <button
          type="button"
          onClick={openCreate}
          disabled={branches.length === 0}
          className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg bg-[#1D4ED8] px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-[#1E40AF] disabled:opacity-50 whitespace-nowrap shrink-0"
        >
          <Plus className="h-4 w-4" />
          Add class
        </button>
      </div>

      {error && <ErrorBanner message={error} onRetry={load} />}

      {branches.length > 0 && (
        <div className="flex items-center gap-3">
          <label htmlFor="class-branch-filter" className="text-xs font-medium text-slate-500">
            Filter branch
          </label>
          <select
            id="class-branch-filter"
            value={filterBranchId}
            onChange={(e) => setFilterBranchId(e.target.value)}
            className="min-h-[40px] rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-[#1D4ED8] focus:outline-none"
          >
            <option value="all">All branches</option>
            {branches.map((b) => (
              <option key={b.id} value={b.id}>
                {b.code} — {b.name}
              </option>
            ))}
          </select>
        </div>
      )}

      {filtered.length === 0 ? (
        <EmptyState
          icon={<GraduationCap className="h-5 w-5" />}
          title={branches.length === 0 ? 'Add a branch first' : 'No academic classes configured'}
          description={
            branches.length === 0
              ? 'Create at least one engineering branch before defining academic years, semesters, and sections.'
              : 'Create a class section (e.g. CSE · 2026-27 · Sem 3 · Sec A) to assign subjects and configure its semester timetable.'
          }
          action={
            branches.length > 0 ? (
              <button
                type="button"
                onClick={openCreate}
                className="min-h-[44px] rounded-lg bg-[#1D4ED8] px-4 py-2 text-sm font-semibold text-white hover:bg-[#1E40AF]"
              >
                Create first class
              </button>
            ) : undefined
          }
        />
      ) : (
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[680px] text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-600">
                <tr>
                  <th className="px-4 py-3">Branch</th>
                  <th className="px-4 py-3">Academic year</th>
                  <th className="px-4 py-3">Year / Sem / Sec</th>
                  <th className="px-4 py-3">Semester start</th>
                  <th className="px-4 py-3">Timezone</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((cls) => (
                  <tr key={cls.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3 font-mono text-xs font-semibold text-[#1D4ED8]">
                      {cls.branches?.code ?? '—'}
                    </td>
                    <td className="px-4 py-3 font-mono text-xs text-slate-700 tabular-nums">
                      {cls.academic_year}
                    </td>
                    <td className="px-4 py-3 font-medium text-slate-900">
                      Year {cls.year_of_study} · Sem {cls.semester} · Sec {cls.section}
                        <ClassCode id={cls.id} />
                    </td>
                    <td className="px-4 py-3 font-mono text-xs text-slate-600 tabular-nums">
                      {cls.semester_start_date}
                    </td>
                    <td className="px-4 py-3 font-mono text-xs text-slate-600">{cls.timezone}</td>
                    <td className="px-4 py-3">
                      <div className="flex items-center justify-end gap-1">
                        <button
                          type="button"
                          onClick={() => openEdit(cls)}
                          aria-label="Edit class"
                          className="flex min-h-[40px] min-w-[40px] items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900"
                        >
                          <Pencil className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(cls)}
                          aria-label="Delete class"
                          className="flex min-h-[40px] min-w-[40px] items-center justify-center rounded-lg text-slate-500 hover:bg-red-50 hover:text-red-700"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <Modal
        open={modalOpen}
        title={editing ? 'Edit academic class' : 'Add academic class'}
        description="Automatic attendance generates from Semester Start Date up to today in the configured timezone."
        onClose={() => setModalOpen(false)}
      >
        <form onSubmit={handleSave} className="space-y-4">
          <div>
            <label htmlFor="cls-branch" className="block text-sm font-medium text-slate-700">
              Branch
            </label>
            <select
              id="cls-branch"
              required
              value={branchId}
              onChange={(e) => setBranchId(e.target.value)}
              className="mt-1 block min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-[#1D4ED8] focus:outline-none"
            >
              {branches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.code} — {b.name}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="cls-acad-year" className="block text-sm font-medium text-slate-700">
                Academic year
              </label>
              <input
                id="cls-acad-year"
                type="text"
                required
                value={academicYear}
                onChange={(e) => setAcademicYear(e.target.value)}
                placeholder="e.g. 2026-27"
                className="mt-1 block min-h-[44px] w-full rounded-lg border border-slate-300 px-3 text-sm text-slate-900 focus:border-[#1D4ED8] focus:outline-none"
              />
            </div>
            <div>
              <label htmlFor="cls-sec" className="block text-sm font-medium text-slate-700">
                Section
              </label>
              <input
                id="cls-sec"
                type="text"
                required
                maxLength={10}
                value={section}
                onChange={(e) => setSection(e.target.value)}
                placeholder="e.g. A, B, C"
                className="mt-1 block min-h-[44px] w-full rounded-lg border border-slate-300 px-3 uppercase text-sm text-slate-900 focus:border-[#1D4ED8] focus:outline-none"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label htmlFor="cls-year" className="block text-sm font-medium text-slate-700">
                Year of study
              </label>
              <select
                id="cls-year"
                value={yearOfStudy}
                onChange={(e) => setYearOfStudy(Number(e.target.value))}
                className="mt-1 block min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-[#1D4ED8] focus:outline-none"
              >
                {[1, 2, 3, 4].map((y) => (
                  <option key={y} value={y}>
                    Year {y}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="cls-sem" className="block text-sm font-medium text-slate-700">
                Semester
              </label>
              <select
                id="cls-sem"
                value={semester}
                onChange={(e) => setSemester(Number(e.target.value))}
                className="mt-1 block min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-[#1D4ED8] focus:outline-none"
              >
                {[1, 2, 3, 4, 5, 6, 7, 8].map((s) => (
                  <option key={s} value={s}>
                    Semester {s}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="cls-start" className="block text-sm font-medium text-slate-700">
                Semester start date
              </label>
              <input
                id="cls-start"
                type="date"
                required
                value={semesterStartDate}
                onChange={(e) => setSemesterStartDate(e.target.value)}
                className="mt-1 block min-h-[44px] w-full rounded-lg border border-slate-300 px-3 text-sm text-slate-900 focus:border-[#1D4ED8] focus:outline-none"
              />
            </div>
            <div>
              <label htmlFor="cls-tz" className="block text-sm font-medium text-slate-700">
                College timezone
              </label>
              <select
                id="cls-tz"
                value={timezone}
                onChange={(e) => setTimezone(e.target.value)}
                className="mt-1 block min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-[#1D4ED8] focus:outline-none"
              >
                {COMMON_TIMEZONES.map((tz) => (
                  <option key={tz} value={tz}>
                    {tz}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="min-h-[44px] rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-[#1D4ED8] px-4 py-2 text-sm font-semibold text-white hover:bg-[#1E40AF] disabled:opacity-60"
            >
              {saving && <Loader2 className="h-4 w-4 animate-spin" />}
              {editing ? 'Save changes' : 'Create class'}
            </button>
          </div>
        </form>
      </Modal>

      <Modal
        open={Boolean(deleteTarget)}
        title="Delete academic class"
        description="Deleting this class will also remove its assigned subjects, timetable slots, and student attendance records."
        onClose={() => setDeleteTarget(null)}
        maxWidthClass="max-w-md"
      >
        <div className="flex justify-end gap-2">
          <button
            type="button"
            onClick={() => setDeleteTarget(null)}
            className="min-h-[44px] rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={confirmDelete}
            disabled={deleting}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-red-700 px-4 py-2 text-sm font-semibold text-white hover:bg-red-800 disabled:opacity-60"
          >
            {deleting && <Loader2 className="h-4 w-4 animate-spin" />}
            Delete class
          </button>
        </div>
      </Modal>
    </div>
  );
}
