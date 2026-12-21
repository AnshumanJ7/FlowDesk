import { ArrowLeft, CircleDashed } from 'lucide-react';
import { Link } from 'react-router-dom';

export function PlaceholderPage({ title, description }) {
  return (
    <section className="mx-auto max-w-3xl rounded-xl border border-slate-200 bg-white p-7 sm:p-9">
      <div className="flex h-11 w-11 items-center justify-center rounded-lg bg-slate-100 text-slate-600"><CircleDashed className="h-5 w-5" /></div>
      <h1 className="mt-5 text-2xl font-bold tracking-tight text-slate-950">{title}</h1>
      <p className="mt-2 max-w-xl text-sm leading-6 text-slate-600">{description}</p>
      <p className="mt-5 inline-flex rounded-md bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-800">Planned for a later milestone</p>
      <div className="mt-7"><Link to="/dashboard" className="inline-flex items-center gap-2 text-sm font-semibold text-indigo-700 hover:text-indigo-900"><ArrowLeft className="h-4 w-4" />Back to dashboard</Link></div>
    </section>
  );
}
