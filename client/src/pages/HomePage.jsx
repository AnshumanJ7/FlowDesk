import { SystemHealthCard } from '../features/health/SystemHealthCard.jsx';

export function HomePage() {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">
          FlowDesk Platform Foundation
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          Milestone 0 verifies end-to-end communication between React, Express, and PostgreSQL
          before introducing authentication and ticket workflows.
        </p>
      </div>

      <SystemHealthCard />
    </div>
  );
}
