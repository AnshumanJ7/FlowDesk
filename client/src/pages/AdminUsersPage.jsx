import { cloneElement, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { orgApi } from '../api/orgApi.js';
import { Alert } from '../components/Alert.jsx';
import { LoadingSpinner } from '../components/LoadingSpinner.jsx';

export function AdminUsersPage() {
  const client = useQueryClient();
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [form, setForm] = useState({ name: '', email: '', password: '', teamId: '' });
  const [notice, setNotice] = useState('');
  const users = useQuery({ queryKey: ['admin', 'users', search, page], queryFn: () => orgApi.listUsers({ search, page, limit: 20 }) });
  const teams = useQuery({ queryKey: ['teams'], queryFn: orgApi.listTeams });
  const create = useMutation({ mutationFn: (payload) => orgApi.createUser(payload), onSuccess: () => { setForm({ name: '', email: '', password: '', teamId: '' }); setNotice('Agent account created. Share the credentials securely with the agent.'); client.invalidateQueries({ queryKey: ['admin', 'users'] }); } });
  const update = useMutation({ mutationFn: ({ id, payload }) => orgApi.updateUser(id, payload), onSuccess: () => client.invalidateQueries({ queryKey: ['admin', 'users'] }) });
  const error = create.error || update.error;
  function submit(event) {
    event.preventDefault(); setNotice('');
    create.mutate({ name: form.name.trim(), email: form.email.trim(), password: form.password, role: 'AGENT', teamId: form.teamId ? Number(form.teamId) : null });
  }
  return <div className="space-y-6">
    <header><p className="text-sm font-medium text-indigo-700">Administration</p><h1 className="mt-1 text-2xl font-bold">Users</h1><p className="mt-2 text-sm text-slate-600">Review accounts and create support agents. Passwords are never returned by the API.</p></header>
    {error && <Alert variant="error" title="User operation failed">{error.message}</Alert>}{notice && <Alert variant="success">{notice}</Alert>}
    <section className="rounded-xl border border-slate-200 bg-white p-5"><h2 className="font-semibold">Create agent</h2><form onSubmit={submit} className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
      <Field label="Name"><input required minLength="2" maxLength="100" value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} /></Field>
      <Field label="Email"><input type="email" required value={form.email} onChange={e => setForm({ ...form, email: e.target.value })} /></Field>
      <Field label="Temporary password"><input type="password" required minLength="8" maxLength="128" autoComplete="new-password" value={form.password} onChange={e => setForm({ ...form, password: e.target.value })} /></Field>
      <Field label="Support team"><select value={form.teamId} onChange={e => setForm({ ...form, teamId: e.target.value })}><option value="">No team</option>{(teams.data?.data || []).map(team => <option key={team.id} value={team.id}>{team.name}</option>)}</select></Field>
      <button disabled={create.isPending || teams.isLoading} className="self-end rounded-lg bg-indigo-700 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">{create.isPending ? 'Creating…' : 'Create agent'}</button>
    </form>{teams.error && <p className="mt-2 text-sm text-rose-700">Teams could not be loaded: {teams.error.message}</p>}</section>
    <section className="rounded-xl border border-slate-200 bg-white p-5"><div className="flex flex-wrap items-center justify-between gap-3"><h2 className="font-semibold">Accounts</h2><input aria-label="Search users" placeholder="Search name or email" value={search} onChange={e => { setSearch(e.target.value); setPage(1); }} className="rounded-lg border px-3 py-2 text-sm" /></div>
    {users.isLoading ? <LoadingSpinner label="Loading users" /> : users.error ? <p role="alert" className="mt-4 text-sm text-rose-700">Users unavailable: {users.error.message}</p> : users.data.data.length === 0 ? <p className="mt-4 text-sm text-slate-600">No matching accounts.</p> : <div className="mt-4 overflow-x-auto"><table className="w-full min-w-[800px] text-left text-sm"><thead className="border-b text-xs uppercase text-slate-500"><tr><th className="p-2">Name</th><th className="p-2">Email</th><th className="p-2">Role</th><th className="p-2">Team</th><th className="p-2">Status</th><th className="p-2">Account action</th></tr></thead><tbody>{users.data.data.map(user => <tr key={user.id} className="border-b last:border-0"><td className="p-2 font-medium">{user.name}</td><td className="p-2">{user.email}</td><td className="p-2">{user.role}</td><td className="p-2">{user.role === 'AGENT' ? <select aria-label={`Team for ${user.name}`} disabled={update.isPending} value={user.teamId || ''} onChange={e => update.mutate({ id: user.id, payload: { teamId: e.target.value ? Number(e.target.value) : null } })} className="rounded border px-2 py-1"><option value="">No team</option>{(teams.data?.data || []).map(team => <option key={team.id} value={team.id}>{team.name}</option>)}</select> : user.team?.name || '—'}</td><td className="p-2">{user.isActive ? 'Active' : 'Inactive'}</td><td className="p-2">{user.role !== 'ADMIN' && <button disabled={update.isPending} onClick={() => update.mutate({ id: user.id, payload: { isActive: !user.isActive } })} className="font-semibold text-indigo-700">{user.isActive ? 'Deactivate' : 'Activate'}</button>}</td></tr>)}</tbody></table><div className="mt-3 flex items-center justify-between text-xs text-slate-500"><span>Showing {users.data.data.length} of {users.data.meta.total} accounts</span><div className="flex gap-2"><button type="button" disabled={page <= 1} onClick={() => setPage(page - 1)} className="rounded border px-2 py-1 disabled:opacity-40">Previous</button><span className="py-1">Page {users.data.meta.page} of {users.data.meta.totalPages}</span><button type="button" disabled={page >= users.data.meta.totalPages} onClick={() => setPage(page + 1)} className="rounded border px-2 py-1 disabled:opacity-40">Next</button></div></div></div>}</section>
  </div>;
}

function Field({ label, children }) { return <label className="block text-sm"><span className="mb-1 block text-slate-600">{label}</span>{cloneElement(children, { className: `w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm ${children.props.className || ''}` })}</label>; }
