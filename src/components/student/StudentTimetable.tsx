import { CalendarClock } from 'lucide-react';
import { useMemo, useState } from 'react';
import {
  WORKING_DAYS,
  formatClassLabel,
  formatShortTime,
  getIsoDayOfWeek,
} from '../../shared/attendanceMath.ts';
import type { Profile, TimetableSlot } from '../../types/database.ts';
import { EmptyState } from '../ui/EmptyState.tsx';

interface StudentTimetableProps {
  profile: Profile;
  todayStr: string;
  timetable: TimetableSlot[];
}

export function StudentTimetable({ profile, todayStr, timetable }: StudentTimetableProps) {
  const todayDow = getIsoDayOfWeek(todayStr);
  const [activeDay, setActiveDay] = useState<number>(todayDow >= 1 && todayDow <= 5 ? todayDow : 1);

  const periodNumbers = useMemo(() => {
    const maxP = timetable.reduce((m, s) => Math.max(m, s.period_number), 0);
    return Array.from({ length: Math.max(maxP, 0) }, (_, i) => i + 1);
  }, [timetable]);

  const slotLookup = useMemo(() => {
    const map = new Map<string, TimetableSlot>();
    for (const s of timetable) {
      map.set(`${s.day_of_week}_${s.period_number}`, s);
    }
    return map;
  }, [timetable]);

  if (timetable.length === 0) {
    return (
      <EmptyState
        icon={<CalendarClock className="h-5 w-5" />}
        title="Semester timetable not published yet"
        description="Once your administrator saves your class timetable, all Monday–Friday periods will appear here automatically."
      />
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <p className="text-sm text-slate-500">
          {profile.academic_classes
            ? `${formatClassLabel(profile.academic_classes)} · Monday to Friday semester schedule`
            : 'Weekly semester schedule'}
        </p>
      </div>

      {/* Mobile Day Selector */}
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
          {timetable
            .filter((s) => s.day_of_week === activeDay)
            .sort((a, b) => a.period_number - b.period_number)
            .map((slot) => (
              <div key={slot.id} className="px-4 py-4">
                <p className="font-mono text-xs text-slate-500 tabular-nums">
                  Period {slot.period_number} · {formatShortTime(slot.start_time)}–
                  {formatShortTime(slot.end_time)}
                </p>
                <p className="mt-0.5 text-sm font-semibold text-slate-900">
                  {slot.subjects?.code} · {slot.subjects?.name}
                </p>
                {slot.subjects?.faculty_name && (
                  <p className="mt-0.5 text-xs text-slate-500">{slot.subjects.faculty_name}</p>
                )}
              </div>
            ))}
          {timetable.filter((s) => s.day_of_week === activeDay).length === 0 && (
            <p className="px-4 py-8 text-center text-sm text-slate-500">
              No periods scheduled on this day.
            </p>
          )}
        </div>
      </div>

      {/* Desktop Matrix Grid */}
      <div className="hidden overflow-hidden rounded-xl border border-slate-200 bg-white lg:block">
        <div className="overflow-x-auto">
          <table className="w-full table-fixed border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50">
                <th className="w-32 px-4 py-3 text-xs font-semibold text-slate-600">Day</th>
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
              {WORKING_DAYS.map((day) => {
                const isToday = day.value === todayDow;
                return (
                  <tr key={day.value} className={isToday ? 'bg-[#EFF6FF]/30' : undefined}>
                    <td className="px-4 py-4 text-sm font-semibold text-slate-900">
                      {day.label}
                      {isToday && (
                        <span className="block text-[11px] font-medium text-[#1D4ED8]">Today</span>
                      )}
                    </td>
                    {periodNumbers.map((period) => {
                      const slot = slotLookup.get(`${day.value}_${period}`);
                      return (
                        <td key={period} className="border-l border-slate-200 px-3 py-3 align-top">
                          {slot ? (
                            <div>
                              <p className="font-mono text-xs font-semibold text-[#1D4ED8]">
                                {slot.subjects?.code}
                              </p>
                              <p className="mt-0.5 text-xs font-medium text-slate-900">
                                {slot.subjects?.name}
                              </p>
                              <p className="mt-1 font-mono text-[10px] text-slate-500 tabular-nums">
                                {formatShortTime(slot.start_time)}–{formatShortTime(slot.end_time)}
                              </p>
                            </div>
                          ) : (
                            <span className="text-xs text-slate-300">—</span>
                          )}
                        </td>
                      );
                    })}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
