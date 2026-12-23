import { ArrowRight } from 'lucide-react';
import { useEffect, useState } from 'react';
import { getAdminOverviewStats, listStudentsForAdmin } from '../../lib/attendanceService.ts';
import { formatClassLabel } from '../../shared/attendanceMath.ts';
import type { AdminOverviewStats, Profile } from '../../types/database.ts';
import { ErrorBanner } from '../ui/EmptyState.tsx';
import { LoadingState } from '../ui/LoadingState.tsx';

interface AdminDashboardProps {
  onNavigate: (tab: string) => void;
}

export function AdminDashboard({ onNavigate }: AdminDashboardProps) {
  const [stats, setStats] = useState<AdminOverviewStats | null>(null);
  const [students, setStudents] = useState<Profile[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadData = async () => {
    setLoading(true);
    setError(null);
    try {
      const [overview, studentList] = await Promise.all([
        getAdminOverviewStats(),
        listStudentsForAdmin(),
      ]);
      setStats(overview);
      setStudents(studentList);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load admin overview.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  if (loading) return <LoadingState rows={5} />;
  if (error) return <ErrorBanner message={error} onRetry={loadData} />;
  if (!stats) return null;

  const statItems = [
    { label: 'Branches', value: stats.branchesCount, tab: 'branches' },
    { label: 'Classes & Sections', value: stats.classesCount, tab: 'classes' },
    { label: 'Subjects', value: stats.subjectsCount, tab: 'subjects' },
    { label: 'Timetable Periods', value: stats.timetableSlotsCount, tab: 'timetable' },
    { label: 'Holidays Declared', value: stats.holidaysCount, tab: 'holidays' },
    { label: 'Registered Students', value: stats.studentsCount, tab: 'overview' },
  ];

  const setupActions = [
    {
      title: 'Manage branches',
      description: 'Add or edit engineering departments such as CSE, AI&ML, ECE, EEE, Civil, and Mechanical.',
      tab: 'branches',
    },
    {
      title: 'Configure academic classes',
      description: 'Create academic year, semester, and section groups with semester start date and college timezone.',
      tab: 'classes',
    },
    {
      title: 'Assign subjects',
      description: 'Create course subjects and assign them directly to specific branch, year, semester, and section.',
      tab: 'subjects',
    },
    {
      title: 'Build semester timetable',
      description: 'Set Monday to Friday periods once per class. Matching students see updates automatically.',
      tab: 'timetable',
    },
    {
      title: 'Manage holidays',
      description: 'Declare, edit, or remove holidays. Holiday classes are locked and excluded from percentages.',
      tab: 'holidays',
    },
  ];

  return (
    <div className="space-y-8">
      <section>
        <p className="text-sm text-slate-500">
          Academic structure overview across all B.Tech departments
        </p>
        <div className="mt-4 grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-slate-200 bg-slate-200 sm:grid-cols-3 lg:grid-cols-6">
          {statItems.map((item) => (
            <button
              key={item.label}
              type="button"
              onClick={() => onNavigate(item.tab)}
              className="flex flex-col items-start bg-white px-4 py-4 text-left transition-colors hover:bg-slate-50"
            >
              <span className="text-xs font-medium text-slate-500">{item.label}</span>
              <span className="mt-1.5 font-mono text-2xl font-semibold tracking-tight text-slate-900 tabular-nums">
                {item.value}
              </span>
            </button>
          ))}
        </div>
      </section>

      <section>
        <h2 className="text-base font-semibold text-slate-900">Administration workflows</h2>
        <div className="mt-3 divide-y divide-slate-200 overflow-hidden rounded-xl border border-slate-200 bg-white">
          {setupActions.map((action) => (
            <button
              key={action.tab}
              type="button"
              onClick={() => onNavigate(action.tab)}
              className="flex w-full items-center justify-between gap-4 px-5 py-4 text-left transition-colors hover:bg-slate-50"
            >
              <div className="min-w-0">
                <p className="text-sm font-semibold text-slate-900">{action.title}</p>
                <p className="mt-0.5 text-sm text-slate-500">{action.description}</p>
              </div>
              <ArrowRight className="h-4 w-4 shrink-0 text-slate-400" />
            </button>
          ))}
        </div>
      </section>

      <section>
        <div className="flex items-baseline justify-between">
          <h2 className="text-base font-semibold text-slate-900">Registered students</h2>
          <span className="text-xs text-slate-500 tabular-nums">{students.length} total</span>
        </div>

        <div className="mt-3 overflow-hidden rounded-xl border border-slate-200 bg-white">
          {students.length === 0 ? (
            <p className="px-5 py-8 text-center text-sm text-slate-500">
              No students have registered yet.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[600px] text-left text-sm">
                <thead className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-600">
                  <tr>
                    <th className="px-5 py-3">Student</th>
                    <th className="px-5 py-3">Roll no.</th>
                    <th className="px-5 py-3">Class</th>
                    <th className="px-5 py-3">Email</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {students.map((student) => (
                    <tr key={student.id} className="hover:bg-slate-50/70">
                      <td className="px-5 py-3 font-medium text-slate-900">{student.full_name}</td>
                      <td className="px-5 py-3 font-mono text-xs text-slate-600 tabular-nums">
                        {student.roll_number || '—'}
                      </td>
                      <td className="px-5 py-3 text-slate-600">
                        {student.academic_classes
                          ? formatClassLabel(student.academic_classes)
                          : 'Pending setup'}
                      </td>
                      <td className="px-5 py-3 text-slate-500">{student.email}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
