import { CalendarOff, Loader2, Pencil, Plus, Trash2 } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import {
  createHoliday,
  deleteHoliday,
  listHolidays,
  updateHoliday,
} from '../../lib/attendanceService.ts';
import { DEFAULT_COLLEGE_TIMEZONE } from '../../lib/supabase.ts';
import { formatReadableDate, getTodayInTimezone } from '../../shared/attendanceMath.ts';
import type { Holiday } from '../../types/database.ts';
import { EmptyState, ErrorBanner } from '../ui/EmptyState.tsx';
import { LoadingState } from '../ui/LoadingState.tsx';
import { Modal } from '../ui/Modal.tsx';

interface HolidaysManagerProps {
  adminId: string;
  onNotify: (type: 'success' | 'error' | 'info', message: string) => void;
}

export function HolidaysManager({ adminId, onNotify }: HolidaysManagerProps) {
  const [holidays, setHolidays] = useState<Holiday[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Holiday | null>(null);
  const [holidayDate, setHolidayDate] = useState(() =>
    getTodayInTimezone(DEFAULT_COLLEGE_TIMEZONE),
  );
  const [name, setName] = useState('');
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<Holiday | null>(null);
  const [deleting, setDeleting] = useState(false);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      setHolidays(await listHolidays());
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load holidays.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const openCreate = () => {
    setEditing(null);
    setHolidayDate(getTodayInTimezone(DEFAULT_COLLEGE_TIMEZONE));
    setName('');
    setReason('');
    setModalOpen(true);
  };

  const openEdit = (holiday: Holiday) => {
    setEditing(holiday);
    setHolidayDate(holiday.holiday_date);
    setName(holiday.name);
    setReason(holiday.reason ?? '');
    setModalOpen(true);
  };

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    if (!holidayDate || !name.trim()) return;
    setSaving(true);
    try {
      if (editing) {
        const updated = await updateHoliday(editing.id, {
          holiday_date: holidayDate,
          name,
          reason,
        });
        setHolidays((prev) =>
          prev
            .map((h) => (h.id === updated.id ? updated : h))
            .sort((a, b) => b.holiday_date.localeCompare(a.holiday_date)),
        );
        onNotify(
          'success',
          `Updated holiday "${updated.name}". Attendance records on that date are locked and excluded.`,
        );
      } else {
        const created = await createHoliday({
          holiday_date: holidayDate,
          name,
          reason,
          created_by: adminId,
        });
        setHolidays((prev) =>
          [created, ...prev].sort((a, b) => b.holiday_date.localeCompare(a.holiday_date)),
        );
        onNotify(
          'success',
          `Declared holiday "${created.name}". Any existing classes on this date are locked and excluded from calculations.`,
        );
      }
      setModalOpen(false);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Could not save holiday.');
    } finally {
      setSaving(false);
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await deleteHoliday(deleteTarget.id);
      setHolidays((prev) => prev.filter((h) => h.id !== deleteTarget.id));
      onNotify('success', `Removed holiday "${deleteTarget.name}".`);
      setDeleteTarget(null);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Could not delete holiday.');
    } finally {
      setDeleting(false);
    }
  };

  if (loading) return <LoadingState rows={4} />;

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <p className="text-sm text-slate-500">
          Declared holidays never count as Present or Absent, are excluded from all percentages, and
          lock any previously generated attendance on that date.
        </p>
        <button
          type="button"
          onClick={openCreate}
          className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg bg-[#1D4ED8] px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-[#1E40AF] whitespace-nowrap shrink-0"
        >
          <Plus className="h-4 w-4" />
          Add holiday
        </button>
      </div>

      {error && <ErrorBanner message={error} onRetry={load} />}

      {holidays.length === 0 ? (
        <EmptyState
          icon={<CalendarOff className="h-5 w-5" />}
          title="No holidays declared"
          description="Add official college holidays, festival breaks, or emergency closures to exclude them from attendance."
          action={
            <button
              type="button"
              onClick={openCreate}
              className="min-h-[44px] rounded-lg bg-[#1D4ED8] px-4 py-2 text-sm font-semibold text-white hover:bg-[#1E40AF]"
            >
              Add first holiday
            </button>
          }
        />
      ) : (
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
          <div className="divide-y divide-slate-100">
            {holidays.map((holiday) => (
              <div
                key={holiday.id}
                className="flex items-center justify-between gap-4 px-5 py-4 hover:bg-slate-50/70"
              >
                <div className="min-w-0">
                  <p className="font-mono text-xs font-medium text-indigo-700 tabular-nums">
                    {formatReadableDate(holiday.holiday_date)}
                  </p>
                  <p className="mt-0.5 truncate text-sm font-semibold text-slate-900">
                    {holiday.name}
                  </p>
                  {holiday.reason && (
                    <p className="mt-0.5 truncate text-xs text-slate-500">{holiday.reason}</p>
                  )}
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => openEdit(holiday)}
                    aria-label={`Edit ${holiday.name}`}
                    className="flex min-h-[40px] min-w-[40px] items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900"
                  >
                    <Pencil className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeleteTarget(holiday)}
                    aria-label={`Delete ${holiday.name}`}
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
        title={editing ? 'Edit holiday' : 'Declare holiday'}
        description="Adding a holiday retroactively locks existing attendance rows for that date and excludes them from totals."
        onClose={() => setModalOpen(false)}
      >
        <form onSubmit={handleSave} className="space-y-4">
          <div>
            <label htmlFor="hol-date" className="block text-sm font-medium text-slate-700">
              Holiday date
            </label>
            <input
              id="hol-date"
              type="date"
              required
              value={holidayDate}
              onChange={(e) => setHolidayDate(e.target.value)}
              className="mt-1.5 block min-h-[44px] w-full rounded-lg border border-slate-300 px-3.5 text-sm text-slate-900 focus:border-[#1D4ED8] focus:outline-none"
            />
          </div>
          <div>
            <label htmlFor="hol-name" className="block text-sm font-medium text-slate-700">
              Holiday name
            </label>
            <input
              id="hol-name"
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Republic Day, Sankranti, College Fest"
              className="mt-1.5 block min-h-[44px] w-full rounded-lg border border-slate-300 px-3.5 text-sm text-slate-900 focus:border-[#1D4ED8] focus:outline-none"
            />
          </div>
          <div>
            <label htmlFor="hol-reason" className="block text-sm font-medium text-slate-700">
              Reason / note <span className="font-normal text-slate-400">(optional)</span>
            </label>
            <textarea
              id="hol-reason"
              rows={2}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Optional circular reference or note"
              className="mt-1.5 block w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 focus:border-[#1D4ED8] focus:outline-none"
            />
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
              {editing ? 'Save changes' : 'Add holiday'}
            </button>
          </div>
        </form>
      </Modal>

      <Modal
        open={Boolean(deleteTarget)}
        title="Remove holiday"
        description={`Removing "${deleteTarget?.name}" (${deleteTarget?.holiday_date}) unlocks that date so regular scheduled classes count again.`}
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
            Remove
          </button>
        </div>
      </Modal>
    </div>
  );
}
