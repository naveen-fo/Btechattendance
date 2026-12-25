import { Trash2 } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { listAcademicClasses, listColleges } from '../../lib/attendanceService.ts';
import { supabase } from '../../lib/supabase.ts';
import type { AcademicClass, College } from '../../types/database.ts';
import { ErrorBanner } from '../ui/EmptyState.tsx';
import { LoadingState } from '../ui/LoadingState.tsx';

interface Props {
  onNotify: (type: 'success' | 'error' | 'info', message: string) => void;
}

export function CollegesManager({ onNotify }: Props) {
  const [colleges, setColleges] = useState<College[]>([]);
  const [classes, setClasses] = useState<AcademicClass[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [name, setName] = useState('');

  const load = async () => {
    setError(null);
    try {
      const [cols, cls] = await Promise.all([listColleges(), listAcademicClasses()]);
      setColleges(cols);
      setClasses(cls);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load colleges.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const add = async (e: FormEvent) => {
    e.preventDefault();
    const { error: rpcError } = await supabase.rpc('add_college', { p_name: name });
    if (rpcError) return onNotify('error', rpcError.message);
    setName('');
    onNotify('success', 'College added. Now add its class in Classes.');
    load();
  };

  const remove = async (college: College) => {
    if (!window.confirm(`Delete ${college.name}?`)) return;
    const { error: deleteError } = await supabase.from('colleges').delete().eq('id', college.id);
    if (deleteError) return onNotify('error', 'Delete the classes of this college first.');
    load();
  };

  if (loading) return <LoadingState rows={4} />;

  return (
    <div className="space-y-4">
      {error && <ErrorBanner message={error} onRetry={load} />}
      <p className="text-lg font-bold">{colleges.length} college{colleges.length === 1 ? '' : 's'} added</p>
      <form onSubmit={add} className="flex gap-2">
        <input aria-label="College name" placeholder="College name" required minLength={3} maxLength={100} value={name} onChange={(e) => setName(e.target.value)} className="min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3 text-sm" />
        <button type="submit" className="min-h-[44px] rounded-lg bg-[#1D4ED8] px-4 text-sm font-semibold text-white">Add</button>
      </form>
      <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white">
        {colleges.map((c) => {
          const count = classes.filter((k) => k.college_id === c.id).length;
          return (
            <li key={c.id} className="flex items-center justify-between gap-3 px-4 py-3 text-sm">
              <span>
                <span className="block font-semibold">{c.name}</span>
                <span className="block text-xs text-slate-500">
                  {count} class{count === 1 ? '' : 'es'} · {c.is_official ? 'Your college' : `Added ${new Date(c.created_at).toLocaleDateString('en-IN')}`}
                </span>
              </span>
              {!c.is_official && (
                <button type="button" aria-label={`Delete ${c.name}`} onClick={() => remove(c)} className="min-h-[40px] px-2 text-red-700">
                  <Trash2 className="h-4 w-4" />
                </button>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
