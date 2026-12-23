import { Building2, Loader2, Pencil, Plus, Trash2 } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import {
  createBranch,
  deleteBranch,
  listBranches,
  updateBranch,
} from '../../lib/attendanceService.ts';
import type { Branch } from '../../types/database.ts';
import { EmptyState, ErrorBanner } from '../ui/EmptyState.tsx';
import { LoadingState } from '../ui/LoadingState.tsx';
import { Modal } from '../ui/Modal.tsx';

interface BranchesManagerProps {
  onNotify: (type: 'success' | 'error' | 'info', message: string) => void;
}

export function BranchesManager({ onNotify }: BranchesManagerProps) {
  const [branches, setBranches] = useState<Branch[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Branch | null>(null);
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [saving, setSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<Branch | null>(null);
  const [deleting, setDeleting] = useState(false);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      setBranches(await listBranches());
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load branches.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const openCreate = () => {
    setEditing(null);
    setCode('');
    setName('');
    setModalOpen(true);
  };

  const openEdit = (branch: Branch) => {
    setEditing(branch);
    setCode(branch.code);
    setName(branch.name);
    setModalOpen(true);
  };

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    if (!code.trim() || !name.trim()) return;
    setSaving(true);
    try {
      if (editing) {
        const updated = await updateBranch(editing.id, { code, name });
        setBranches((prev) =>
          prev.map((b) => (b.id === updated.id ? updated : b)).sort((a, b) => a.code.localeCompare(b.code)),
        );
        onNotify('success', `Updated branch ${updated.code}.`);
      } else {
        const created = await createBranch({ code, name });
        setBranches((prev) => [...prev, created].sort((a, b) => a.code.localeCompare(b.code)));
        onNotify('success', `Added branch ${created.code}.`);
      }
      setModalOpen(false);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Could not save branch.');
    } finally {
      setSaving(false);
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await deleteBranch(deleteTarget.id);
      setBranches((prev) => prev.filter((b) => b.id !== deleteTarget.id));
      onNotify('success', `Deleted branch ${deleteTarget.code}.`);
      setDeleteTarget(null);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Could not delete branch.');
    } finally {
      setDeleting(false);
    }
  };

  if (loading) return <LoadingState rows={5} />;

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <p className="text-sm text-slate-500">
          Manage engineering departments (CSE, AI&amp;ML, ECE, EEE, Civil, Mechanical, etc.).
        </p>
        <button
          type="button"
          onClick={openCreate}
          className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg bg-[#1D4ED8] px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-[#1E40AF] whitespace-nowrap shrink-0"
        >
          <Plus className="h-4 w-4" />
          Add branch
        </button>
      </div>

      {error && <ErrorBanner message={error} onRetry={load} />}

      {branches.length === 0 ? (
        <EmptyState
          icon={<Building2 className="h-5 w-5" />}
          title="No branches yet"
          description="Add your first engineering branch to start creating academic classes and timetables."
          action={
            <button
              type="button"
              onClick={openCreate}
              className="min-h-[44px] rounded-lg bg-[#1D4ED8] px-4 py-2 text-sm font-semibold text-white hover:bg-[#1E40AF]"
            >
              Add first branch
            </button>
          }
        />
      ) : (
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
          <div className="divide-y divide-slate-100">
            {branches.map((branch) => (
              <div
                key={branch.id}
                className="flex items-center justify-between gap-4 px-5 py-4 hover:bg-slate-50/70"
              >
                <div className="min-w-0">
                  <p className="font-mono text-xs font-semibold text-[#1D4ED8]">{branch.code}</p>
                  <p className="mt-0.5 truncate text-sm font-medium text-slate-900">{branch.name}</p>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => openEdit(branch)}
                    aria-label={`Edit ${branch.code}`}
                    className="flex min-h-[40px] min-w-[40px] items-center justify-center rounded-lg text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900"
                  >
                    <Pencil className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeleteTarget(branch)}
                    aria-label={`Delete ${branch.code}`}
                    className="flex min-h-[40px] min-w-[40px] items-center justify-center rounded-lg text-slate-500 transition-colors hover:bg-red-50 hover:text-red-700"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      <Modal
        open={modalOpen}
        title={editing ? 'Edit branch' : 'Add branch'}
        description="Branch codes must be unique across the college."
        onClose={() => setModalOpen(false)}
      >
        <form onSubmit={handleSave} className="space-y-4">
          <div>
            <label htmlFor="branch-code" className="block text-sm font-medium text-slate-700">
              Branch code
            </label>
            <input
              id="branch-code"
              type="text"
              required
              value={code}
              onChange={(e) => setCode(e.target.value)}
              placeholder="e.g. CSE, AI&ML, ECE"
              className="mt-1.5 block min-h-[44px] w-full rounded-lg border border-slate-300 px-3.5 font-mono text-sm uppercase text-slate-900 placeholder:font-sans placeholder:normal-case focus:border-[#1D4ED8] focus:ring-2 focus:ring-blue-100 focus:outline-none"
            />
          </div>
          <div>
            <label htmlFor="branch-name" className="block text-sm font-medium text-slate-700">
              Full department name
            </label>
            <input
              id="branch-name"
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Computer Science & Engineering"
              className="mt-1.5 block min-h-[44px] w-full rounded-lg border border-slate-300 px-3.5 text-sm text-slate-900 focus:border-[#1D4ED8] focus:ring-2 focus:ring-blue-100 focus:outline-none"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="min-h-[44px] rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-[#1D4ED8] px-5 py-2 text-sm font-semibold text-white hover:bg-[#1E40AF] disabled:opacity-60"
            >
              {saving && <Loader2 className="h-4 w-4 animate-spin" />}
              {editing ? 'Save changes' : 'Create branch'}
            </button>
          </div>
        </form>
      </Modal>

      <Modal
        open={Boolean(deleteTarget)}
        title="Delete branch"
        description={`Remove ${deleteTarget?.code} (${deleteTarget?.name})? Branches linked to existing classes cannot be deleted.`}
        onClose={() => setDeleteTarget(null)}
        maxWidthClass="max-w-md"
      >
        <div className="flex justify-end gap-2">
          <button
            type="button"
            onClick={() => setDeleteTarget(null)}
            className="min-h-[44px] rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={confirmDelete}
            disabled={deleting}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-red-700 px-4 py-2 text-sm font-semibold text-white hover:bg-red-800 disabled:opacity-60"
          >
            {deleting && <Loader2 className="h-4 w-4 animate-spin" />}
            Delete
          </button>
        </div>
      </Modal>
    </div>
  );
}
