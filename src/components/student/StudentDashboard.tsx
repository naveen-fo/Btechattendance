import { CalendarOff, Check, Loader2, Lock, X } from 'lucide-react';
import { useMemo, useState } from 'react';
import {
  formatClassLabel,
  formatReadableDate,
  formatShortTime,
  getIsoDayOfWeek,
  getPercentageStatus,
} from '../../shared/attendanceMath.ts';
import type {
  AttendanceRecord,
  Holiday,
  OverallAttendanceSummary,
  Profile,
  TimetableSlot,
} from '../../types/database.ts';
import { EmptyState } from '../ui/EmptyState.tsx';
import { ProgressRing } from '../ui/ProgressRing.tsx';
import { BunkCalculator } from './BunkCalculator.tsx';

interface StudentDashboardProps {
  profile: Profile;
  todayStr: string;
  timezone: string;
  timetable: TimetableSlot[];
  holidays: Holiday[];
  records: AttendanceRecord[];
  summary: OverallAttendanceSummary;
  busyKey: string | null;
  onTogglePeriod: (date: string, timetableId: string, status: 'present' | 'absent') => Promise<void>;
  onSetDayAttendance: (date: string, status: 'present' | 'absent') => Promise<void>;
  onOpenReport: () => void;
}

export function StudentDashboard({
  profile,
  todayStr,
  timezone,
  timetable,
  holidays,
  records,
  summary,
  busyKey,
  onTogglePeriod,
  onSetDayAttendance,
  onOpenReport,
}: StudentDashboardProps) {
  const [selectedDate, setSelectedDate] = useState(todayStr);

  const cls = profile.academic_classes;
  const semesterStart = cls?.semester_start_date ?? todayStr;
  const selectedIsoDay = getIsoDayOfWeek(selectedDate);
  const isWeekend = selectedIsoDay > 5;
  const isFuture = selectedDate > todayStr;
  const isBeforeSemester = selectedDate < semesterStart;

  const holidayForDate = useMemo(
    () => holidays.find((h) => h.holiday_date === selectedDate) ?? null,
    [holidays, selectedDate],
  );

  const daySlots = useMemo(
    () =>
      isWeekend
        ? []
        : timetable
            .filter((s) => s.day_of_week === selectedIsoDay)
            .sort((a, b) => a.period_number - b.period_number),
    [timetable, selectedIsoDay, isWeekend],
  );

  const recordMap = useMemo(() => {
    const map = new Map<string, AttendanceRecord>();
    for (const r of records) {
      map.set(`${r.attendance_date}__${r.timetable_id}`, r);
    }
    return map;
  }, [records]);

  const canModifyDate = !isWeekend && !isFuture && !isBeforeSemester && !holidayForDate && daySlots.length > 0;

  const allMarkedAbsent = useMemo(() => {
    if (!canModifyDate || daySlots.length === 0) return false;
    return daySlots.every((slot) => recordMap.get(`${selectedDate}__${slot.id}`)?.status === 'absent');
  }, [canModifyDate, daySlots, recordMap, selectedDate]);

  const overallStatus = getPercentageStatus(summary.percentage);
  const isDayBusy = busyKey === `day_${selectedDate}`;

  return (
    <div className="space-y-8">
      <img src={`${import.meta.env.BASE_URL}img/banner.svg`} alt="Every class counts" width={960} height={240} className="h-auto w-full" />

      <BunkCalculator summary={summary} />

      {/* Student Profile & Overall Attendance Hero Band */}
      <section className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-6">
        <div className="flex flex-col gap-6 md:flex-row md:items-center md:justify-between">
          <div className="min-w-0">
            <p className="text-xs font-medium text-slate-500">
              {profile.roll_number ? `${profile.roll_number} · ` : ''}
              {profile.email}
            </p>
            <h2 className="mt-1 text-2xl font-bold tracking-tight text-slate-900">
              {profile.full_name}
            </h2>
            {cls && (
              <p className="mt-1 text-sm text-slate-600">
                {formatClassLabel(cls)}{cls.academic_year ? ` · ${cls.academic_year}` : ''}
              </p>
            )}
            <p className="mt-2 text-xs text-slate-500 tabular-nums">
              Calculated up to {formatReadableDate(todayStr)} · Timezone {timezone}
              {summary.excludedHolidaysCount > 0
                ? ` · ${summary.excludedHolidaysCount} holiday${summary.excludedHolidaysCount === 1 ? '' : 's'} excluded`
                : ''}
            </p>
          </div>

          <div className="flex items-center gap-4 shrink-0">
            <ProgressRing percentage={summary.percentage} size={112} strokeWidth={9} />
            <div className="space-y-1 text-sm">
              <div>
                <p className="text-xs text-slate-500">Total conducted</p>
                <p className="font-mono text-lg font-semibold text-slate-900 tabular-nums">
                  {summary.totalConducted}
                </p>
              </div>
              <div className="flex items-center gap-4 text-xs">
                <span className="text-emerald-700 font-medium tabular-nums">
                  Present: {summary.totalPresent}
                </span>
                <span className="text-red-700 font-medium tabular-nums">
                  Absent: {summary.totalAbsent}
                </span>
              </div>
              <p className={`text-xs font-medium ${overallStatus.textClass}`}>
                Status: {overallStatus.label}
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Today's / Selected Date Timetable & Attendance Controls */}
      <section className="space-y-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h3 className="text-base font-semibold text-slate-900">
              {selectedDate === todayStr ? "Today's classes" : 'Classes for selected date'}
            </h3>
            <p className="text-sm text-slate-500">
              Scheduled classes default to Present automatically. Toggle any subject you missed.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <label htmlFor="student-att-date" className="sr-only">
              Select attendance date
            </label>
            <input
              id="student-att-date"
              type="date"
              value={selectedDate}
              min={semesterStart}
              max={todayStr}
              onChange={(e) => {
                const val = e.target.value;
                if (val) setSelectedDate(val <= todayStr ? val : todayStr);
              }}
              className="min-h-[44px] rounded-lg border border-slate-300 bg-white px-3 font-mono text-sm text-slate-900 focus:border-[#1D4ED8] focus:outline-none"
            />
            {selectedDate !== todayStr && (
              <button
                type="button"
                onClick={() => setSelectedDate(todayStr)}
                className="min-h-[44px] rounded-lg border border-slate-200 bg-white px-3 text-sm font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
              >
                Today
              </button>
            )}
            {canModifyDate && (
              <button
                type="button"
                disabled={isDayBusy}
                onClick={() =>
                  onSetDayAttendance(selectedDate, allMarkedAbsent ? 'present' : 'absent')
                }
                className={`inline-flex min-h-[44px] items-center gap-2 rounded-lg px-4 py-2 text-sm font-semibold transition-colors disabled:opacity-60 whitespace-nowrap shrink-0 ${
                  allMarkedAbsent
                    ? 'border border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
                    : 'border border-red-200 bg-red-50 text-red-800 hover:bg-red-100'
                }`}
              >
                {isDayBusy && <Loader2 className="h-4 w-4 animate-spin" />}
                {allMarkedAbsent ? 'Mark entire day Present' : 'Mark day Absent'}
              </button>
            )}
          </div>
        </div>

        {holidayForDate ? (
          <div className="flex items-start gap-3 rounded-xl border border-indigo-200 bg-indigo-50/60 px-4 py-4 text-indigo-950">
            <CalendarOff className="mt-0.5 h-5 w-5 shrink-0 text-indigo-700" />
            <div>
              <p className="text-sm font-semibold">
                Holiday declared: {holidayForDate.name}
              </p>
              <p className="mt-1 text-sm text-indigo-900/80">
                {holidayForDate.reason ? `${holidayForDate.reason} · ` : ''}
                Attendance is locked for {formatReadableDate(selectedDate)} and excluded from all
                subject and overall percentages.
              </p>
            </div>
          </div>
        ) : isFuture ? (
          <EmptyState
            title="Future date selected"
            description="Attendance is never generated or marked for future classes."
          />
        ) : isBeforeSemester ? (
          <EmptyState
            title="Before semester start date"
            description={`Your semester begins on ${formatReadableDate(semesterStart)}.`}
          />
        ) : isWeekend ? (
          <EmptyState
            title="No classes on weekends"
            description="The semester timetable runs Monday through Friday."
          />
        ) : daySlots.length === 0 ? (
          <EmptyState
            title="No classes scheduled"
            description="No timetable periods have been configured for this weekday yet."
          />
        ) : (
          <div className="overflow-hidden rounded-xl border border-slate-200 bg-white divide-y divide-slate-100">
            {daySlots.map((slot) => {
              const rec = recordMap.get(`${selectedDate}__${slot.id}`);
              const isLocked = Boolean(rec?.is_locked || rec?.status === 'holiday');
              const status = isLocked ? 'holiday' : rec?.status === 'absent' ? 'absent' : 'present';
              const isBusy = busyKey === `slot_${selectedDate}_${slot.id}` || isDayBusy;

              return (
                <div
                  key={slot.id}
                  className="flex flex-col gap-3 px-4 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-4"
                >
                  <div className="min-w-0">
                    <p className="font-mono text-xs text-slate-500 tabular-nums">
                      Period {slot.period_number} · {formatShortTime(slot.start_time)}–
                      {formatShortTime(slot.end_time)} · {slot.subjects?.code}
                    </p>
                    <p className="mt-0.5 truncate text-sm font-semibold text-slate-900">
                      {slot.subjects?.name ?? 'Untitled Subject'}
                    </p>
                    {slot.subjects?.faculty_name && (
                      <p className="mt-0.5 text-xs text-slate-500">{slot.subjects.faculty_name}</p>
                    )}
                  </div>

                  {isLocked ? (
                    <div className="inline-flex items-center gap-1 text-xs font-medium text-indigo-700 shrink-0">
                      <Lock className="h-3.5 w-3.5" />
                      Locked holiday
                    </div>
                  ) : (
                    <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1 shrink-0 self-start sm:self-center">
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => onTogglePeriod(selectedDate, slot.id, 'present')}
                        className={`inline-flex min-h-[40px] min-w-[92px] items-center justify-center gap-1 rounded-md px-3 text-xs font-semibold transition-colors disabled:opacity-60 whitespace-nowrap ${
                          status === 'present'
                            ? 'bg-white text-emerald-700 shadow-sm'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        <Check className="h-3.5 w-3.5" />
                        Present
                      </button>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => onTogglePeriod(selectedDate, slot.id, 'absent')}
                        className={`inline-flex min-h-[40px] min-w-[92px] items-center justify-center gap-1 rounded-md px-3 text-xs font-semibold transition-colors disabled:opacity-60 whitespace-nowrap ${
                          status === 'absent'
                            ? 'bg-white text-red-700 shadow-sm'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        <X className="h-3.5 w-3.5" />
                        Absent
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Subject-wise Attendance Snapshot */}
      <section className="space-y-4">
        <div className="flex items-baseline justify-between gap-4">
          <h3 className="text-base font-semibold text-slate-900">Attendance by subject</h3>
          <button
            type="button"
            onClick={onOpenReport}
            className="text-sm font-medium text-[#1D4ED8] hover:text-[#1E40AF] whitespace-nowrap"
          >
            Monthly report
          </button>
        </div>

        {summary.subjectSummaries.length === 0 ? (
          <EmptyState
            title="No subjects assigned yet"
            description="Your department administrator has not assigned subjects to your class yet."
          />
        ) : (
          <div className="overflow-hidden rounded-xl border border-slate-200 bg-white divide-y divide-slate-100">
            {summary.subjectSummaries.map((sub) => {
              const st = getPercentageStatus(sub.percentage);
              return (
                <div key={sub.subjectId} className="px-4 py-4 sm:px-4">
                  <div className="flex items-start justify-between gap-4">
                    <div className="min-w-0">
                      <p className="font-mono text-xs font-semibold text-slate-500">{sub.code}</p>
                      <p className="mt-0.5 truncate text-sm font-semibold text-slate-900">
                        {sub.name}
                      </p>
                      <p className="mt-1 text-xs text-slate-500 tabular-nums">
                        Present: {sub.presentClasses} · Absent: {sub.absentClasses} · Total:{' '}
                        {sub.totalClasses}
                      </p>
                    </div>
                    <div className="text-right shrink-0">
                      <p className="font-mono text-lg font-semibold text-slate-900 tabular-nums">
                        {sub.percentage === null ? '—' : `${sub.percentage.toFixed(1)}%`}
                      </p>
                      <p className={`text-xs font-medium ${st.textClass}`}>{st.label}</p>
                    </div>
                  </div>
                  <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                    <div
                      className={`h-full rounded-full transition-all duration-300 ${st.barClass}`}
                      style={{ width: `${Math.min(100, Math.max(0, sub.percentage ?? 0))}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
