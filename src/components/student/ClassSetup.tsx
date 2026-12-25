import { Copy, Share2, Trash2 } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import {
  createSubject,
  deleteSubject,
  deleteTimetableSlot,
  upsertTimetableSlot,
} from '../../lib/attendanceService.ts';
import { supabase } from '../../lib/supabase.ts';
import { WORKING_DAYS, formatShortTime } from '../../shared/attendanceMath.ts';
import type { Profile, Subject, TimetableSlot } from '../../types/database.ts';

export const JOIN_CODE_KEY = 'attendance.joinCode';

const INPUT = 'block min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3 text-sm';
const BUTTON = 'min-h-[44px] rounded-lg bg-[#1D4ED8] px-4 text-sm font-semibold text-white disabled:opacity-50';
const CARD = 'mx-auto mb-6 max-w-xl space-y-3 rounded-2xl border border-slate-200 bg-white p-6';

function storedCode() {
  try {
    return localStorage.getItem(JOIN_CODE_KEY) ?? '';
  } catch {
    return '';
  }
}

interface Props {
  profile: Profile;
  todayStr: string;
  subjects: Subject[];
  timetable: TimetableSlot[];
  onClassChanged: () => Promise<void>;
  onDataChanged: () => Promise<void>;
  onNotify: (type: 'success' | 'error' | 'info', message: string) => void;
}

export function ClassSetup({ profile, todayStr, subjects, timetable, onClassChanged, onDataChanged, onNotify }: Props) {
  const cls = profile.academic_classes;
  const isOwner = cls?.owner_id === profile.id;

  const [busy, setBusy] = useState(false);
  const [code, setCode] = useState(storedCode);
  const [title, setTitle] = useState('');
  const [startDate, setStartDate] = useState(todayStr);
  const [shareCode, setShareCode] = useState<string | null>(null);
  const [subjectName, setSubjectName] = useState('');
  const [slot, setSlot] = useState({ day: 1, subjectId: '', start: '09:00', end: '10:00' });

  useEffect(() => {
    setShareCode(null);
    if (!cls?.is_private) return;
    supabase.rpc('get_class_code', { p_class: cls.id }).then(({ data }) => setShareCode(data ?? null));
  }, [cls?.id, cls?.is_private]);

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

  const switchClass = (fn: 'create_class' | 'join_class', args: Record<string, string>) =>
    run(async () => {
      const { error } = await supabase.rpc(fn, args);
      if (error) throw new Error(error.message);
      try {
        localStorage.removeItem(JOIN_CODE_KEY);
      } catch {
        // storage unavailable
      }
      await onClassChanged();
      onNotify('success', fn === 'create_class' ? 'Class created.' : 'Joined the class.');
    });

  const share = () =>
    run(async () => {
      const link = `${window.location.origin}${import.meta.env.BASE_URL}?join=${shareCode}`;
      const text = `Join my class on Attendance. Code: ${shareCode}\n${link}`;
      if (navigator.share) {
        await navigator.share({ text }).catch(() => undefined);
      } else {
        await navigator.clipboard.writeText(text);
        onNotify('success', 'Invite copied.');
      }
    });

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

  return (
    <>
      {cls?.is_private && (
        <div className={CARD}>
          <h2 className="text-lg font-bold">{cls.title}</h2>
          {shareCode && (
            <div className="flex items-center justify-between gap-3">
              <p className="text-sm">
                Class code: <span className="font-mono text-lg font-bold">{shareCode}</span>
              </p>
              <button type="button" onClick={share} disabled={busy} className={`${BUTTON} inline-flex items-center gap-2`}>
                {'share' in navigator ? <Share2 className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
                Invite
              </button>
            </div>
          )}
        </div>
      )}

      {isOwner && (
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
      )}

      <div className={CARD}>
        <h2 className="text-lg font-bold">Join with a class code</h2>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            switchClass('join_class', { p_code: code });
          }}
          className="flex gap-2"
        >
          <input aria-label="Class code" placeholder="Class code" required value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} className={`${INPUT} font-mono uppercase`} />
          <button type="submit" disabled={busy} className={BUTTON}>Join</button>
        </form>

        <h2 className="pt-3 text-lg font-bold">Or create your own class</h2>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            switchClass('create_class', { p_title: title, p_start_date: startDate });
          }}
          className="space-y-2"
        >
          <input aria-label="Class name" placeholder="e.g. ABC College CSE 3rd year" required minLength={3} maxLength={60} value={title} onChange={(e) => setTitle(e.target.value)} className={INPUT} />
          <label className="block text-sm text-slate-600">
            Semester start date
            <input type="date" required value={startDate} onChange={(e) => setStartDate(e.target.value)} className={INPUT} />
          </label>
          <button type="submit" disabled={busy} className={`${BUTTON} w-full`}>Create class</button>
        </form>
      </div>
    </>
  );
}
