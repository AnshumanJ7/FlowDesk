import { Loader2 } from 'lucide-react';

export function LoadingSpinner({ label = 'Loading...' }) {
  return (
    <div className="flex items-center justify-center gap-2.5 py-10 text-sm text-slate-500">
      <Loader2 className="h-5 w-5 animate-spin text-indigo-600" />
      <span>{label}</span>
    </div>
  );
}
