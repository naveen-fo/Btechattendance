import { CalendarOff, ChevronLeft, ChevronRight, Lock } from 'lucide-react';
import { useMemo, useState } from 'react';
import {
  buildMonthlyReport,
  formatMonthTitle,
  formatReadableDate,
  formatShortTime,
  parseIsoDate,
} from '../../shared/attendanceMath.ts';
import type {
  AttendanceRecord,
  Holiday,
  Subject,
  TimetableSlot,
} from '../../types/database.ts';

interface MonthlyReportProps {
  todayStr: string;
  semesterStartDate: string;
  subjects: Subject[];
  timetable: TimetableSlot[];
  holidays: Holiday[];
  records: AttendanceRecord[];
  busyKey: string | null;
  onTogglePeriod: (date: string, timetableId: string, status: 'present' | 'absent') => Promise<void>;
  onSetDayAttendance: (date: string, status: 'present' | 'absent') => Promise<void>;
}

const WEEKDAY_HEADERS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

export function MonthlyReport({
  todayStr,
  semesterStartDate,
  subjects,
  timetable,
  holidays,
  records,
  busyKey,
  onTogglePeriod,
  onSetDayAttendance,
}: MonthlyReportProps) {
  const initialDate = parseIsoDate(todayStr);
  const [viewYear, setViewYear] = useState(initialDate.getUTCFullYear());
  const [viewMonth, setViewMonth] = useState(initialDate.getUTCMonth());
  const [selectedDate, setSelectedDate] = useState<string>(todayStr);

  const reportDays = useMemo(
    () =>
      buildMonthlyReport({
        year: viewYear,
        monthIndex0: viewMonth,
        timetable,
        subjects,
        holidays,
        records,
        semesterStartDate,
        todayStr,
      }),
    [viewYear, viewMonth, timetable, subjects, holidays, records, semesterStartDate, todayStr],
  );

  const monthTotals = useMemo(() => {
    let conducted = 0;
    let present = 0;
    let absent = 0;
    let holidayCount = 0;
    for (const day of reportDays) {
      if (day.holiday && !day.isWeekend && !day.isFuture && !day.isBeforeSemester) {
        holidayCount += 1;
      }
      conducted += day.totalPeriods;
      present += day.presentPeriods;
      absent += day.absentPeriods;
    }
    const pct = conducted > 0 ? Math.round((present / conducted) * 1000) / 10 : null;
    return { conducted, present, absent, holidayCount, pct };
  }, [reportDays]);

  const leadingBlanks = useMemo(() => {
    if (reportDays.length === 0) return 0;
    return reportDays[0].dayOfWeek - 1;
  }, [reportDays]);

  const selectedEntry = useMemo(
    () => reportDays.find((d) => d.date === selectedDate) ?? null,
    [reportDays, selectedDate],
  );

  const prevMonth = () => {
    if (viewMonth === 0) {
      setViewYear((y) => y - 1);
      setViewMonth(11);
    } else {
      setViewMonth((m) => m - 1);
    }
  };

  const nextMonth = () => {
    if (viewMonth === 11) {
      setViewYear((y) => y + 1);
      setViewMonth(0);
    } else {
      setViewMonth((m) => m + 1);
    }
  };

  const canModifySelected =
    selectedEntry &&
    !selectedEntry.isWeekend &&
    !selectedEntry.isFuture &&
    !selectedEntry.isBeforeSemester &&
    !selectedEntry.holiday &&
    selectedEntry.records.length > 0;

  const allSelectedAbsent = Boolean(
    canModifySelected && selectedEntry?.records.every((r) => r.status === 'absent'),
  );

  return (
    <div className="space-y-6">
      {/* Month Controls & Summary Strip */}
      <div className="flex flex-col justify-between gap-4 rounded-xl border border-slate-200 bg-white p-4 sm:flex-row sm:items-center sm:px-5">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={prevMonth}
            aria-label="Previous month"
            className="flex min-h-[40px] min-w-[40px] items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <h2 className="min-w-[160px] text-center text-base font-semibold text-slate-900">
            {formatMonthTitle(viewYear, viewMonth)}
          </h2>
          <button
            type="button"
            onClick={nextMonth}
            aria-label="Next month"
            className="flex min-h-[40px] min-w-[40px] items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-xs tabular-nums">
          <span className="font-semibold text-slate-900">
            Month: {monthTotals.pct === null ? '—' : `${monthTotals.pct.toFixed(1)}%`}
          </span>
          <span className="text-emerald-700 font-medium">Present: {monthTotals.present}</span>
          <span className="text-red-700 font-medium">Absent: {monthTotals.absent}</span>
          <span className="text-slate-600">Total: {monthTotals.conducted}</span>
          {monthTotals.holidayCount > 0 && (
            <span className="text-indigo-700">Holidays: {monthTotals.holidayCount}</span>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Calendar Grid */}
        <div className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5 lg:col-span-7">
          <div className="grid grid-cols-7 gap-1.5 text-center text-xs font-medium text-slate-500">
            {WEEKDAY_HEADERS.map((h) => (
              <div key={h} className="py-1.5">
                {h}
              </div>
            ))}
          </div>

          <div className="mt-1 grid grid-cols-7 gap-1.5">
            {Array.from({ length: leadingBlanks }).map((_, i) => (
              <div key={`blank_${i}`} className="aspect-square" />
            ))}
            {reportDays.map((day) => {
              const dayNum = Number(day.date.split('-')[2]);
              const isSelected = day.date === selectedDate;
              const isToday = day.date === todayStr;

              let cellStyle = 'bg-slate-50 text-slate-400';
              let subLabel = '';
              if (day.holiday) {
                cellStyle = 'bg-indigo-50 text-indigo-800 border-indigo-200';
                subLabel = 'Hol';
              } else if (day.isWeekend) {
                cellStyle = 'bg-slate-50/70 text-slate-400';
              } else if (day.isFuture || day.isBeforeSemester) {
                cellStyle = 'bg-white text-slate-300';
              } else if (day.totalPeriods > 0) {
                if (day.absentPeriods === 0) {
                  cellStyle = 'bg-emerald-50 text-emerald-900 border-emerald-200';
                  subLabel = `${day.presentPeriods}/${day.totalPeriods}`;
                } else if (day.presentPeriods === 0) {
                  cellStyle = 'bg-red-50 text-red-900 border-red-200';
                  subLabel = `0/${day.totalPeriods}`;
                } else {
                  cellStyle = 'bg-amber-50 text-amber-900 border-amber-200';
                  subLabel = `${day.presentPeriods}/${day.totalPeriods}`;
                }
              }

              return (
                <button
                  key={day.date}
                  type="button"
                  onClick={() => setSelectedDate(day.date)}
                  className={`flex min-h-[48px] flex-col items-center justify-center rounded-lg border text-xs transition-colors ${cellStyle} ${
                    isSelected
                      ? 'ring-2 ring-[#1D4ED8] ring-offset-1 border-[#1D4ED8]'
                      : 'border-transparent hover:border-slate-300'
                  }`}
                >
                  <span className={`font-mono font-semibold tabular-nums ${isToday ? 'underline' : ''}`}>
                    {dayNum}
                  </span>
                  {subLabel && (
                    <span className="mt-0.5 font-mono text-[10px] leading-none tabular-nums">
                      {subLabel}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          <div className="mt-4 flex flex-wrap gap-x-4 gap-y-1 border-t border-slate-100 pt-3 text-[11px] text-slate-500">
            <span>All Present: green</span>
            <span>Partial Absent: amber</span>
            <span>Full Absent: red</span>
            <span>Holiday (excluded): indigo</span>
          </div>
        </div>

        {/* Selected Day Details */}
        <div className="rounded-xl border border-slate-200 bg-white p-5 lg:col-span-5">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">
                {formatReadableDate(selectedDate)}
              </h3>
              {selectedEntry && !selectedEntry.isWeekend && !selectedEntry.holiday && (
                <p className="mt-0.5 text-xs text-slate-500 tabular-nums">
                  {selectedEntry.totalPeriods > 0
                    ? `Present: ${selectedEntry.presentPeriods} · Absent: ${selectedEntry.absentPeriods}`
                    : 'No classes counted'}
                </p>
              )}
            </div>
            {canModifySelected && (
              <button
                type="button"
                disabled={busyKey === `day_${selectedDate}`}
                onClick={() =>
                  onSetDayAttendance(selectedDate, allSelectedAbsent ? 'present' : 'absent')
                }
                className="min-h-[36px] rounded-lg border border-slate-200 px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap"
              >
                {allSelectedAbsent ? 'Restore Present' : 'Day Absent'}
              </button>
            )}
          </div>

          <div className="mt-4">
            {!selectedEntry ? (
              <p className="text-sm text-slate-500">Select a date in the calendar to view details.</p>
            ) : selectedEntry.holiday ? (
              <div className="flex items-start gap-2.5 rounded-lg bg-indigo-50 p-3.5 text-sm text-indigo-900">
                <CalendarOff className="mt-0.5 h-4 w-4 shrink-0 text-indigo-700" />
                <div>
                  <p className="font-semibold">{selectedEntry.holiday.name}</p>
                  <p className="mt-0.5 text-xs text-indigo-800">
                    Declared holiday — locked and excluded from all totals.
                  </p>
                </div>
              </div>
            ) : selectedEntry.isFuture ? (
              <p className="text-sm text-slate-500">
                Future date. Attendance is not generated until the day arrives.
              </p>
            ) : selectedEntry.isBeforeSemester ? (
              <p className="text-sm text-slate-500">This date is before your semester started.</p>
            ) : selectedEntry.isWeekend ? (
              <p className="text-sm text-slate-500">Weekend — no scheduled classes.</p>
            ) : selectedEntry.records.length === 0 ? (
              <p className="text-sm text-slate-500">No timetable classes scheduled on this day.</p>
            ) : (
              <div className="divide-y divide-slate-100">
                {selectedEntry.records.map((rec) => (
                  <div
                    key={rec.timetableId}
                    className="flex items-center justify-between gap-3 py-3"
                  >
                    <div className="min-w-0">
                      <p className="font-mono text-xs text-slate-500 tabular-nums">
                        P{rec.periodNumber} · {formatShortTime(rec.startTime)} · {rec.subjectCode}
                      </p>
                      <p className="truncate text-sm font-medium text-slate-900">
                        {rec.subjectName}
                      </p>
                    </div>
                    {rec.isLocked ? (
                      <span className="inline-flex items-center gap-1 text-xs font-medium text-indigo-700">
                        <Lock className="h-3 w-3" />
                        Holiday
                      </span>
                    ) : (
                      <button
                        type="button"
                        disabled={busyKey === `slot_${selectedDate}_${rec.timetableId}`}
                        onClick={() =>
                          onTogglePeriod(
                            selectedDate,
                            rec.timetableId,
                            rec.status === 'absent' ? 'present' : 'absent',
                          )
                        }
                        className={`min-h-[36px] min-w-[78px] rounded-md border px-2.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                          rec.status === 'absent'
                            ? 'border-red-200 bg-red-50 text-red-700 hover:bg-red-100'
                            : 'border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                        }`}
                      >
                        {rec.status === 'absent' ? 'Absent' : 'Present'}
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
