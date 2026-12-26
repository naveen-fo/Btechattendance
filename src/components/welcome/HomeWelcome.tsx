import './welcome.css';
import { CalendarCheck, CalendarDays, CalendarOff, ChartColumn, LayoutDashboard, UserRound } from 'lucide-react';
import type { Profile } from '../../types/database.ts';
import { Avatar } from '../ui/Avatar.tsx';

interface HomeWelcomeProps {
  profile: Profile;
  avatarUrl?: string;
  percentage: number | null;
  onOpen: (tab: string) => void;
}

/** Welcome page shown inside the app after signing in. */
export function HomeWelcome({ profile, avatarUrl, percentage, onOpen }: HomeWelcomeProps) {
  const cards =
    profile.role === 'admin'
      ? ([
          ['overview', 'Open dashboard', LayoutDashboard, 'card3d-orange'],
          ['timetable', 'Timetable', CalendarDays, 'card3d-green'],
          ['holidays', 'Holidays', CalendarOff, 'card3d-pink'],
          ['settings', 'My profile', UserRound, 'card3d-blue'],
        ] as const)
      : ([
          ['dashboard', 'Today\'s classes', CalendarCheck, 'card3d-orange'],
          ['timetable', 'Timetable', CalendarDays, 'card3d-green'],
          ['report', 'Monthly report', ChartColumn, 'card3d-pink'],
          ['settings', profile.class_id ? 'My profile' : 'Choose class', UserRound, 'card3d-blue'],
        ] as const);

  return (
    <main className="wl-home flex min-h-screen flex-col px-4 pb-14 pt-4 text-slate-900" style={{ minHeight: '100dvh' }}>
      <div className="mx-auto flex w-full max-w-md flex-1 flex-col md:max-w-3xl">
        <div className="anim-flip rounded-3xl bg-indigo-700 p-6 text-center text-white">
          <Avatar url={avatarUrl} name={profile.full_name} className="mx-auto h-24 w-24 text-4xl ring-4 ring-white" />
          <p className="mt-4 text-sm font-semibold text-amber-300">Welcome back</p>
          <h1 className="mt-1 break-words text-2xl font-bold text-white">{profile.full_name}</h1>
          {percentage !== null && (
            <p className="mt-4 text-4xl font-bold">
              {percentage.toFixed(1)}%
              <span className="block text-sm font-medium text-indigo-100">Overall attendance</span>
            </p>
          )}
        </div>
        <div className="mt-5 grid flex-1 auto-rows-fr grid-cols-2 gap-x-3 gap-y-5 pb-2 md:grid-cols-4">
          {cards.map(([tab, label, Icon, color]) => (
            <button key={tab} type="button" onClick={() => onOpen(tab)} className={`card3d ${color}`}>
              <span className="card3d-icon">
                <Icon aria-hidden="true" className="h-8 w-8" strokeWidth={2.4} />
              </span>
              {label}
            </button>
          ))}
        </div>
      </div>
    </main>
  );
}
