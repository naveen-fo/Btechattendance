import { AlertCircle, CheckCircle2, X } from 'lucide-react';
import { useEffect } from 'react';

export interface ToastMessage {
  id: number;
  type: 'success' | 'error' | 'info';
  message: string;
}

interface ToastProps {
  toast: ToastMessage | null;
  onDismiss: () => void;
}

export function Toast({ toast, onDismiss }: ToastProps) {
  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(onDismiss, 4000);
    return () => window.clearTimeout(timer);
  }, [toast, onDismiss]);

  if (!toast) return null;

  const isError = toast.type === 'error';
  const isSuccess = toast.type === 'success';

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-20 left-4 right-4 z-50 mx-auto max-w-md lg:bottom-6 lg:left-auto lg:right-6"
    >
      <div
        className={`flex items-start gap-3 rounded-xl border bg-white px-4 py-3 text-sm shadow-lg transition-transform duration-150 ${
          isError
            ? 'border-red-200 text-red-900'
            : isSuccess
              ? 'border-emerald-200 text-slate-900'
              : 'border-slate-200 text-slate-900'
        }`}
      >
        {isError ? (
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-700" />
        ) : (
          <CheckCircle2
            className={`mt-0.5 h-4 w-4 shrink-0 ${isSuccess ? 'text-emerald-700' : 'text-blue-700'}`}
          />
        )}
        <p className="flex-1 leading-snug">{toast.message}</p>
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Dismiss notification"
          className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-slate-400 hover:bg-slate-100 hover:text-slate-700"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}
