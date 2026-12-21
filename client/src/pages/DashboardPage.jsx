import { ArrowUpRight, CircleHelp, ClipboardList, ShieldCheck } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';

const ROLE_COPY = {
  EMPLOYEE: { title: 'Your support workspace', description: 'Use FlowDesk to get help with workplace technology and keep track of your requests.' },
  AGENT: { title: 'Your service desk workspace', description: 'Your team’s ticket queues and handling tools will be brought into this workspace next.' },
  ADMIN: { title: 'Service desk overview', description: 'Manage your support organization and monitor ticket operations from FlowDesk.' },
};

export function DashboardPage() {
  const { user } = useAuth();
  const copy = ROLE_COPY[user.role] || ROLE_COPY.EMPLOYEE;
  return (
    <div className="mx-auto max-w-6xl space-y-7">
      <header>
        <p className="text-sm font-medium text-indigo-700">Dashboard</p>
        <h1 className="mt-1 text-2xl font-bold tracking-tight text-slate-950 sm:text-3xl">{copy.title}</h1>
        <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-600">{copy.description}</p>
      </header>
      <section className="grid gap-4 lg:grid-cols-[1.4fr_1fr]">
        <div className="rounded-xl border border-slate-200 bg-white p-6 sm:p-7">
          <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-indigo-50 text-indigo-700"><ClipboardList className="h-5 w-5" /></div>
          <h2 className="mt-5 text-lg font-semibold text-slate-950">{user.role === 'EMPLOYEE' ? 'Need help with something?' : 'Ticket workspace is next'}</h2>
          <p className="mt-1 max-w-xl text-sm leading-6 text-slate-600">
            {user.role === 'EMPLOYEE' ? 'Ticket submission and tracking will be available in the next FlowDesk milestone.' : 'The ticket APIs are in place. Queue views and day-to-day workflow screens are planned next.'}
          </p>
          {user.role === 'EMPLOYEE' && <Link to="/tickets/new" className="mt-5 inline-flex items-center gap-2 rounded-lg bg-indigo-700 px-3.5 py-2 text-sm font-semibold text-white hover:bg-indigo-800">Create a ticket <ArrowUpRight className="h-4 w-4" /></Link>}
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-6">
          <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-emerald-50 text-emerald-700"><ShieldCheck className="h-5 w-5" /></div>
          <h2 className="mt-5 text-base font-semibold text-slate-950">Your account</h2>
          <dl className="mt-4 space-y-3 text-sm">
            <div><dt className="text-slate-500">Signed in as</dt><dd className="mt-0.5 font-medium text-slate-900">{user.name}</dd></div>
            <div><dt className="text-slate-500">Role</dt><dd className="mt-0.5 font-medium text-slate-900">{user.role}</dd></div>
            {user.team && <div><dt className="text-slate-500">Support team</dt><dd className="mt-0.5 font-medium text-slate-900">{user.team.name}</dd></div>}
          </dl>
        </div>
      </section>
      <section className="flex items-start gap-3 rounded-xl border border-slate-200 bg-slate-100/70 p-4">
        <CircleHelp className="mt-0.5 h-5 w-5 shrink-0 text-slate-500" />
        <div><h2 className="text-sm font-semibold text-slate-800">Building out FlowDesk</h2><p className="mt-1 text-sm leading-6 text-slate-600">Authentication and role-aware access are ready. Ticket submission, queues and administration screens will appear here as they are implemented.</p></div>
      </section>
    </div>
  );
}
