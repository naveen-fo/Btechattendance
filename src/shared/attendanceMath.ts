import type {
  AttendanceRecord,
  DayReportEntry,
  Holiday,
  OverallAttendanceSummary,
  Subject,
  SubjectAttendanceSummary,
  TimetableSlot,
} from '../types/database.ts';

export const WORKING_DAYS = [
  { value: 1, label: 'Monday', short: 'Mon' },
  { value: 2, label: 'Tuesday', short: 'Tue' },
  { value: 3, label: 'Wednesday', short: 'Wed' },
  { value: 4, label: 'Thursday', short: 'Thu' },
  { value: 5, label: 'Friday', short: 'Fri' },
] as const;

export const COMMON_TIMEZONES = [
  'Asia/Kolkata',
  'UTC',
  'Asia/Dubai',
  'Asia/Singapore',
  'Asia/Tokyo',
  'Europe/London',
  'America/New_York',
  'America/Chicago',
  'America/Los_Angeles',
  'Australia/Sydney',
] as const;

/**
 * Returns YYYY-MM-DD for "today" in the given IANA timezone.
 */
export function getTodayInTimezone(timezone: string = 'Asia/Kolkata'): string {
  const safeTz = isValidTimezone(timezone) ? timezone : 'Asia/Kolkata';
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: safeTz,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  return formatter.format(new Date());
}

export function isValidTimezone(tz: string): boolean {
  try {
    Intl.DateTimeFormat(undefined, { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

/**
 * Parses YYYY-MM-DD safely as a UTC calendar date to avoid local DST shifts.
 */
export function parseIsoDate(dateStr: string): Date {
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(Date.UTC(y, (m || 1) - 1, d || 1));
}

/**
 * Formats a UTC calendar Date object back to YYYY-MM-DD.
 */
export function toIsoDate(date: Date): string {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  const d = String(date.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * Returns ISO day of week: 1 = Monday ... 5 = Friday, 6 = Saturday, 7 = Sunday.
 */
export function getIsoDayOfWeek(dateStr: string): number {
  const day = parseIsoDate(dateStr).getUTCDay();
  return day === 0 ? 7 : day;
}

export function getDayLabel(isoDay: number): string {
  const map: Record<number, string> = {
    1: 'Monday',
    2: 'Tuesday',
    3: 'Wednesday',
    4: 'Thursday',
    5: 'Friday',
    6: 'Saturday',
    7: 'Sunday',
  };
  return map[isoDay] ?? '';
}

export function formatReadableDate(dateStr: string): string {
  const date = parseIsoDate(dateStr);
  return new Intl.DateTimeFormat('en-IN', {
    timeZone: 'UTC',
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(date);
}

export function formatShortTime(timeStr: string): string {
  if (!timeStr) return '';
  const parts = timeStr.split(':');
  const h = Number(parts[0] ?? 0);
  const m = parts[1] ?? '00';
  const period = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${m} ${period}`;
}

export function addDays(dateStr: string, delta: number): string {
  const date = parseIsoDate(dateStr);
  date.setUTCDate(date.getUTCDate() + delta);
  return toIsoDate(date);
}

export function getMonthDays(year: number, monthIndex0: number): string[] {
  const days: string[] = [];
  const d = new Date(Date.UTC(year, monthIndex0, 1));
  while (d.getUTCMonth() === monthIndex0) {
    days.push(toIsoDate(d));
    d.setUTCDate(d.getUTCDate() + 1);
  }
  return days;
}

export function formatMonthTitle(year: number, monthIndex0: number): string {
  const d = new Date(Date.UTC(year, monthIndex0, 1));
  return new Intl.DateTimeFormat('en-IN', {
    timeZone: 'UTC',
    month: 'long',
    year: 'numeric',
  }).format(d);
}

export function getPercentageStatus(percentage: number | null): {
  label: string;
  textClass: string;
  strokeColor: string;
  barClass: string;
} {
  if (percentage === null) {
    return {
      label: 'No classes yet',
      textClass: 'text-slate-500',
      strokeColor: '#CBD5E1',
      barClass: 'bg-slate-300',
    };
  }
  if (percentage >= 75) {
    return {
      label: 'Eligible',
      textClass: 'text-emerald-700',
      strokeColor: '#15803D',
      barClass: 'bg-emerald-700',
    };
  }
  if (percentage >= 65) {
    return {
      label: 'At risk',
      textClass: 'text-amber-700',
      strokeColor: '#B45309',
      barClass: 'bg-amber-600',
    };
  }
  return {
    label: 'Low',
    textClass: 'text-red-700',
    strokeColor: '#B91C1C',
    barClass: 'bg-red-700',
  };
}

/**
 * How many classes can be missed, or must be attended in a row, to hold `target` percent.
 */
export function bunkStatus(present: number, total: number, target: number) {
  const surplus = 100 * present - target * total;
  return surplus >= 0
    ? { canMiss: Math.floor(surplus / target), mustAttend: 0 }
    : { canMiss: 0, mustAttend: Math.ceil(-surplus / (100 - target)) };
}

/**
 * Computes subject-wise and overall attendance strictly up to `todayStr`.
 * Rules enforced:
 * - Excludes future classes (date > todayStr)
 * - Excludes dates before semesterStartDate
 * - Excludes weekends (Sat/Sun)
 * - Excludes declared holidays completely (neither present, absent, nor total)
 * - Any scheduled non-holiday past/current class without an explicit record defaults to PRESENT
 * - Uses existing student attendance record if present/absent
 */
export function calculateAttendanceSummary(params: {
  subjects: Subject[];
  timetable: TimetableSlot[];
  holidays: Holiday[];
  records: AttendanceRecord[];
  semesterStartDate: string;
  todayStr: string;
}): OverallAttendanceSummary {
  const { subjects, timetable, holidays, records, semesterStartDate, todayStr } = params;

  const holidayDateSet = new Set(holidays.map((h) => h.holiday_date));
  const recordMap = new Map<string, AttendanceRecord>();
  for (const r of records) {
    recordMap.set(`${r.attendance_date}__${r.timetable_id}`, r);
  }

  const timetableByDay = new Map<number, TimetableSlot[]>();
  for (const slot of timetable) {
    const list = timetableByDay.get(slot.day_of_week) ?? [];
    list.push(slot);
    timetableByDay.set(slot.day_of_week, list);
  }

  const counts = new Map<string, { present: number; absent: number; total: number }>();
  for (const s of subjects) {
    counts.set(s.id, { present: 0, absent: 0, total: 0 });
  }

  let excludedHolidaysCount = 0;

  if (semesterStartDate && semesterStartDate <= todayStr) {
    let cursor = semesterStartDate;
    while (cursor <= todayStr) {
      const dow = getIsoDayOfWeek(cursor);
      if (dow >= 1 && dow <= 5) {
        if (holidayDateSet.has(cursor)) {
          excludedHolidaysCount += 1;
        } else {
          const slots = timetableByDay.get(dow) ?? [];
          for (const slot of slots) {
            const key = `${cursor}__${slot.id}`;
            const rec = recordMap.get(key);
            // If explicitly marked holiday/locked by DB trigger, skip completely
            if (rec?.status === 'holiday' || rec?.is_locked) {
              continue;
            }
            const bucket = counts.get(slot.subject_id) ?? { present: 0, absent: 0, total: 0 };
            bucket.total += 1;
            if (rec?.status === 'absent') {
              bucket.absent += 1;
            } else {
              // Default automatic attendance = PRESENT
              bucket.present += 1;
            }
            counts.set(slot.subject_id, bucket);
          }
        }
      }
      cursor = addDays(cursor, 1);
    }
  }

  let totalConducted = 0;
  let totalPresent = 0;
  let totalAbsent = 0;

  const subjectSummaries: SubjectAttendanceSummary[] = subjects.map((subject) => {
    const bucket = counts.get(subject.id) ?? { present: 0, absent: 0, total: 0 };
    totalConducted += bucket.total;
    totalPresent += bucket.present;
    totalAbsent += bucket.absent;
    const percentage =
      bucket.total > 0 ? Math.round((bucket.present / bucket.total) * 1000) / 10 : null;
    return {
      subjectId: subject.id,
      code: subject.code,
      name: subject.name,
      facultyName: subject.faculty_name,
      totalClasses: bucket.total,
      presentClasses: bucket.present,
      absentClasses: bucket.absent,
      percentage,
    };
  });

  const percentage =
    totalConducted > 0 ? Math.round((totalPresent / totalConducted) * 1000) / 10 : null;

  return {
    totalConducted,
    totalPresent,
    totalAbsent,
    percentage,
    subjectSummaries,
    excludedHolidaysCount,
  };
}

/**
 * Builds the detailed day-by-day report for a given month (YYYY, 0-indexed month).
 */
export function buildMonthlyReport(params: {
  year: number;
  monthIndex0: number;
  timetable: TimetableSlot[];
  subjects: Subject[];
  holidays: Holiday[];
  records: AttendanceRecord[];
  semesterStartDate: string;
  todayStr: string;
}): DayReportEntry[] {
  const { year, monthIndex0, timetable, subjects, holidays, records, semesterStartDate, todayStr } = params;

  const subjectMap = new Map(subjects.map((s) => [s.id, s]));
  const holidayMap = new Map(holidays.map((h) => [h.holiday_date, h]));
  const recordMap = new Map<string, AttendanceRecord>();
  for (const r of records) {
    recordMap.set(`${r.attendance_date}__${r.timetable_id}`, r);
  }

  const timetableByDay = new Map<number, TimetableSlot[]>();
  for (const slot of timetable) {
    const list = timetableByDay.get(slot.day_of_week) ?? [];
    list.push(slot);
    timetableByDay.set(slot.day_of_week, list);
  }
  for (const [k, list] of timetableByDay.entries()) {
    list.sort((a, b) => a.period_number - b.period_number);
    timetableByDay.set(k, list);
  }

  const days = getMonthDays(year, monthIndex0);
  return days.map((date) => {
    const dow = getIsoDayOfWeek(date);
    const isWeekend = dow > 5;
    const isFuture = date > todayStr;
    const isBeforeSemester = date < semesterStartDate;
    const holiday = holidayMap.get(date) ?? null;

    if (isWeekend || isFuture || isBeforeSemester) {
      return {
        date,
        dayOfWeek: dow,
        isWeekend,
        isFuture,
        isBeforeSemester,
        holiday,
        totalPeriods: 0,
        presentPeriods: 0,
        absentPeriods: 0,
        percentage: null,
        records: [],
      };
    }

    const slots = timetableByDay.get(dow) ?? [];
    let presentPeriods = 0;
    let absentPeriods = 0;
    let totalPeriods = 0;

    const mapped = slots.map((slot) => {
      const subject = slot.subjects ?? subjectMap.get(slot.subject_id) ?? null;
      const rec = recordMap.get(`${date}__${slot.id}`);
      const isHolidayRow = Boolean(holiday) || rec?.status === 'holiday' || rec?.is_locked;
      const status = isHolidayRow ? 'holiday' : rec?.status === 'absent' ? 'absent' : 'present';

      if (!isHolidayRow) {
        totalPeriods += 1;
        if (status === 'absent') {
          absentPeriods += 1;
        } else {
          presentPeriods += 1;
        }
      }

      return {
        timetableId: slot.id,
        periodNumber: slot.period_number,
        startTime: slot.start_time,
        endTime: slot.end_time,
        subjectId: slot.subject_id,
        subjectCode: subject?.code ?? 'SUB',
        subjectName: subject?.name ?? 'Untitled Subject',
        facultyName: subject?.faculty_name ?? null,
        status: status as 'present' | 'absent' | 'holiday',
        isLocked: Boolean(isHolidayRow),
        isAutoGenerated: rec ? rec.is_auto_generated : true,
      };
    });

    const percentage =
      totalPeriods > 0 ? Math.round((presentPeriods / totalPeriods) * 1000) / 10 : null;

    return {
      date,
      dayOfWeek: dow,
      isWeekend,
      isFuture,
      isBeforeSemester,
      holiday,
      totalPeriods,
      presentPeriods,
      absentPeriods,
      percentage,
      records: mapped,
    };
  });
}

/**
 * Formats an academic class into a concise readable label.
 */
export function formatClassLabel(cls: {
  academic_year: string;
  year_of_study: number;
  semester: number;
  section: string;
  branches?: { code: string; name: string } | null;
  title?: string | null;
  colleges?: { name: string; is_official: boolean } | null;
}): string {
  const college = cls.colleges && !cls.colleges.is_official ? `${cls.colleges.name} · ` : '';
  if (cls.title) return college + cls.title;
  const branchPrefix = cls.branches?.code ? `${cls.branches.code} · ` : '';
  return `${college}${branchPrefix}Year ${cls.year_of_study} · Sem ${cls.semester} · Sec ${cls.section}`;
}
