import './welcome.css';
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
      ? [
          ['overview', 'Open dashboard', 'bg-amber-100'],
          ['timetable', 'Timetable', 'bg-emerald-100'],
          ['holidays', 'Holidays', 'bg-rose-100'],
          ['settings', 'My profile', 'bg-sky-100'],
        ]
      : [
          ['dashboard', 'Today\'s classes', 'bg-amber-100'],
          ['timetable', 'Timetable', 'bg-emerald-100'],
          ['report', 'Monthly report', 'bg-rose-100'],
          ['settings', profile.class_id ? 'My profile' : 'Choose class', 'bg-sky-100'],
        ];

  return (
    <main className="min-h-screen px-4 pb-24 pt-8 text-slate-900">
      <div className="mx-auto max-w-md md:max-w-3xl">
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
        <div className="mt-6 grid grid-cols-2 gap-3 md:grid-cols-4">
          {cards.map(([tab, label, color]) => (
            <button
              key={tab}
              type="button"
              onClick={() => onOpen(tab)}
              className={`btn-pop min-h-24 rounded-2xl p-4 text-base font-bold text-slate-900 ${color}`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>
    </main>
  );
}
