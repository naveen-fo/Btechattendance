import { BookOpen } from 'lucide-react';
import { getPercentageStatus } from '../../shared/attendanceMath.ts';
import type { OverallAttendanceSummary } from '../../types/database.ts';
import { EmptyState } from '../ui/EmptyState.tsx';
import { ProgressRing } from '../ui/ProgressRing.tsx';

interface StudentSubjectsProps {
  summary: OverallAttendanceSummary;
  todayStr: string;
}

export function StudentSubjects({ summary, todayStr }: StudentSubjectsProps) {
  if (summary.subjectSummaries.length === 0) {
    return (
      <EmptyState
        icon={<BookOpen className="h-5 w-5" />}
        title="No subjects yet"
        description="Assigned subjects for your branch, academic year, semester, and section will appear here."
      />
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-5 sm:flex-row sm:items-center sm:p-6">
        <div>
          <p className="text-xs font-medium text-slate-500">Overall attendance up to {todayStr}</p>
          <p className="mt-1 text-sm text-slate-600 tabular-nums">
            Present: {summary.totalPresent} · Absent: {summary.totalAbsent} · Total conducted:{' '}
            {summary.totalConducted}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Formula: (Present Classes / Total Conducted Classes) × 100 · Holidays excluded
          </p>
        </div>
        <ProgressRing percentage={summary.percentage} size={96} strokeWidth={8} />
      </div>

      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-600">
              <tr>
                <th className="px-5 py-3">Subject</th>
                <th className="px-4 py-3 text-right">Conducted</th>
                <th className="px-4 py-3 text-right">Present</th>
                <th className="px-4 py-3 text-right">Absent</th>
                <th className="px-5 py-3 text-right">Percentage</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {summary.subjectSummaries.map((sub) => {
                const status = getPercentageStatus(sub.percentage);
                return (
                  <tr key={sub.subjectId} className="hover:bg-slate-50/70">
                    <td className="px-5 py-4">
                      <p className="font-mono text-xs font-semibold text-[#1D4ED8]">{sub.code}</p>
                      <p className="mt-0.5 font-medium text-slate-900">{sub.name}</p>
                      {sub.facultyName && (
                        <p className="mt-0.5 text-xs text-slate-500">{sub.facultyName}</p>
                      )}
                    </td>
                    <td className="px-4 py-4 text-right font-mono text-slate-800 tabular-nums">
                      {sub.totalClasses}
                    </td>
                    <td className="px-4 py-4 text-right font-mono text-emerald-700 tabular-nums">
                      {sub.presentClasses}
                    </td>
                    <td className="px-4 py-4 text-right font-mono text-red-700 tabular-nums">
                      {sub.absentClasses}
                    </td>
                    <td className="px-5 py-4 text-right">
                      <p className="font-mono font-semibold text-slate-900 tabular-nums">
                        {sub.percentage === null ? '—' : `${sub.percentage.toFixed(1)}%`}
                      </p>
                      <p className={`text-xs font-medium ${status.textClass}`}>{status.label}</p>
                    </td>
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
