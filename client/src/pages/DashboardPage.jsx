import { useQuery } from '@tanstack/react-query';
import { ArrowRight, ClipboardList, Plus, Ticket } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Alert } from '../components/Alert.jsx';
import { EmptyState } from '../components/EmptyState.jsx';
import { LoadingSpinner } from '../components/LoadingSpinner.jsx';
import { PriorityBadge, TicketStatusBadge, TicketTypeBadge, formatTicketNumber } from '../components/TicketBadges.jsx';
import { ticketsApi } from '../api/ticketsApi.js';
import { aiApi } from '../api/aiApi.js';
import { useAuth } from '../context/AuthContext.jsx';

const ROLE_COPY = {
  EMPLOYEE: { title: 'Your support workspace', description: 'Raise an IT request and keep track of your support tickets.' },
  AGENT: { title: 'Your service desk workspace', description: 'Work your queue, help employees, and keep tickets moving.' },
  ADMIN: { title: 'Service desk overview', description: 'Review ticket activity and support operations across FlowDesk.' },
};

export function DashboardPage() {
  const { user } = useAuth();
  const copy = ROLE_COPY[user.role] || ROLE_COPY.EMPLOYEE;
  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['tickets', 'summary'],
    queryFn: ticketsApi.getSummary,
    retry: false,
  });
  const aiMetricsQuery = useQuery({ queryKey: ['ai', 'metrics'], queryFn: aiApi.getMetrics, enabled: user.role === 'ADMIN', retry: false });
  const summary = data?.data;
  const openCount = summary?.byStatus?.OPEN || 0;
  const inProgressCount = (summary?.byStatus?.ASSIGNED || 0) + (summary?.byStatus?.IN_PROGRESS || 0) + (summary?.byStatus?.PENDING || 0);
  const resolvedCount = (summary?.byStatus?.RESOLVED || 0) + (summary?.byStatus?.CLOSED || 0);

  return (
    <div className="mx-auto max-w-6xl space-y-7">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div><p className="text-sm font-medium text-indigo-700">Dashboard</p><h1 className="mt-1 text-2xl font-bold tracking-tight text-slate-950 sm:text-3xl">{copy.title}</h1><p className="mt-2 max-w-2xl text-sm leading-6 text-slate-600">{copy.description}</p></div>
        {user.role === 'EMPLOYEE' && <Link to="/tickets/new" className="inline-flex items-center gap-2 rounded-lg bg-indigo-700 px-3.5 py-2.5 text-sm font-semibold text-white hover:bg-indigo-800"><Plus className="h-4 w-4" />New ticket</Link>}
      </header>

      {error && <Alert variant="error" title="Ticket summary unavailable">{error.message}<button type="button" onClick={() => refetch()} className="ml-2 font-semibold underline">Retry</button></Alert>}
      {isLoading ? <LoadingSpinner label="Loading ticket summary…" /> : summary && <>
        <section aria-label="Ticket summary" className="grid gap-3 sm:grid-cols-3">
          <SummaryCard label={user.role === 'EMPLOYEE' ? 'My tickets' : 'Accessible tickets'} value={summary.total} hint="All statuses" />
          <SummaryCard label="Active" value={openCount + inProgressCount} hint={`${openCount} open · ${inProgressCount} assigned or in progress`} />
          <SummaryCard label="Resolved or closed" value={resolvedCount} hint="Completed tickets" />
        </section>
        {user.role !== 'EMPLOYEE' && summary.sla && <section aria-label="SLA overview" className="grid gap-3 sm:grid-cols-4"><SummaryCard label="SLAs on track" value={summary.sla.ON_TRACK} hint="Within current targets" /><SummaryCard label="SLAs at risk" value={summary.sla.AT_RISK} hint="Approaching a deadline" /><SummaryCard label="SLAs breached" value={summary.sla.BREACHED} hint="Requires support review" /><SummaryCard label="SLAs paused" value={summary.sla.PAUSED} hint="Waiting on requester or workflow" /></section>}
        {user.role === 'ADMIN' && aiMetricsQuery.data?.data && <section className="grid gap-3 sm:grid-cols-3"><SummaryCard label="AI classifications" value={aiMetricsQuery.data.data.totalClassifications} hint={`${aiMetricsQuery.data.data.failed} failed · ${aiMetricsQuery.data.data.retries} retries`} /><SummaryCard label="Agent acceptance" value={aiMetricsQuery.data.data.accepted} hint={`${aiMetricsQuery.data.data.corrected} corrected · ${aiMetricsQuery.data.data.rejected} rejected`} /><SummaryCard label="AI estimated cost" value={`$${aiMetricsQuery.data.data.estimatedCostUsd}`} hint={`${aiMetricsQuery.data.data.tokens.input + aiMetricsQuery.data.data.tokens.output} tokens`} /></section>}
        {user.role === 'ADMIN' && summary.adminBreakdown && <section className="grid gap-4 lg:grid-cols-2"><Breakdown title="Active tickets by team" rows={summary.adminBreakdown.activeByTeam} valueKey="activeTickets" /><Breakdown title="Tickets by category" rows={summary.adminBreakdown.totalByCategory} valueKey="totalTickets" /><Breakdown title="Tickets by priority" rows={summary.adminBreakdown.ticketsByPriority} valueKey="totalTickets" /><Breakdown title="Agent workload" rows={summary.adminBreakdown.workloadByAgent} valueKey="activeTickets" /></section>}
        <section className="overflow-hidden rounded-xl border border-slate-200 bg-white">
          <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4"><div><h2 className="font-semibold text-slate-950">Recent tickets</h2><p className="mt-0.5 text-xs text-slate-500">Recently updated in your workspace</p></div><Link to={user.role === 'EMPLOYEE' ? '/tickets/mine' : user.role === 'AGENT' ? '/tickets/all' : '/admin/tickets'} className="inline-flex items-center gap-1 text-sm font-semibold text-indigo-700 hover:text-indigo-900">View all <ArrowRight className="h-4 w-4" /></Link></div>
          {summary.recentTickets.length === 0 ? <div className="p-5"><EmptyState icon={ClipboardList} title="No tickets yet" description="When a ticket is submitted, it will appear here." action={user.role === 'EMPLOYEE' ? <Link to="/tickets/new" className="text-sm font-semibold text-indigo-700">Create your first ticket</Link> : null} /></div> : <div className="divide-y divide-slate-100">{summary.recentTickets.map((ticket) => <TicketRow key={ticket.id} ticket={ticket} />)}</div>}
        </section>
      </>}
      {!isLoading && !summary && !error && <EmptyState icon={Ticket} title="Ticket summary is empty" description="Ticket information will appear here when available." />}
    </div>
  );
}

function SummaryCard({ label, value, hint }) {
  return <div className="rounded-xl border border-slate-200 bg-white p-4"><p className="text-sm font-medium text-slate-500">{label}</p><p className="mt-2 text-2xl font-bold tracking-tight text-slate-950">{value}</p><p className="mt-1 text-xs text-slate-500">{hint}</p></div>;
}

function TicketRow({ ticket }) {
  return <Link to={`/tickets/${ticket.id}`} className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 hover:bg-slate-50"><div className="min-w-0 flex-1"><div className="flex flex-wrap items-center gap-2"><span className="text-xs font-semibold text-indigo-700">{formatTicketNumber(ticket.ticketNumber)}</span><TicketTypeBadge type={ticket.type} /><TicketStatusBadge status={ticket.status} /></div><p className="mt-1.5 truncate text-sm font-semibold text-slate-900">{ticket.title}</p><p className="mt-1 text-xs text-slate-500">{ticket.category?.name || 'Unclassified'} · Updated {new Date(ticket.updatedAt).toLocaleDateString()}</p></div><PriorityBadge priority={ticket.priority} /></Link>;
}

function Breakdown({ title, rows, valueKey }) {
  return <section className="rounded-xl border border-slate-200 bg-white p-5"><h2 className="font-semibold text-slate-950">{title}</h2><div className="mt-3 divide-y divide-slate-100">{rows.length ? rows.map((row) => <div key={row.id} className="flex justify-between gap-4 py-2.5 text-sm"><span className="text-slate-600">{row.name}</span><span className="font-semibold text-slate-950">{row[valueKey]}</span></div>) : <p className="py-3 text-sm text-slate-500">No records</p>}</div></section>;
}
