import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { Plus, Search, Ticket as TicketIcon } from 'lucide-react';
import { ticketsApi } from '../api/ticketsApi.js';
import { Alert } from '../components/Alert.jsx';
import { EmptyState } from '../components/EmptyState.jsx';
import { LoadingSpinner } from '../components/LoadingSpinner.jsx';
import { Pagination } from '../components/Pagination.jsx';
import { PriorityBadge, TicketStatusBadge, TicketTypeBadge, formatTicketNumber } from '../components/TicketBadges.jsx';

const MODE_COPY = {
  employee: { title: 'My tickets', description: 'Track requests you have submitted to the service desk.' },
  'my-assigned': { title: 'My queue', description: 'Tickets currently assigned to you.' },
  team: { title: 'Team queue', description: 'Tickets routed to your support team.' },
  all: { title: 'Accessible tickets', description: 'Tickets available to you across your role and team scope.' },
};

export function TicketListPage({ mode = 'employee' }) {
  const [page, setPage] = useState(1);
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const [type, setType] = useState('');
  const copy = MODE_COPY[mode] || MODE_COPY.all;
  const params = { page, limit: 15, search, status, type, ...(mode !== 'employee' ? { queue: mode } : {}) };
  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['tickets', 'list', mode, params],
    queryFn: () => ticketsApi.list(params),
    retry: false,
  });
  const tickets = data?.data || [];
  const meta = data?.meta;

  function applySearch(event) {
    event.preventDefault();
    setPage(1);
    setSearch(searchInput.trim());
  }

  return (
    <div className="mx-auto max-w-6xl space-y-5">
      <header className="flex flex-wrap items-end justify-between gap-4"><div><p className="text-sm font-medium text-indigo-700">Ticket workspace</p><h1 className="mt-1 text-2xl font-bold tracking-tight text-slate-950">{copy.title}</h1><p className="mt-2 text-sm text-slate-600">{copy.description}</p></div>{mode === 'employee' && <Link to="/tickets/new" className="inline-flex items-center gap-2 rounded-lg bg-indigo-700 px-3.5 py-2.5 text-sm font-semibold text-white hover:bg-indigo-800"><Plus className="h-4 w-4" />New ticket</Link>}</header>
      <section className="rounded-xl border border-slate-200 bg-white">
        <div className="grid gap-3 border-b border-slate-100 p-4 md:grid-cols-[minmax(200px,1fr)_180px_190px_auto]">
          <form onSubmit={applySearch} className="relative"><Search aria-hidden="true" className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" /><input aria-label="Search tickets" value={searchInput} onChange={(event) => setSearchInput(event.target.value)} placeholder="Search tickets or ticket number" className="w-full rounded-lg border border-slate-300 py-2 pl-9 pr-3 text-sm outline-none focus:border-indigo-600 focus:ring-2 focus:ring-indigo-100" /></form>
          <FilterSelect label="Status" value={status} onChange={(value) => { setPage(1); setStatus(value); }} options={['OPEN', 'ASSIGNED', 'IN_PROGRESS', 'PENDING', 'RESOLVED', 'CLOSED']} />
          <FilterSelect label="Type" value={type} onChange={(value) => { setPage(1); setType(value); }} options={['INCIDENT', 'SERVICE_REQUEST']} />
          <button onClick={applySearch} type="button" className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50">Search</button>
        </div>
        {error && <div className="p-4"><Alert variant="error" title="Tickets could not be loaded">{error.message}<button type="button" onClick={() => refetch()} className="ml-2 font-semibold underline">Retry</button></Alert></div>}
        {isLoading ? <LoadingSpinner label="Loading tickets…" /> : !error && tickets.length === 0 ? <div className="p-5"><EmptyState icon={TicketIcon} title={search || status || type ? 'No matching tickets' : 'No tickets yet'} description={search || status || type ? 'Try changing the search or filters.' : mode === 'employee' ? 'When you submit a ticket, it will appear here.' : 'There are no tickets in this queue right now.'} action={mode === 'employee' && !search && !status && !type ? <Link to="/tickets/new" className="text-sm font-semibold text-indigo-700">Create a ticket</Link> : null} /></div> : !error && <>
          <div className="hidden grid-cols-[minmax(0,1fr)_150px_130px_110px] gap-4 bg-slate-50 px-5 py-2.5 text-[11px] font-semibold uppercase tracking-wide text-slate-500 sm:grid"><span>Ticket</span><span>Status</span><span>Type</span><span>Priority</span></div>
          <div className="divide-y divide-slate-100">{tickets.map((ticket) => <TicketListRow key={ticket.id} ticket={ticket} />)}</div>
          <Pagination meta={meta} onPageChange={setPage} />
        </>}
      </section>
      {!isLoading && !error && meta && <p className="text-xs text-slate-500">Showing {tickets.length} of {meta.total} tickets</p>}
    </div>
  );
}

function FilterSelect({ label, value, onChange, options }) {
  const plural = label === 'Status' ? 'statuses' : `${label.toLowerCase()}s`;
  return <label className="flex items-center gap-2"><span className="sr-only">Filter by {label}</span><select aria-label={`Filter by ${label}`} value={value} onChange={(event) => onChange(event.target.value)} className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700 outline-none focus:border-indigo-600 focus:ring-2 focus:ring-indigo-100"><option value="">All {plural}</option>{options.map((option) => <option key={option} value={option}>{option.replaceAll('_', ' ')}</option>)}</select></label>;
}

function TicketListRow({ ticket }) {
  return <Link to={`/tickets/${ticket.id}`} className="grid gap-2 px-4 py-4 hover:bg-slate-50 sm:grid-cols-[minmax(0,1fr)_150px_130px_110px] sm:items-center sm:gap-4 sm:px-5"><span className="min-w-0"><span className="flex flex-wrap items-center gap-2"><span className="text-xs font-semibold text-indigo-700">{formatTicketNumber(ticket.ticketNumber)}</span><span className="text-xs text-slate-500">{ticket.category?.name || 'Unclassified'}</span></span><span className="mt-1 block truncate text-sm font-semibold text-slate-900">{ticket.title}</span><span className="mt-1 block text-xs text-slate-500">Updated {new Date(ticket.updatedAt).toLocaleString()}</span></span><span><span className="sm:hidden mr-2 text-xs text-slate-500">Status</span><TicketStatusBadge status={ticket.status} /></span><span><span className="sm:hidden mr-2 text-xs text-slate-500">Type</span><TicketTypeBadge type={ticket.type} /></span><span><span className="sm:hidden mr-2 text-xs text-slate-500">Priority</span><PriorityBadge priority={ticket.priority} /></span></Link>;
}
