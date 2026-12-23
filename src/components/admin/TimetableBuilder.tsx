import { CalendarClock, Loader2, Plus, Trash2 } from 'lucide-react';
import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  deleteTimetableSlot,
  listAcademicClasses,
  listSubjects,
  listTimetable,
  upsertTimetableSlot,
} from '../../lib/attendanceService.ts';
import {
  WORKING_DAYS,
  formatClassLabel,
  formatShortTime,
} from '../../shared/attendanceMath.ts';
import type { AcademicClass, Subject, TimetableSlot } from '../../types/database.ts';
import { EmptyState, ErrorBanner } from '../ui/EmptyState.tsx';
import { LoadingState } from '../ui/LoadingState.tsx';
import { Modal } from '../ui/Modal.tsx';

const DEFAULT_PERIOD_TIMES: Record<number, { start: string; end: string }> = {
  1: { start: '09:00', end: '09:50' },
  2: { start: '09:50', end: '10:40' },
  3: { start: '10:55', end: '11:45' },
  4: { start: '11:45', end: '12:35' },
  5: { start: '13:30', end: '14:20' },
  6: { start: '14:20', end: '15:10' },
  7: { start: '15:20', end: '16:10' },
  8: { start: '16:10', end: '17:00' },
};

interface TimetableBuilderProps {
  onNotify: (type: 'success' | 'error' | 'info', message: string) => void;
}

export function TimetableBuilder({ onNotify }: TimetableBuilderProps) {
  const [classes, setClasses] = useState<AcademicClass[]>([]);
  const [selectedClassId, setSelectedClassId] = useState('');
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [slots, setSlots] = useState<TimetableSlot[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingGrid, setLoadingGrid] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Mobile day selector
  const [activeDay, setActiveDay] = useState<number>(1);

  // Modal state for adding / editing a single period
  const [modalOpen, setModalOpen] = useState(false);
  const [editingSlot, setEditingSlot] = useState<TimetableSlot | null>(null);
  const [dayOfWeek, setDayOfWeek] = useState(1);
  const [periodNumber, setPeriodNumber] = useState(1);
  const [startTime, setStartTime] = useState('09:00');
  const [endTime, setEndTime] = useState('09:50');
  const [subjectId, setSubjectId] = useState('');
  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  useEffect(() => {
    const boot = async () => {
      setLoading(true);
      setError(null);
      try {
        const cls = await listAcademicClasses();
        setClasses(cls);
        if (cls.length > 0) {
          setSelectedClassId(cls[0].id);
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to load classes.');
      } finally {
        setLoading(false);
      }
    };
    boot();
  }, []);

  const loadClassTimetable = async (classId: string) => {
    if (!classId) return;
    setLoadingGrid(true);
    setError(null);
    try {
      const [subs, tt] = await Promise.all([listSubjects(classId), listTimetable(classId)]);
      setSubjects(subs);
      setSlots(tt);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load timetable.');
    } finally {
      setLoadingGrid(false);
    }
  };

  useEffect(() => {
    if (selectedClassId) {
      loadClassTimetable(selectedClassId);
    }
  }, [selectedClassId]);

  const slotLookup = useMemo(() => {
    const map = new Map<string, TimetableSlot>();
    for (const s of slots) {
      map.set(`${s.day_of_week}_${s.period_number}`, s);
    }
    return map;
  }, [slots]);

  const periodNumbers = useMemo(() => {
    const maxFromDb = slots.reduce((max, s) => Math.max(max, s.period_number), 6);
    const total = Math.min(Math.max(maxFromDb, 6), 10);
    return Array.from({ length: total }, (_, idx) => idx + 1);
  }, [slots]);

  const openSlotModal = (day: number, period: number, existing?: TimetableSlot) => {
    if (subjects.length === 0) {
      onNotify('error', 'Assign at least one subject to this class before adding periods.');
      return;
    }
    setEditingSlot(existing ?? null);
    setDayOfWeek(day);
    setPeriodNumber(period);
    const preset = DEFAULT_PERIOD_TIMES[period] ?? { start: '09:00', end: '09:50' };
    setStartTime(existing ? existing.start_time.slice(0, 5) : preset.start);
    setEndTime(existing ? existing.end_time.slice(0, 5) : preset.end);
    setSubjectId(existing ? existing.subject_id : subjects[0].id);
    setModalOpen(true);
  };

  const handleSaveSlot = async (e: FormEvent) => {
    e.preventDefault();
    if (!selectedClassId || !subjectId) return;
    if (endTime <= startTime) {
      onNotify('error', 'End time must be after start time.');
      return;
    }
    setSaving(true);
    try {
      const saved = await upsertTimetableSlot({
        class_id: selectedClassId,
        day_of_week: dayOfWeek,
        period_number: periodNumber,
        start_time: `${startTime}:00`,
        end_time: `${endTime}:00`,
        subject_id: subjectId,
      });
      setSlots((prev) => {
        const filtered = prev.filter(
          (item) =>
            !(
              item.day_of_week === saved.day_of_week &&
              item.period_number === saved.period_number
            ),
        );
        return [...filtered, saved].sort(
          (a, b) => a.day_of_week - b.day_of_week || a.period_number - b.period_number,
        );
      });
      onNotify('success', 'Timetable saved. Matching students receive updates automatically.');
      setModalOpen(false);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to save timetable slot.');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteSlot = async (id: string) => {
    setDeletingId(id);
    try {
      await deleteTimetableSlot(id);
      setSlots((prev) => prev.filter((s) => s.id !== id));
      onNotify('success', 'Removed period from timetable.');
      if (editingSlot?.id === id) setModalOpen(false);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Could not remove period.');
    } finally {
      setDeletingId(null);
    }
  };

  if (loading) return <LoadingState rows={5} />;

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <p className="text-sm text-slate-500">
          Configure Monday–Friday periods once per semester. Updates apply immediately to every
          student in that class.
        </p>
        {classes.length > 0 && (
          <button
            type="button"
            onClick={() => openSlotModal(activeDay, Math.min(periodNumbers.length, 1))}
            disabled={subjects.length === 0}
            className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg bg-[#1D4ED8] px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-[#1E40AF] disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            <Plus className="h-4 w-4" />
            Add period
          </button>
        )}
      </div>

      {error && <ErrorBanner message={error} onRetry={() => loadClassTimetable(selectedClassId)} />}

      {classes.length === 0 ? (
        <EmptyState
          icon={<CalendarClock className="h-5 w-5" />}
          title="No classes configured"
          description="Create an academic class and assign subjects first, then build its Monday–Friday timetable."
        />
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-3">
            <label htmlFor="tt-class-select" className="text-xs font-medium text-slate-500">
              Select class
            </label>
            <select
              id="tt-class-select"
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
            <span className="text-xs text-slate-500 tabular-nums">
              {subjects.length} subjects · {slots.length} periods scheduled
            </span>
          </div>

          {loadingGrid ? (
            <LoadingState rows={5} />
          ) : subjects.length === 0 ? (
            <EmptyState
              icon={<CalendarClock className="h-5 w-5" />}
              title="No subjects assigned to this class"
              description="Go to Subjects and assign subjects to this class before configuring its semester timetable."
            />
          ) : (
            <>
              {/* Mobile Day Selector (Mon–Fri) */}
              <div className="lg:hidden">
                <div className="grid grid-cols-5 gap-1 rounded-lg bg-slate-200/70 p-1">
                  {WORKING_DAYS.map((day) => (
                    <button
                      key={day.value}
                      type="button"
                      onClick={() => setActiveDay(day.value)}
                      className={`min-h-[40px] rounded-md text-xs font-semibold transition-colors ${
                        activeDay === day.value
                          ? 'bg-white text-[#1D4ED8] shadow-sm'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {day.short}
                    </button>
                  ))}
                </div>

                <div className="mt-4 overflow-hidden rounded-xl border border-slate-200 bg-white divide-y divide-slate-100">
                  {periodNumbers.map((period) => {
                    const slot = slotLookup.get(`${activeDay}_${period}`);
                    return (
                      <button
                        key={period}
                        type="button"
                        onClick={() => openSlotModal(activeDay, period, slot)}
                        className="flex w-full items-center justify-between gap-3 px-4 py-3.5 text-left transition-colors hover:bg-slate-50"
                      >
                        <div className="min-w-0">
                          <p className="font-mono text-xs text-slate-500 tabular-nums">
                            Period {period}
                            {slot
                              ? ` · ${formatShortTime(slot.start_time)}–${formatShortTime(slot.end_time)}`
                              : ''}
                          </p>
                          {slot ? (
                            <p className="mt-0.5 truncate text-sm font-semibold text-slate-900">
                              {slot.subjects?.code} · {slot.subjects?.name}
                            </p>
                          ) : (
                            <p className="mt-0.5 text-sm text-slate-400">Tap to assign subject</p>
                          )}
                        </div>
                        <span className="text-xs font-medium text-[#1D4ED8] whitespace-nowrap">
                          {slot ? 'Edit' : 'Assign'}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Desktop Weekly Grid (Mon–Fri × Periods) */}
              <div className="hidden overflow-hidden rounded-xl border border-slate-200 bg-white lg:block">
                <div className="overflow-x-auto">
                  <table className="w-full table-fixed border-collapse text-left text-sm">
                    <thead>
                      <tr className="border-b border-slate-200 bg-slate-50">
                        <th className="w-28 px-4 py-3 text-xs font-semibold text-slate-600">
                          Day
                        </th>
                        {periodNumbers.map((p) => (
                          <th
                            key={p}
                            className="border-l border-slate-200 px-3 py-3 text-xs font-semibold text-slate-600 tabular-nums"
                          >
                            Period {p}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {WORKING_DAYS.map((day) => (
                        <tr key={day.value}>
                          <td className="bg-slate-50/60 px-4 py-3 text-sm font-semibold text-slate-900">
                            {day.label}
                          </td>
                          {periodNumbers.map((period) => {
                            const slot = slotLookup.get(`${day.value}_${period}`);
                            return (
                              <td
                                key={period}
                                className="border-l border-slate-200 p-2 align-top"
                              >
                                <button
                                  type="button"
                                  onClick={() => openSlotModal(day.value, period, slot)}
                                  className={`flex min-h-[78px] w-full flex-col items-start justify-between rounded-lg p-2.5 text-left transition-colors ${
                                    slot
                                      ? 'bg-[#EFF6FF]/60 hover:bg-[#EFF6FF]'
                                      : 'border border-dashed border-slate-200 text-slate-400 hover:border-slate-300 hover:bg-slate-50 hover:text-slate-600'
                                  }`}
                                >
                                  {slot ? (
                                    <>
                                      <div className="w-full">
                                        <p className="font-mono text-xs font-semibold text-[#1D4ED8]">
                                          {slot.subjects?.code}
                                        </p>
                                        <p className="mt-0.5 line-clamp-2 text-xs font-medium text-slate-900">
                                          {slot.subjects?.name}
                                        </p>
                                      </div>
                                      <p className="mt-1.5 font-mono text-[10px] text-slate-500 tabular-nums">
                                        {formatShortTime(slot.start_time)}–{formatShortTime(slot.end_time)}
                                      </p>
                                    </>
                                  ) : (
                                    <span className="m-auto text-xs font-medium">+ Assign</span>
                                  )}
                                </button>
                              </td>
                            );
                          })}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          )}
        </>
      )}

      <Modal
        open={modalOpen}
        title={editingSlot ? 'Edit timetable period' : 'Assign timetable period'}
        description="Saving updates this slot for all students enrolled in this class."
        onClose={() => setModalOpen(false)}
      >
        <form onSubmit={handleSaveSlot} className="space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label htmlFor="slot-day" className="block text-sm font-medium text-slate-700">
                Day
              </label>
              <select
                id="slot-day"
                value={dayOfWeek}
                onChange={(e) => setDayOfWeek(Number(e.target.value))}
                className="mt-1.5 block min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-[#1D4ED8] focus:outline-none"
              >
                {WORKING_DAYS.map((d) => (
                  <option key={d.value} value={d.value}>
                    {d.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="slot-period" className="block text-sm font-medium text-slate-700">
                Period
              </label>
              <select
                id="slot-period"
                value={periodNumber}
                onChange={(e) => {
                  const p = Number(e.target.value);
                  setPeriodNumber(p);
                  if (!editingSlot && DEFAULT_PERIOD_TIMES[p]) {
                    setStartTime(DEFAULT_PERIOD_TIMES[p].start);
                    setEndTime(DEFAULT_PERIOD_TIMES[p].end);
                  }
                }}
                className="mt-1.5 block min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-[#1D4ED8] focus:outline-none"
              >
                {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((p) => (
                  <option key={p} value={p}>
                    Period {p}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label htmlFor="slot-subject" className="block text-sm font-medium text-slate-700">
              Subject
            </label>
            <select
              id="slot-subject"
              required
              value={subjectId}
              onChange={(e) => setSubjectId(e.target.value)}
              className="mt-1.5 block min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-[#1D4ED8] focus:outline-none"
            >
              {subjects.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.code} — {s.name}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label htmlFor="slot-start" className="block text-sm font-medium text-slate-700">
                Start time
              </label>
              <input
                id="slot-start"
                type="time"
                required
                value={startTime}
                onChange={(e) => setStartTime(e.target.value)}
                className="mt-1.5 block min-h-[44px] w-full rounded-lg border border-slate-300 px-3 font-mono text-sm text-slate-900 focus:border-[#1D4ED8] focus:outline-none"
              />
            </div>
            <div>
              <label htmlFor="slot-end" className="block text-sm font-medium text-slate-700">
                End time
              </label>
              <input
                id="slot-end"
                type="time"
                required
                value={endTime}
                onChange={(e) => setEndTime(e.target.value)}
                className="mt-1.5 block min-h-[44px] w-full rounded-lg border border-slate-300 px-3 font-mono text-sm text-slate-900 focus:border-[#1D4ED8] focus:outline-none"
              />
            </div>
          </div>

          <div className="flex items-center justify-between gap-2 pt-2">
            {editingSlot ? (
              <button
                type="button"
                onClick={() => handleDeleteSlot(editingSlot.id)}
                disabled={deletingId === editingSlot.id}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg px-3 text-sm font-medium text-red-700 hover:bg-red-50 disabled:opacity-50"
              >
                <Trash2 className="h-4 w-4" />
                Remove
              </button>
            ) : (
              <span />
            )}

            <div className="flex gap-2">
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
                Save period
              </button>
            </div>
          </div>
        </form>
      </Modal>
    </div>
  );
}
