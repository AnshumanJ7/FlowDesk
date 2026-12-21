import { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useLocation, useParams } from 'react-router-dom';
import { ArrowLeft, MessageSquareText, Send, UserRoundCog } from 'lucide-react';
import { orgApi } from '../api/orgApi.js';
import { ticketsApi } from '../api/ticketsApi.js';
import { Alert } from '../components/Alert.jsx';
import { EmptyState } from '../components/EmptyState.jsx';
import { LoadingSpinner } from '../components/LoadingSpinner.jsx';
import { PriorityBadge, TicketStatusBadge, TicketTypeBadge, formatTicketNumber } from '../components/TicketBadges.jsx';
import { useAuth } from '../context/AuthContext.jsx';

export function TicketDetailPage() {
  const { ticketId } = useParams();
  const location = useLocation();
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const isSupport = user.role === 'AGENT' || user.role === 'ADMIN';
  const [reply, setReply] = useState('');
  const [isInternal, setIsInternal] = useState(false);
  const [actionError, setActionError] = useState('');
  const queryKey = ['tickets', 'detail', ticketId];
  const { data: response, isLoading, error, refetch } = useQuery({
    queryKey,
    queryFn: () => ticketsApi.getById(ticketId),
    retry: false,
  });
  const ticket = response?.data;
  const categoriesQuery = useQuery({ queryKey: ['categories', 'active'], queryFn: () => orgApi.listCategories(), enabled: isSupport });
  const teamsQuery = useQuery({ queryKey: ['teams'], queryFn: orgApi.listTeams, enabled: isSupport });

  const invalidateTicketData = async () => Promise.all([
    queryClient.invalidateQueries({ queryKey }),
    queryClient.invalidateQueries({ queryKey: ['tickets', 'list'] }),
    queryClient.invalidateQueries({ queryKey: ['tickets', 'summary'] }),
  ]);

  const commentMutation = useMutation({
    mutationFn: ({ body, internal }) => ticketsApi.addComment(ticketId, { body, isInternal: internal }),
    onSuccess: async () => { setReply(''); setIsInternal(false); await invalidateTicketData(); },
    onError: (mutationError) => setActionError(mutationError.message),
  });
  const statusMutation = useMutation({
    mutationFn: (status) => ticketsApi.updateStatus(ticketId, { status }),
    onSuccess: invalidateTicketData,
    onError: (mutationError) => setActionError(mutationError.message),
  });
  const priorityMutation = useMutation({
    mutationFn: (priority) => ticketsApi.updatePriority(ticketId, { priority }),
    onSuccess: invalidateTicketData,
    onError: (mutationError) => setActionError(mutationError.message),
  });
  const categoryMutation = useMutation({
    mutationFn: (categoryId) => ticketsApi.updateCategory(ticketId, { categoryId }),
    onSuccess: invalidateTicketData,
    onError: (mutationError) => setActionError(mutationError.message),
  });
  const assignMutation = useMutation({
    mutationFn: ({ teamId, assigneeId }) => ticketsApi.assign(ticketId, { teamId, assigneeId }),
    onSuccess: invalidateTicketData,
    onError: (mutationError) => setActionError(mutationError.message),
  });

  if (isLoading) return <LoadingSpinner label="Loading ticket…" />;
  if (error) return <div className="mx-auto max-w-4xl space-y-4"><Link to="/dashboard" className="inline-flex items-center gap-2 text-sm font-medium text-slate-600 hover:text-indigo-700"><ArrowLeft className="h-4 w-4" />Back to dashboard</Link><Alert variant="error" title="Ticket could not be loaded">{error.message}<button type="button" onClick={() => refetch()} className="ml-2 font-semibold underline">Retry</button></Alert></div>;
  if (!ticket) return <EmptyState title="Ticket not found" description="This ticket may have been removed or is no longer available to your account." />;

  function submitReply(event) {
    event.preventDefault();
    const body = reply.trim();
    if (!body) return;
    setActionError('');
    commentMutation.mutate({ body, internal: isSupport && isInternal });
  }

  return (
    <div className="mx-auto max-w-6xl space-y-5">
      <Link to={user.role === 'EMPLOYEE' ? '/tickets/mine' : user.role === 'AGENT' ? '/tickets/all' : '/admin/tickets'} className="inline-flex items-center gap-2 text-sm font-medium text-slate-600 hover:text-indigo-700"><ArrowLeft className="h-4 w-4" />Back to tickets</Link>
      {location.state?.created && <Alert variant="success" title="Ticket submitted">Your request has been sent to the service desk.</Alert>}
      {actionError && <Alert variant="error" title="Update failed">{actionError}</Alert>}
      <section className="rounded-xl border border-slate-200 bg-white p-5 sm:p-7">
        <div className="flex flex-wrap items-start justify-between gap-4"><div><div className="flex flex-wrap items-center gap-2"><span className="text-sm font-bold text-indigo-700">{formatTicketNumber(ticket.ticketNumber)}</span><TicketTypeBadge type={ticket.type} /><TicketStatusBadge status={ticket.status} /></div><h1 className="mt-3 text-2xl font-bold tracking-tight text-slate-950">{ticket.title}</h1></div><PriorityBadge priority={ticket.priority} /></div>
        <p className="mt-4 whitespace-pre-wrap text-sm leading-7 text-slate-700">{ticket.description}</p>
        <dl className="mt-6 grid gap-4 border-t border-slate-100 pt-5 sm:grid-cols-2 lg:grid-cols-4"><DetailItem label="Category" value={ticket.category?.name || 'Unclassified'} /><DetailItem label="Support team" value={ticket.team?.name || 'Unassigned'} /><DetailItem label="Assigned to" value={ticket.assignee?.name || 'Not assigned yet'} /><DetailItem label="Submitted" value={new Date(ticket.createdAt).toLocaleString()} /></dl>
      </section>

      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_330px]">
        <section className="overflow-hidden rounded-xl border border-slate-200 bg-white">
          <header className="flex items-center gap-2 border-b border-slate-100 px-5 py-4"><MessageSquareText className="h-4 w-4 text-slate-500" /><h2 className="font-semibold text-slate-950">Conversation</h2></header>
          <div className="divide-y divide-slate-100">
            {ticket.comments.length ? ticket.comments.map((comment) => <article key={comment.id} className="px-5 py-4"><div className="flex items-center justify-between gap-3"><p className="text-sm font-semibold text-slate-900">{comment.author.name}{comment.author.role !== 'EMPLOYEE' ? <span className="ml-2 text-xs font-normal text-slate-500">Support</span> : null}</p><time className="text-xs text-slate-500">{new Date(comment.createdAt).toLocaleString()}</time></div>{comment.isInternal && isSupport && <span className="mt-2 inline-flex rounded bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-800">Internal note</span>}<p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-slate-700">{comment.body}</p></article>) : <div className="p-5"><EmptyState icon={MessageSquareText} title="No replies yet" description="Updates from you and the support team will appear here." /></div>}
          </div>
          <form onSubmit={submitReply} className="space-y-3 border-t border-slate-100 bg-slate-50/70 p-4 sm:p-5"><label htmlFor="ticket-reply" className="block text-sm font-semibold text-slate-900">{isSupport && isInternal ? 'Internal note' : 'Reply to conversation'}</label><textarea id="ticket-reply" value={reply} onChange={(event) => setReply(event.target.value)} maxLength={3000} rows={3} required placeholder={isSupport && isInternal ? 'Add an internal note for support staff…' : 'Write a reply…'} className="w-full resize-y rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm outline-none focus:border-indigo-600 focus:ring-2 focus:ring-indigo-100" />{isSupport && <label className="flex items-center gap-2 text-sm text-slate-700"><input type="checkbox" checked={isInternal} onChange={(event) => setIsInternal(event.target.checked)} className="accent-indigo-700" />Add as internal note</label>}<div className="flex justify-end"><button type="submit" disabled={commentMutation.isPending || !reply.trim()} className="inline-flex items-center gap-2 rounded-lg bg-indigo-700 px-3.5 py-2 text-sm font-semibold text-white hover:bg-indigo-800 disabled:cursor-not-allowed disabled:opacity-50"><Send className="h-4 w-4" />{commentMutation.isPending ? 'Sending…' : isSupport && isInternal ? 'Add note' : 'Send reply'}</button></div></form>
        </section>

        <aside className="space-y-5">
          {ticket.allowedTransitions?.length > 0 && <section className="rounded-xl border border-slate-200 bg-white p-4"><h2 className="text-sm font-semibold text-slate-950">Available actions</h2><div className="mt-3 flex flex-wrap gap-2">{ticket.allowedTransitions.map((status) => <button key={status} type="button" disabled={statusMutation.isPending} onClick={() => { setActionError(''); statusMutation.mutate(status); }} className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-700 hover:border-indigo-300 hover:bg-indigo-50 hover:text-indigo-800 disabled:opacity-50">{status.replaceAll('_', ' ')}</button>)}</div></section>}
          {isSupport && <AgentControls ticket={ticket} categories={categoriesQuery.data?.data || []} teams={teamsQuery.data?.data || []} categoriesError={categoriesQuery.error} teamsError={teamsQuery.error} priorityMutation={priorityMutation} categoryMutation={categoryMutation} assignMutation={assignMutation} />}
          <ActivityPanel activities={ticket.activities} assignments={ticket.assignments} />
        </aside>
      </div>
    </div>
  );
}

function DetailItem({ label, value }) { return <div><dt className="text-xs font-medium uppercase tracking-wide text-slate-500">{label}</dt><dd className="mt-1 text-sm font-medium text-slate-900">{value}</dd></div>; }

function AgentControls({ ticket, categories, teams, categoriesError, teamsError, priorityMutation, categoryMutation, assignMutation }) {
  const [teamId, setTeamId] = useState(ticket.teamId ? String(ticket.teamId) : '');
  const [assigneeId, setAssigneeId] = useState(ticket.assigneeId ? String(ticket.assigneeId) : '');
  useEffect(() => { setTeamId(ticket.teamId ? String(ticket.teamId) : ''); setAssigneeId(ticket.assigneeId ? String(ticket.assigneeId) : ''); }, [ticket.teamId, ticket.assigneeId]);
  const agentsQuery = useQuery({ queryKey: ['agents', teamId], queryFn: () => orgApi.listActiveAgents(teamId ? Number(teamId) : undefined), enabled: Boolean(teamId) });
  const busy = priorityMutation.isPending || categoryMutation.isPending || assignMutation.isPending;
  const isClosed = ticket.status === 'CLOSED';
  const isFinalized = isClosed || ticket.status === 'RESOLVED';
  const selectedCategory = categories.find((category) => category.id === ticket.categoryId);
  const suggestedTeamId = selectedCategory?.defaultTeamId ? String(selectedCategory.defaultTeamId) : teamId;

  return <section className="space-y-4 rounded-xl border border-slate-200 bg-white p-4"><h2 className="flex items-center gap-2 text-sm font-semibold text-slate-950"><UserRoundCog className="h-4 w-4 text-slate-500" />Agent controls</h2>
    {(categoriesError || teamsError) && <Alert variant="error" title="Some controls are unavailable">{categoriesError?.message || teamsError?.message}</Alert>}
    <label className="block"><span className="mb-1 block text-xs font-medium text-slate-600">Priority</span><select aria-label="Ticket priority" value={ticket.priority} disabled={busy} onChange={(event) => priorityMutation.mutate(event.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"><option value="LOW">Low</option><option value="MEDIUM">Medium</option><option value="HIGH">High</option><option value="CRITICAL">Critical</option></select></label>
    <label className="block"><span className="mb-1 block text-xs font-medium text-slate-600">Category</span><select aria-label="Ticket category" value={ticket.categoryId} disabled={busy || isFinalized || Boolean(categoriesError)} onChange={(event) => categoryMutation.mutate(Number(event.target.value))} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"><option value={ticket.categoryId}>{ticket.category?.name || 'Current category'}</option>{categories.filter((category) => category.id !== ticket.categoryId).map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}</select></label>
    <div className="space-y-2 border-t border-slate-100 pt-3"><p className="text-xs font-semibold text-slate-600">Assignment</p><label className="block"><span className="mb-1 block text-xs text-slate-500">Team</span><select aria-label="Assignment team" value={teamId} disabled={busy || isClosed || Boolean(teamsError)} onChange={(event) => { setTeamId(event.target.value); setAssigneeId(''); }} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"><option value="">No team</option>{teams.map((team) => <option key={team.id} value={team.id}>{team.name}</option>)}</select></label><label className="block"><span className="mb-1 block text-xs text-slate-500">Agent</span><select aria-label="Assigned agent" value={assigneeId} disabled={busy || isClosed || !teamId} onChange={(event) => setAssigneeId(event.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"><option value="">Unassigned</option>{(agentsQuery.data?.data || []).map((agent) => <option key={agent.id} value={agent.id}>{agent.name} · {agent.activeTicketCount} active</option>)}</select></label>{agentsQuery.error && <p role="alert" className="text-xs text-rose-700">Could not load agents: {agentsQuery.error.message}</p>}<button type="button" disabled={busy || isClosed || !teamId} onClick={() => assignMutation.mutate({ teamId: teamId ? Number(teamId) : null, assigneeId: assigneeId ? Number(assigneeId) : null })} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50">{assignMutation.isPending ? 'Saving…' : 'Save assignment'}</button></div>
    {suggestedTeamId && ticket.teamId !== Number(suggestedTeamId) && <p className="text-xs leading-5 text-slate-500">Category routing may suggest a different team. Saving the category applies its default team route.</p>}
  </section>;
}

function ActivityPanel({ activities, assignments }) {
  const events = useMemo(() => [...activities].map((activity) => ({ ...activity, kind: 'activity' })).sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt)), [activities]);
  return <section className="rounded-xl border border-slate-200 bg-white p-4"><h2 className="text-sm font-semibold text-slate-950">Activity</h2>{events.length ? <ol className="mt-3 space-y-3">{events.map((activity) => <li key={activity.id} className="border-l-2 border-slate-200 pl-3"><p className="text-xs font-medium text-slate-800">{activityLabel(activity)}</p><p className="mt-0.5 text-[11px] text-slate-500">{activity.actor?.name || 'FlowDesk'} · {new Date(activity.createdAt).toLocaleString()}</p></li>)}</ol> : <p className="mt-3 text-xs text-slate-500">No activity recorded.</p>}{assignments.length > 0 && <div className="mt-4 border-t border-slate-100 pt-3"><p className="text-xs font-semibold text-slate-700">Assignment history</p><ol className="mt-2 space-y-2">{assignments.map((assignment) => <li key={assignment.id} className="text-xs text-slate-600"><span className="font-medium">{assignment.type}</span> · {assignment.assignee?.name || 'Unassigned'}{assignment.team ? ` · ${assignment.team.name}` : ''}<span className="mt-0.5 block text-[11px] text-slate-400">{new Date(assignment.createdAt).toLocaleString()}</span></li>)}</ol></div>}</section>;
}

function activityLabel(activity) {
  const metadata = activity.metadata || {};
  if (activity.action === 'STATUS_CHANGED') return `Status changed: ${metadata.from?.replaceAll('_', ' ')} → ${metadata.to?.replaceAll('_', ' ')}`;
  if (activity.action === 'CATEGORY_CHANGED') return `Category changed: ${metadata.fromCategoryName} → ${metadata.toCategoryName}`;
  if (activity.action === 'PRIORITY_CHANGED') return `Priority changed: ${metadata.from} → ${metadata.to}`;
  if (activity.action === 'TICKET_CREATED') return 'Ticket submitted';
  if (activity.action === 'COMMENT_ADDED') return 'Public reply added';
  if (activity.action === 'INTERNAL_NOTE_ADDED') return 'Internal note added';
  if (activity.action === 'ASSIGNED') return `Assigned to ${metadata.toAssigneeName || metadata.assigneeName || 'an agent'}`;
  if (activity.action === 'REASSIGNED') return `Reassigned to ${metadata.toAssigneeName || 'another agent'}`;
  if (activity.action === 'UNASSIGNED') return 'Removed from agent assignment';
  return activity.action.replaceAll('_', ' ').toLowerCase();
}
