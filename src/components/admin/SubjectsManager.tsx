import { BookOpen, Loader2, Pencil, Plus, Trash2 } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import {
  createSubject,
  deleteSubject,
  listAcademicClasses,
  listSubjects,
  updateSubject,
} from '../../lib/attendanceService.ts';
import { formatClassLabel } from '../../shared/attendanceMath.ts';
import type { AcademicClass, Subject } from '../../types/database.ts';
import { EmptyState, ErrorBanner } from '../ui/EmptyState.tsx';
import { LoadingState } from '../ui/LoadingState.tsx';
import { Modal } from '../ui/Modal.tsx';

interface SubjectsManagerProps {
  onNotify: (type: 'success' | 'error' | 'info', message: string) => void;
}

export function SubjectsManager({ onNotify }: SubjectsManagerProps) {
  const [classes, setClasses] = useState<AcademicClass[]>([]);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [selectedClassId, setSelectedClassId] = useState<string>('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Subject | null>(null);
  const [classId, setClassId] = useState('');
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [facultyName, setFacultyName] = useState('');
  const [credits, setCredits] = useState('3');
  const [saving, setSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<Subject | null>(null);
  const [deleting, setDeleting] = useState(false);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const [cls, subs] = await Promise.all([listAcademicClasses(), listSubjects()]);
      setClasses(cls);
      setSubjects(subs);
      if (!selectedClassId && cls.length > 0) {
        setSelectedClassId(cls[0].id);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load subjects.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const visibleSubjects = selectedClassId
    ? subjects.filter((s) => s.class_id === selectedClassId)
    : subjects;

  const openCreate = () => {
    setEditing(null);
    setClassId(selectedClassId || classes[0]?.id || '');
    setCode('');
    setName('');
    setFacultyName('');
    setCredits('3');
    setModalOpen(true);
  };

  const openEdit = (subject: Subject) => {
    setEditing(subject);
    setClassId(subject.class_id);
    setCode(subject.code);
    setName(subject.name);
    setFacultyName(subject.faculty_name ?? '');
    setCredits(subject.credits ? String(subject.credits) : '');
    setModalOpen(true);
  };

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    if (!classId || !code.trim() || !name.trim()) return;
    setSaving(true);
    try {
      const parsedCredits = credits.trim() ? Number(credits) : null;
      const payload = {
        class_id: classId,
        code,
        name,
        faculty_name: facultyName,
        credits: parsedCredits && Number.isFinite(parsedCredits) ? parsedCredits : null,
      };
      if (editing) {
        const updated = await updateSubject(editing.id, payload);
        setSubjects((prev) => prev.map((s) => (s.id === updated.id ? updated : s)));
        onNotify('success', `Updated subject ${updated.code}.`);
      } else {
        const created = await createSubject(payload);
        setSubjects((prev) => [...prev, created].sort((a, b) => a.code.localeCompare(b.code)));
        onNotify('success', `Assigned subject ${created.code}.`);
      }
      setModalOpen(false);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Could not save subject.');
    } finally {
      setSaving(false);
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await deleteSubject(deleteTarget.id);
      setSubjects((prev) => prev.filter((s) => s.id !== deleteTarget.id));
      onNotify('success', `Deleted subject ${deleteTarget.code}.`);
      setDeleteTarget(null);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Could not delete subject.');
    } finally {
      setDeleting(false);
    }
  };

  if (loading) return <LoadingState rows={5} />;

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <p className="text-sm text-slate-500">
          Create subjects and assign them to specific branches, academic years, semesters, and
          sections.
        </p>
        <button
          type="button"
          onClick={openCreate}
          disabled={classes.length === 0}
          className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg bg-[#1D4ED8] px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-[#1E40AF] disabled:opacity-50 whitespace-nowrap shrink-0"
        >
          <Plus className="h-4 w-4" />
          Add subject
        </button>
      </div>

      {error && <ErrorBanner message={error} onRetry={load} />}

      {classes.length > 0 && (
        <div className="flex flex-wrap items-center gap-3">
          <label htmlFor="sub-class-select" className="text-xs font-medium text-slate-500">
            Class section
          </label>
          <select
            id="sub-class-select"
            value={selectedClassId}
            onChange={(e) => setSelectedClassId(e.target.value)}
            className="min-h-[42px] max-w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-[#1D4ED8] focus:outline-none"
          >
            {classes.map((cls) => (
              <option key={cls.id} value={cls.id}>
                {formatClassLabel(cls)} ({cls.academic_year})
              </option>
            ))}
          </select>
        </div>
      )}

      {classes.length === 0 ? (
        <EmptyState
          icon={<BookOpen className="h-5 w-5" />}
          title="No academic classes yet"
          description="Create an academic class (branch, year, semester, and section) before assigning subjects."
        />
      ) : visibleSubjects.length === 0 ? (
        <EmptyState
          icon={<BookOpen className="h-5 w-5" />}
          title="No subjects assigned to this class"
          description="Add subjects for this semester so you can place them inside the Monday–Friday timetable."
          action={
            <button
              type="button"
              onClick={openCreate}
              className="min-h-[44px] rounded-lg bg-[#1D4ED8] px-4 py-2 text-sm font-semibold text-white hover:bg-[#1E40AF]"
            >
              Assign first subject
            </button>
          }
        />
      ) : (
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
          <div className="divide-y divide-slate-100">
            {visibleSubjects.map((subject) => (
              <div
                key={subject.id}
                className="flex items-center justify-between gap-4 px-5 py-4 hover:bg-slate-50/70"
              >
                <div className="min-w-0">
                  <p className="font-mono text-xs font-semibold text-[#1D4ED8]">
                    {subject.code}
                    {subject.credits ? ` · ${subject.credits} cr` : ''}
                  </p>
                  <p className="mt-0.5 truncate text-sm font-medium text-slate-900">
                    {subject.name}
                  </p>
                  {subject.faculty_name && (
                    <p className="mt-0.5 truncate text-xs text-slate-500">
                      Faculty: {subject.faculty_name}
                    </p>
                  )}
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => openEdit(subject)}
                    aria-label={`Edit ${subject.code}`}
                    className="flex min-h-[40px] min-w-[40px] items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900"
                  >
                    <Pencil className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeleteTarget(subject)}
                    aria-label={`Delete ${subject.code}`}
                    className="flex min-h-[40px] min-w-[40px] items-center justify-center rounded-lg text-slate-500 hover:bg-red-50 hover:text-red-700"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      <Modal
        open={modalOpen}
        title={editing ? 'Edit subject' : 'Add & assign subject'}
        description="Subject codes must be unique within the selected class."
        onClose={() => setModalOpen(false)}
      >
        <form onSubmit={handleSave} className="space-y-4">
          <div>
            <label htmlFor="sub-class" className="block text-sm font-medium text-slate-700">
              Assign to class
            </label>
            <select
              id="sub-class"
              required
              value={classId}
              onChange={(e) => setClassId(e.target.value)}
              className="mt-1.5 block min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-[#1D4ED8] focus:outline-none"
            >
              {classes.map((cls) => (
                <option key={cls.id} value={cls.id}>
                  {formatClassLabel(cls)} ({cls.academic_year})
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div>
              <label htmlFor="sub-code" className="block text-sm font-medium text-slate-700">
                Subject code
              </label>
              <input
                id="sub-code"
                type="text"
                required
                value={code}
                onChange={(e) => setCode(e.target.value)}
                placeholder="e.g. CS301"
                className="mt-1.5 block min-h-[44px] w-full rounded-lg border border-slate-300 px-3.5 font-mono text-sm uppercase text-slate-900 placeholder:font-sans placeholder:normal-case focus:border-[#1D4ED8] focus:outline-none"
              />
            </div>
            <div className="sm:col-span-2">
              <label htmlFor="sub-name" className="block text-sm font-medium text-slate-700">
                Subject name
              </label>
              <input
                id="sub-name"
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Data Structures & Algorithms"
                className="mt-1.5 block min-h-[44px] w-full rounded-lg border border-slate-300 px-3.5 text-sm text-slate-900 focus:border-[#1D4ED8] focus:outline-none"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div className="sm:col-span-2">
              <label htmlFor="sub-faculty" className="block text-sm font-medium text-slate-700">
                Faculty name <span className="font-normal text-slate-400">(optional)</span>
              </label>
              <input
                id="sub-faculty"
                type="text"
                value={facultyName}
                onChange={(e) => setFacultyName(e.target.value)}
                placeholder="e.g. Dr. Ramesh Kumar"
                className="mt-1.5 block min-h-[44px] w-full rounded-lg border border-slate-300 px-3.5 text-sm text-slate-900 focus:border-[#1D4ED8] focus:outline-none"
              />
            </div>
            <div>
              <label htmlFor="sub-credits" className="block text-sm font-medium text-slate-700">
                Credits
              </label>
              <input
                id="sub-credits"
                type="number"
                min={1}
                max={10}
                value={credits}
                onChange={(e) => setCredits(e.target.value)}
                className="mt-1.5 block min-h-[44px] w-full rounded-lg border border-slate-300 px-3.5 font-mono text-sm text-slate-900 tabular-nums focus:border-[#1D4ED8] focus:outline-none"
              />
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
              className="inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-[#1D4ED8] px-5 py-2 text-sm font-semibold text-white hover:bg-[#1E40AF] disabled:opacity-60"
            >
              {saving && <Loader2 className="h-4 w-4 animate-spin" />}
              {editing ? 'Save changes' : 'Save subject'}
            </button>
          </div>
        </form>
      </Modal>

      <Modal
        open={Boolean(deleteTarget)}
        title="Delete subject"
        description={`Deleting ${deleteTarget?.code} removes any timetable slots and attendance linked to this subject.`}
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
            Delete
          </button>
        </div>
      </Modal>
    </div>
  );
}
