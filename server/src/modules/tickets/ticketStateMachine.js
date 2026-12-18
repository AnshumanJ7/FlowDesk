import { AppError } from '../../utils/AppError.js';

export const TICKET_STATUSES = ['OPEN', 'ASSIGNED', 'IN_PROGRESS', 'PENDING', 'RESOLVED', 'CLOSED'];
export const TICKET_PRIORITIES = ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'];
export const TICKET_TYPES = ['INCIDENT', 'SERVICE_REQUEST'];

/**
 * Explicit lifecycle transition rules.
 * Keys are current statuses; values map target status -> allowed roles/checks.
 */
const TRANSITION_MAP = {
  OPEN: {
    ASSIGNED: ['AGENT', 'ADMIN'],
    IN_PROGRESS: ['AGENT', 'ADMIN'],
  },
  ASSIGNED: {
    IN_PROGRESS: ['AGENT', 'ADMIN'],
    OPEN: ['AGENT', 'ADMIN'],
  },
  IN_PROGRESS: {
    PENDING: ['AGENT', 'ADMIN'],
    RESOLVED: ['AGENT', 'ADMIN'],
  },
  PENDING: {
    IN_PROGRESS: ['AGENT', 'ADMIN'],
    RESOLVED: ['AGENT', 'ADMIN'],
  },
  RESOLVED: {
    CLOSED: ['EMPLOYEE', 'AGENT', 'ADMIN'],
    IN_PROGRESS: ['EMPLOYEE', 'AGENT', 'ADMIN'],
  },
  CLOSED: {},
};

export function validateStatusTransition({ fromStatus, toStatus, actor, ticket }) {
  if (fromStatus === toStatus) {
    throw new AppError(`Ticket is already in status ${toStatus}`, 400, 'INVALID_STATUS_TRANSITION');
  }

  const allowedTargets = TRANSITION_MAP[fromStatus] || {};
  const allowedRoles = allowedTargets[toStatus];

  if (!allowedRoles) {
    throw new AppError(
      `Invalid status transition from ${fromStatus} to ${toStatus}`,
      400,
      'INVALID_STATUS_TRANSITION',
    );
  }

  if (!allowedRoles.includes(actor.role)) {
    throw new AppError(
      `Role ${actor.role} is not permitted to transition ticket from ${fromStatus} to ${toStatus}`,
      403,
      'FORBIDDEN',
    );
  }

  // Employees can only close or reopen their own resolved tickets
  if (actor.role === 'EMPLOYEE' && ticket.requesterId !== actor.id) {
    throw new AppError('You can only update your own tickets', 403, 'FORBIDDEN');
  }
}

export function getAllowedTransitionsForActor({ status, actor, ticket }) {
  const allowedTargets = TRANSITION_MAP[status] || {};
  return Object.entries(allowedTargets)
    .filter(([, roles]) => {
      if (!roles.includes(actor.role)) return false;
      if (actor.role === 'EMPLOYEE' && ticket.requesterId !== actor.id) return false;
      return true;
    })
    .map(([targetStatus]) => targetStatus);
}
