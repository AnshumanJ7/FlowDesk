import { useQuery } from '@tanstack/react-query';
import { Activity, Database, RefreshCw, Server } from 'lucide-react';
import { apiFetch } from '../../api/apiClient.js';
import { StatusBadge } from '../../components/StatusBadge.jsx';

export function SystemHealthCard() {
  const { data, error, isLoading, isFetching, refetch } = useQuery({
    queryKey: ['system-health'],
    queryFn: () => apiFetch('/health'),
    retry: false,
  });

  const health = data?.data;
  const isHealthy = Boolean(health?.status === 'ok' && health?.db === 'connected');

  return (
    <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs">
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-100 pb-4">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-slate-100 text-slate-700">
            <Activity className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-base font-semibold text-slate-900">Backend & Database Connectivity</h2>
            <p className="text-sm text-slate-500">Live status from GET /api/health</p>
          </div>
        </div>

        <div className="flex items-center gap-3">
          {isLoading ? (
            <StatusBadge variant="neutral">Checking...</StatusBadge>
          ) : isHealthy ? (
            <StatusBadge variant="success">Operational</StatusBadge>
          ) : (
            <StatusBadge variant="danger">Unavailable</StatusBadge>
          )}

          <button
            type="button"
            onClick={() => refetch()}
            disabled={isFetching}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-50"
          >
            <RefreshCw className={`h-4 w-4 ${isFetching ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>
      </div>

      {isLoading && (
        <div className="py-6 text-sm text-slate-500">Contacting FlowDesk Express API...</div>
      )}

      {error && (
        <div
          role="alert"
          className="mt-4 rounded-lg border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800"
        >
          <p className="font-medium">Health check failed ({error.code || 'NETWORK_ERROR'})</p>
          <p className="mt-1 text-rose-700">{error.message}</p>
        </div>
      )}

      {health && (
        <dl className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div className="rounded-lg bg-slate-50 p-4">
            <dt className="flex items-center gap-1.5 text-xs font-medium uppercase tracking-wide text-slate-500">
              <Server className="h-3.5 w-3.5" />
              API Environment
            </dt>
            <dd className="mt-1.5 text-sm font-semibold text-slate-900">{health.environment}</dd>
          </div>

          <div className="rounded-lg bg-slate-50 p-4">
            <dt className="flex items-center gap-1.5 text-xs font-medium uppercase tracking-wide text-slate-500">
              <Database className="h-3.5 w-3.5" />
              PostgreSQL
            </dt>
            <dd className="mt-1.5 text-sm font-semibold text-emerald-700">{health.db}</dd>
          </div>

          <div className="rounded-lg bg-slate-50 p-4">
            <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">
              Server Uptime
            </dt>
            <dd className="mt-1.5 text-sm font-semibold text-slate-900">
              {health.uptimeSeconds}s
            </dd>
          </div>
        </dl>
      )}
    </section>
  );
}
