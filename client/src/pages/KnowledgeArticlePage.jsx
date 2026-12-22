import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Save } from 'lucide-react';
import { knowledgeApi } from '../api/knowledgeApi.js';
import { orgApi } from '../api/orgApi.js';
import { Alert } from '../components/Alert.jsx';
import { LoadingSpinner } from '../components/LoadingSpinner.jsx';
import { useAuth } from '../context/AuthContext.jsx';

const initialForm = { title: '', summary: '', content: '', categoryId: '', tags: '' };

export function KnowledgeArticlePage({ isNew: isNewRoute = false }) {
  const { articleId } = useParams();
  // The static /knowledge/new route has no articleId param. Treat create mode
  // as an explicit route mode so it never queries /knowledge/undefined.
  const isNew = isNewRoute;
  const { user } = useAuth();
  const navigate = useNavigate();
  const client = useQueryClient();
  const articleQuery = useQuery({ queryKey: ['knowledge', 'article', articleId], queryFn: () => knowledgeApi.get(articleId), enabled: !isNew });
  const categoriesQuery = useQuery({ queryKey: ['categories', 'active'], queryFn: orgApi.listCategories });
  const [editing, setEditing] = useState(isNew);
  const [form, setForm] = useState(initialForm);
  const [error, setError] = useState('');
  const article = articleQuery.data?.data;
  useEffect(() => {
    if (article) setForm({ title: article.title, summary: article.summary || '', content: article.content, categoryId: article.categoryId || '', tags: article.tags.join(', ') });
  }, [article]);
  const canEdit = isNew || user.role === 'ADMIN' || (article?.authorId === user.id && article.status === 'DRAFT');
  const save = useMutation({
    mutationFn: () => {
      const payload = { ...form, categoryId: form.categoryId ? Number(form.categoryId) : null, tags: form.tags.split(',').map((tag) => tag.trim()).filter(Boolean) };
      return isNew ? knowledgeApi.create(payload) : knowledgeApi.update(articleId, payload);
    },
    onSuccess: async (response) => {
      await client.invalidateQueries({ queryKey: ['knowledge'] });
      if (isNew) navigate(`/knowledge/${response.data.id}`, { replace: true });
      else setEditing(false);
    },
    onError: (mutationError) => setError(mutationError.message),
  });
  const publish = useMutation({ mutationFn: () => knowledgeApi.publish(articleId), onSuccess: () => client.invalidateQueries({ queryKey: ['knowledge'] }), onError: (e) => setError(e.message) });
  const archive = useMutation({ mutationFn: () => knowledgeApi.archive(articleId), onSuccess: () => client.invalidateQueries({ queryKey: ['knowledge'] }), onError: (e) => setError(e.message) });

  if (!isNew && articleQuery.isLoading) return <LoadingSpinner label="Loading article" />;
  if (!isNew && (articleQuery.error || !article)) return <Alert variant="error" title="Article unavailable">{articleQuery.error?.message || 'Article not found or unavailable to your role.'}</Alert>;
  if (!isNew && !editing) return <div className="mx-auto max-w-4xl space-y-4"><Link to="/knowledge" className="inline-flex items-center gap-2 text-sm text-slate-600"><ArrowLeft className="h-4 w-4" />Knowledge base</Link><article className="rounded-xl border bg-white p-6"><div className="flex flex-wrap items-start justify-between gap-3"><div><span className="text-xs font-semibold text-indigo-700">{article.status} · {article.category?.name || 'General'}</span><h1 className="mt-1 text-2xl font-bold">{article.title}</h1><p className="mt-1 text-sm text-slate-500">By {article.author.name} · Updated {new Date(article.updatedAt).toLocaleDateString()}</p></div><div className="flex gap-2">{canEdit && <button type="button" onClick={() => setEditing(true)} className="rounded-lg border px-3 py-2 text-sm font-semibold">Edit</button>}{user.role === 'ADMIN' && article.status !== 'PUBLISHED' && <button type="button" disabled={publish.isPending} onClick={() => publish.mutate()} className="rounded-lg bg-indigo-700 px-3 py-2 text-sm font-semibold text-white">Publish</button>}{user.role === 'ADMIN' && article.status !== 'ARCHIVED' && <button type="button" disabled={archive.isPending} onClick={() => archive.mutate()} className="rounded-lg border px-3 py-2 text-sm">Archive</button>}</div></div>{error && <p role="alert" className="mt-3 text-sm text-rose-700">{error}</p>}{article.summary && <p className="mt-5 text-slate-700">{article.summary}</p>}<div className="mt-5 whitespace-pre-wrap text-sm leading-7 text-slate-800">{article.content}</div><div className="mt-5 flex flex-wrap gap-2">{article.tags.map((tag) => <span key={tag} className="rounded bg-indigo-50 px-2 py-1 text-xs text-indigo-800">{tag}</span>)}</div></article></div>;

  return <div className="mx-auto max-w-3xl space-y-4"><Link to={isNew ? '/knowledge' : `/knowledge/${articleId}`} className="inline-flex items-center gap-2 text-sm text-slate-600"><ArrowLeft className="h-4 w-4" />Cancel</Link><header><p className="text-xs font-semibold uppercase tracking-wider text-indigo-700">{isNew ? 'New draft' : 'Edit article'}</p><h1 className="mt-1 text-2xl font-bold">Knowledge article</h1></header>{error && <Alert variant="error" title="Could not save article">{error}</Alert>}<form onSubmit={(event) => { event.preventDefault(); setError(''); save.mutate(); }} className="space-y-4 rounded-xl border bg-white p-5"><Field label="Title"><input required minLength={4} maxLength={180} value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} className="field" /></Field><Field label="Summary"><textarea maxLength={600} rows={2} value={form.summary} onChange={(e) => setForm({ ...form, summary: e.target.value })} className="field" /></Field><Field label="Article content"><textarea required minLength={40} maxLength={30000} rows={14} value={form.content} onChange={(e) => setForm({ ...form, content: e.target.value })} className="field" /></Field><div className="grid gap-4 sm:grid-cols-2"><Field label="Category"><select value={form.categoryId} onChange={(e) => setForm({ ...form, categoryId: e.target.value })} className="field"><option value="">General</option>{(categoriesQuery.data?.data || []).map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}</select></Field><Field label="Tags (comma separated)"><input value={form.tags} onChange={(e) => setForm({ ...form, tags: e.target.value })} className="field" /></Field></div><p className="text-xs text-slate-500">Saving keeps this article as a draft. An admin must publish it before it appears in agent search and copilot retrieval.</p><button disabled={save.isPending} className="inline-flex items-center gap-2 rounded-lg bg-indigo-700 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"><Save className="h-4 w-4" />{save.isPending ? 'Saving…' : 'Save draft'}</button></form></div>;
}

function Field({ label, children }) { return <label className="block text-sm font-medium text-slate-700"><span className="mb-1 block">{label}</span>{typeof children === 'string' ? children : <div className="[&_input]:w-full [&_input]:rounded-lg [&_input]:border [&_input]:border-slate-300 [&_input]:px-3 [&_input]:py-2 [&_input]:text-sm [&_textarea]:w-full [&_textarea]:rounded-lg [&_textarea]:border [&_textarea]:border-slate-300 [&_textarea]:px-3 [&_textarea]:py-2 [&_textarea]:text-sm [&_select]:w-full [&_select]:rounded-lg [&_select]:border [&_select]:border-slate-300 [&_select]:px-3 [&_select]:py-2 [&_select]:text-sm">{children}</div>}</label>; }
