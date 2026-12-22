import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { BookOpen, Plus, Search } from 'lucide-react';
import { knowledgeApi } from '../api/knowledgeApi.js';
import { EmptyState } from '../components/EmptyState.jsx';
import { LoadingSpinner } from '../components/LoadingSpinner.jsx';
import { useAuth } from '../context/AuthContext.jsx';

export function KnowledgePage() {
  const { user } = useAuth();
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const query = useQuery({ queryKey: ['knowledge', search, status], queryFn: () => knowledgeApi.list({ q: search, ...(user.role === 'ADMIN' && status ? { status } : {}) }) });
  return <div className="space-y-5"><header className="flex flex-wrap items-end justify-between gap-3"><div><p className="text-xs font-semibold uppercase tracking-wider text-indigo-700">Support library</p><h1 className="mt-1 text-2xl font-bold">Knowledge base</h1><p className="mt-1 text-sm text-slate-600">Published troubleshooting guides for the support team.</p></div><Link to="/knowledge/new" className="inline-flex items-center gap-2 rounded-lg bg-indigo-700 px-3 py-2 text-sm font-semibold text-white"><Plus className="h-4 w-4" />New article</Link></header>
    <div className="flex flex-wrap gap-2"><label className="flex min-w-56 flex-1 items-center gap-2 rounded-lg border bg-white px-3"><Search className="h-4 w-4 text-slate-400" /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search articles" className="w-full py-2 text-sm outline-none" /></label>{user.role === 'ADMIN' && <select value={status} onChange={(event) => setStatus(event.target.value)} className="rounded-lg border bg-white px-3 py-2 text-sm"><option value="">All statuses</option><option value="DRAFT">Drafts</option><option value="PUBLISHED">Published</option><option value="ARCHIVED">Archived</option></select>}</div>
    {query.isLoading ? <LoadingSpinner label="Loading knowledge articles" /> : query.error ? <p role="alert" className="rounded-lg bg-rose-50 p-4 text-sm text-rose-800">Could not load knowledge articles: {query.error.message}</p> : query.data.data.length ? <div className="grid gap-3 md:grid-cols-2">{query.data.data.map((article) => <Link key={article.id} to={`/knowledge/${article.id}`} className="rounded-xl border border-slate-200 bg-white p-5 hover:border-indigo-300"><div className="flex items-start justify-between gap-3"><h2 className="font-semibold">{article.title}</h2><span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px]">{article.status}</span></div>{article.summary && <p className="mt-2 line-clamp-2 text-sm text-slate-600">{article.summary}</p>}<div className="mt-3 flex flex-wrap gap-1.5">{article.tags.map((tag) => <span key={tag} className="rounded bg-indigo-50 px-2 py-0.5 text-xs text-indigo-800">{tag}</span>)}</div><p className="mt-3 text-xs text-slate-500">{article.category?.name || 'General'} · {article._count.chunks} chunks</p></Link>)}</div> : <EmptyState icon={BookOpen} title="No articles found" description="Try another search, or create a draft guide for the team." />}</div>;
}
