import { Trash2 } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import {
  createSubject,
  deleteSubject,
  deleteTimetableSlot,
  upsertTimetableSlot,
} from '../../lib/attendanceService.ts';
import { WORKING_DAYS, formatShortTime } from '../../shared/attendanceMath.ts';
import type { Profile, Subject, TimetableSlot } from '../../types/database.ts';

const INPUT = 'block min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3 text-sm';
const BUTTON = 'min-h-[44px] rounded-lg bg-[#1D4ED8] px-4 text-sm font-semibold text-white disabled:opacity-50';
const CARD = 'mx-auto mb-6 max-w-xl space-y-3 rounded-2xl border border-slate-200 bg-white p-6';

interface Props {
  profile: Profile;
  subjects: Subject[];
  timetable: TimetableSlot[];
  onDataChanged: () => Promise<void>;
  onNotify: (type: 'success' | 'error' | 'info', message: string) => void;
}

export function TimetableEditor({ profile, subjects, timetable, onDataChanged, onNotify }: Props) {
  const cls = profile.academic_classes;
  const isOwner = cls?.owner_id === profile.id;

  const [busy, setBusy] = useState(false);
  const [subjectName, setSubjectName] = useState('');
  const [slot, setSlot] = useState({ day: 1, subjectId: '', start: '09:00', end: '10:00' });

  const run = async (action: () => Promise<void>) => {
    setBusy(true);
    try {
      await action();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Something went wrong.');
    } finally {
      setBusy(false);
    }
  };

  const addSubject = (e: FormEvent) => {
    e.preventDefault();
    if (!cls || !subjectName.trim()) return;
    run(async () => {
      await createSubject({
        class_id: cls.id,
        code: `S${Date.now().toString(36).slice(-5)}`,
        name: subjectName,
      });
      setSubjectName('');
      await onDataChanged();
    });
  };

  const addPeriod = (e: FormEvent) => {
    e.preventDefault();
    const subjectId = slot.subjectId || subjects[0]?.id;
    if (!cls || !subjectId) return;
    if (slot.end <= slot.start) return onNotify('error', 'End time must be after start time.');
    const used = new Set(timetable.filter((t) => t.day_of_week === slot.day).map((t) => t.period_number));
    let period = 1;
    while (used.has(period)) period += 1;
    if (period > 10) return onNotify('error', 'A day can have up to 10 periods.');
    run(async () => {
      await upsertTimetableSlot({
        class_id: cls.id,
        day_of_week: slot.day,
        period_number: period,
        start_time: slot.start,
        end_time: slot.end,
        subject_id: subjectId,
      });
      await onDataChanged();
    });
  };

  const remove = (label: string, action: () => Promise<void>) => {
    if (!window.confirm(`Delete ${label}? Attendance records for it will also be removed for everyone in the class.`)) return;
    run(async () => {
      await action();
      await onDataChanged();
    });
  };

  if (!isOwner) return null;

  return (
    <>
      <div className={CARD}>
          <h2 className="text-lg font-bold">1. Subjects</h2>
          {subjects.map((s) => (
            <div key={s.id} className="flex items-center justify-between text-sm">
              <span>{s.name}</span>
              <button type="button" aria-label={`Delete ${s.name}`} disabled={busy} onClick={() => remove(s.name, () => deleteSubject(s.id))} className="min-h-[40px] px-2 text-red-700">
                <Trash2 className="h-4 w-4" />
              </button>
            </div>
          ))}
          <form onSubmit={addSubject} className="flex gap-2">
            <input aria-label="Subject name" placeholder="Subject name" maxLength={60} value={subjectName} onChange={(e) => setSubjectName(e.target.value)} className={INPUT} />
            <button type="submit" disabled={busy} className={BUTTON}>Add</button>
          </form>

          {subjects.length > 0 && (
            <>
              <h2 className="pt-3 text-lg font-bold">2. Timetable</h2>
              {timetable.map((t) => (
                <div key={t.id} className="flex items-center justify-between gap-2 text-sm">
                  <span>
                    {WORKING_DAYS.find((d) => d.value === t.day_of_week)?.short} · {formatShortTime(t.start_time)} · {t.subjects?.name}
                  </span>
                  <button type="button" aria-label="Delete period" disabled={busy} onClick={() => remove('this period', () => deleteTimetableSlot(t.id))} className="min-h-[40px] px-2 text-red-700">
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              ))}
              <form onSubmit={addPeriod} className="grid grid-cols-2 gap-2">
                <select aria-label="Day" value={slot.day} onChange={(e) => setSlot({ ...slot, day: Number(e.target.value) })} className={INPUT}>
                  {WORKING_DAYS.map((d) => (
                    <option key={d.value} value={d.value}>{d.label}</option>
                  ))}
                </select>
                <select aria-label="Subject" value={slot.subjectId || subjects[0]?.id} onChange={(e) => setSlot({ ...slot, subjectId: e.target.value })} className={INPUT}>
                  {subjects.map((s) => (
                    <option key={s.id} value={s.id}>{s.name}</option>
                  ))}
                </select>
                <input aria-label="Start time" type="time" required value={slot.start} onChange={(e) => setSlot({ ...slot, start: e.target.value })} className={INPUT} />
                <input aria-label="End time" type="time" required value={slot.end} onChange={(e) => setSlot({ ...slot, end: e.target.value })} className={INPUT} />
                <button type="submit" disabled={busy} className={`${BUTTON} col-span-2`}>Add period</button>
              </form>
            </>
          )}
        </div>
    </>
  );
}
