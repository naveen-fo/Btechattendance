import { useState } from 'react';
import { bunkStatus } from '../../shared/attendanceMath.ts';
import type { OverallAttendanceSummary } from '../../types/database.ts';

const KEY = 'attendance.target';
const TARGETS = [65, 75, 80, 85];

function storedTarget() {
  try {
    const value = Number(localStorage.getItem(KEY));
    return TARGETS.includes(value) ? value : 75;
  } catch {
    return 75;
  }
}

function message(present: number, total: number, target: number) {
  const { canMiss, mustAttend } = bunkStatus(present, total, target);
  const classes = (n: number) => `${n} class${n === 1 ? '' : 'es'}`;
  if (mustAttend > 0) return { text: `Attend next ${classes(mustAttend)}`, tone: 'text-red-700' };
  if (canMiss > 0) return { text: `Nuvvu ${classes(canMiss)} bunk kottachu`, tone: 'text-emerald-700' };
  return { text: "Don't miss the next class", tone: 'text-amber-700' };
}

export function BunkCalculator({ summary }: { summary: OverallAttendanceSummary }) {
  const [target, setTarget] = useState(storedTarget);
  if (summary.totalConducted === 0) return null;

  const rows = [
    { id: 'all', name: 'Overall', present: summary.totalPresent, total: summary.totalConducted },
    ...summary.subjectSummaries
      .filter((s) => s.totalClasses > 0)
      .map((s) => ({ id: s.subjectId, name: s.name, present: s.presentClasses, total: s.totalClasses })),
  ];

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-6">
      <div className="flex items-center justify-between gap-3">
        <h3 className="text-base font-semibold">Bunk calculator</h3>
        <label className="text-sm text-slate-600">
          Target{' '}
          <select
            value={target}
            onChange={(e) => {
              const next = Number(e.target.value);
              setTarget(next);
              try {
                localStorage.setItem(KEY, String(next));
              } catch {
                // storage unavailable
              }
            }}
            className="min-h-[40px] rounded-lg border border-slate-300 bg-white px-2"
          >
            {TARGETS.map((t) => (
              <option key={t} value={t}>{t}%</option>
            ))}
          </select>
        </label>
      </div>
      <ul className="mt-2 divide-y divide-slate-100">
        {rows.map((r) => {
          const m = message(r.present, r.total, target);
          return (
            <li key={r.id} className="flex items-center justify-between gap-3 py-2 text-sm">
              <span className="min-w-0">
                <span className="block truncate">{r.name}</span>
                <span className="block text-xs text-slate-500 tabular-nums">
                  Bunked {r.total - r.present} of {r.total}
                </span>
              </span>
              <span className={`shrink-0 font-semibold ${m.tone}`}>{m.text}</span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
