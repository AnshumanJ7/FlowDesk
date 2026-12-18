import { StatusBadge } from './StatusBadge.jsx';

const TICKET_STATUS_MAP = {
  OPEN: { label: 'Open', variant: 'warning' },
  ASSIGNED: { label: 'Assigned', variant: 'neutral' },
  IN_PROGRESS: { label: 'In Progress', variant: 'warning' },
  PENDING: { label: 'Pending User', variant: 'neutral' },
  RESOLVED: { label: 'Resolved', variant: 'success' },
  CLOSED: { label: 'Closed', variant: 'neutral' },
};

const PRIORITY_MAP = {
  LOW: { label: 'Low', variant: 'neutral' },
  MEDIUM: { label: 'Medium', variant: 'neutral' },
  HIGH: { label: 'High', variant: 'warning' },
  CRITICAL: { label: 'Critical', variant: 'danger' },
};

const TYPE_MAP = {
  INCIDENT: { label: 'Incident', variant: 'danger' },
  SERVICE_REQUEST: { label: 'Service Request', variant: 'success' },
};

const ROLE_MAP = {
  ADMIN: { label: 'Admin', variant: 'danger' },
  AGENT: { label: 'Support Agent', variant: 'warning' },
  EMPLOYEE: { label: 'Employee', variant: 'neutral' },
};

export function TicketStatusBadge({ status }) {
  const cfg = TICKET_STATUS_MAP[status] || { label: status, variant: 'neutral' };
  return <StatusBadge variant={cfg.variant}>{cfg.label}</StatusBadge>;
}

export function PriorityBadge({ priority }) {
  const cfg = PRIORITY_MAP[priority] || { label: priority, variant: 'neutral' };
  return <StatusBadge variant={cfg.variant}>{cfg.label}</StatusBadge>;
}

export function TicketTypeBadge({ type }) {
  const cfg = TYPE_MAP[type] || { label: type, variant: 'neutral' };
  return <StatusBadge variant={cfg.variant}>{cfg.label}</StatusBadge>;
}

export function RoleBadge({ role }) {
  const cfg = ROLE_MAP[role] || { label: role, variant: 'neutral' };
  return <StatusBadge variant={cfg.variant}>{cfg.label}</StatusBadge>;
}

export function formatTicketNumber(ticketNumber) {
  return `FD-${ticketNumber}`;
}
