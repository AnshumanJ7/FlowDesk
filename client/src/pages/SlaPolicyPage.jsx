import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Alert } from '../components/Alert.jsx';
import { LoadingSpinner } from '../components/LoadingSpinner.jsx';
import { slaApi } from '../api/aiApi.js';

export function SlaPolicyPage() {
  const queryClient = useQueryClient();
  const query = useQuery({ queryKey: ['sla', 'policies'], queryFn: slaApi.getPolicies, retry: false });
  const mutation = useMutation({ mutationFn: ({ priority, values }) => slaApi.updatePolicy(priority, values), onSuccess: () => queryClient.invalidateQueries({ queryKey: ['sla', 'policies'] }) });
  if (query.isLoading) return <LoadingSpinner label="Loading SLA policies…" />;
  if (query.error) return <Alert variant="error" title="SLA policies unavailable">{query.error.message}</Alert>;
  return <div className="mx-auto max-w-5xl space-y-5"><header><p className="text-sm font-medium text-indigo-700">Administration</p><h1 className="mt-1 text-2xl font-bold tracking-tight text-slate-950">SLA policies</h1><p className="mt-2 text-sm text-slate-600">Targets use elapsed minutes. Pending tickets pause both clocks.</p></header>{mutation.error && <Alert variant="error" title="Policy not saved">{mutation.error.message}</Alert>}<div className="grid gap-4 md:grid-cols-2">{query.data.data.map((policy) => <PolicyCard key={policy.priority} policy={policy} busy={mutation.isPending} onSave={(values) => mutation.mutate({ priority: policy.priority, values })} />)}</div></div>;
}

function PolicyCard({ policy, busy, onSave }) {
  const [firstResponseMinutes, setFirstResponseMinutes] = useState(policy.firstResponseMinutes);
  const [resolutionMinutes, setResolutionMinutes] = useState(policy.resolutionMinutes);
  const [atRiskMinutes, setAtRiskMinutes] = useState(policy.atRiskMinutes);
  return <form onSubmit={(event) => { event.preventDefault(); onSave({ firstResponseMinutes: Number(firstResponseMinutes), resolutionMinutes: Number(resolutionMinutes), atRiskMinutes: Number(atRiskMinutes) }); }} className="space-y-3 rounded-xl border border-slate-200 bg-white p-5"><h2 className="text-base font-semibold">{policy.priority}</h2><NumberField label="First response target (minutes)" value={firstResponseMinutes} onChange={setFirstResponseMinutes} max={100800} /><NumberField label="Resolution target (minutes)" value={resolutionMinutes} onChange={setResolutionMinutes} max={201600} /><NumberField label="At-risk threshold (minutes)" value={atRiskMinutes} onChange={setAtRiskMinutes} max={10080} /><button type="submit" disabled={busy || Number(firstResponseMinutes) > Number(resolutionMinutes)} className="rounded-lg bg-indigo-700 px-3 py-2 text-sm font-semibold text-white hover:bg-indigo-800 disabled:opacity-50">Save policy</button>{Number(firstResponseMinutes) > Number(resolutionMinutes) && <p className="text-xs text-rose-700">The first response target must not exceed the resolution target.</p>}</form>;
}

function NumberField({ label, value, onChange, max }) {
  return <label className="block text-sm"><span className="mb-1 block text-slate-600">{label}</span><input type="number" min="1" max={max} required value={value} onChange={(event) => onChange(event.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2" /></label>;
}
