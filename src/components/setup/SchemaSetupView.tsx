import { Check, Copy, ExternalLink, RefreshCw } from 'lucide-react';
import { useState } from 'react';
import schemaSql from '../../../supabase/schema.sql?raw';

interface SchemaSetupViewProps {
  onRecheck: () => Promise<void>;
  checking: boolean;
  errorMessage?: string | null;
}

export function SchemaSetupView({ onRecheck, checking, errorMessage }: SchemaSetupViewProps) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(schemaSql);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2500);
    } catch {
      // Fallback for restricted clipboard contexts
      const textarea = document.createElement('textarea');
      textarea.value = schemaSql;
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand('copy');
      document.body.removeChild(textarea);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2500);
    }
  };

  return (
    <div className="min-h-screen bg-[#F7F8FA] px-4 py-10 sm:px-6 lg:py-16">
      <div className="mx-auto max-w-3xl">
        <div className="mb-8">
          <p className="text-sm font-semibold text-[#1D4ED8]">CampusLedger</p>
          <h1 className="mt-2 text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
            Run the database schema in Supabase
          </h1>
          <p className="mt-2 text-base text-slate-600">
            Your Supabase project is connected, and the tables have not been created yet. Run the
            SQL script below once in your Supabase SQL Editor to create all 7 tables, unique
            constraints, holiday locking triggers, attendance functions, and Row Level Security
            policies.
          </p>
        </div>

        {errorMessage && (
          <div className="mb-6 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
            {errorMessage}
          </div>
        )}

        <div className="rounded-xl border border-slate-200 bg-white p-6">
          <ol className="space-y-4 text-sm text-slate-700">
            <li className="flex gap-3">
              <span className="font-mono text-xs font-semibold text-slate-500 pt-0.5 tabular-nums">
                01.
              </span>
              <span>
                Open your{' '}
                <a
                  href="https://supabase.com/dashboard/project/fwdtoelklnijyseebnjx/sql/new"
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 font-medium text-[#1D4ED8] underline underline-offset-2 hover:text-[#1E40AF]"
                >
                  Supabase SQL Editor
                  <ExternalLink className="h-3.5 w-3.5" />
                </a>
                .
              </span>
            </li>
            <li className="flex gap-3">
              <span className="font-mono text-xs font-semibold text-slate-500 pt-0.5 tabular-nums">
                02.
              </span>
              <span>Copy the schema script below, paste it into the editor, and click Run.</span>
            </li>
            <li className="flex gap-3">
              <span className="font-mono text-xs font-semibold text-slate-500 pt-0.5 tabular-nums">
                03.
              </span>
              <span>
                Come back here and click Check Database Connection. Signing up with{' '}
                <span className="font-mono text-xs text-slate-900">naveendondla4@gmail.com</span>{' '}
                automatically assigns the Admin role; all other accounts register as Students.
              </span>
            </li>
          </ol>

          <div className="mt-6 overflow-hidden rounded-lg border border-slate-200">
            <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50 px-4 py-2.5">
              <span className="font-mono text-xs font-medium text-slate-600">
                supabase/schema.sql
              </span>
              <button
                type="button"
                onClick={handleCopy}
                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-800 transition-colors hover:bg-slate-100 whitespace-nowrap shrink-0"
              >
                {copied ? <Check className="h-3.5 w-3.5 text-emerald-700" /> : <Copy className="h-3.5 w-3.5" />}
                {copied ? 'Copied SQL' : 'Copy Schema SQL'}
              </button>
            </div>
            <pre className="max-h-64 overflow-auto bg-slate-950 p-4 font-mono text-xs leading-relaxed text-slate-200">
              {schemaSql}
            </pre>
          </div>

          <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-xs text-slate-500">
              Tables created: profiles · branches · academic_classes · subjects · timetable ·
              holidays · attendance
            </p>
            <button
              type="button"
              onClick={onRecheck}
              disabled={checking}
              className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg bg-[#1D4ED8] px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#1E40AF] disabled:opacity-60 whitespace-nowrap shrink-0"
            >
              <RefreshCw className={`h-4 w-4 ${checking ? 'animate-spin' : ''}`} />
              {checking ? 'Checking...' : 'Check Database Connection'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
