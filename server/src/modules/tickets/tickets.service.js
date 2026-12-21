import { prisma } from '../../config/db.js';
import { AppError } from '../../utils/AppError.js';
import { buildPaginationMeta, parsePagination } from '../../utils/pagination.js';
import { recordActivity } from './activity.service.js';
import { findLeastLoadedAgent } from './assignment.service.js';
import { TRIAGE_CATEGORY_NAME } from '../categories/triage.js';
import { createSlaForTicket, recalculateSlaPriority, syncSlaLifecycle } from '../sla/sla.service.js';
import { assessmentForPriority, calculatePriority } from './priorityPolicy.js';
import {
  getAllowedTransitionsForActor,
  TICKET_PRIORITIES,
  TICKET_STATUSES,
  TICKET_TYPES,
  validateStatusTransition,
} from './ticketStateMachine.js';

const USER_SUMMARY_SELECT = {
  id: true,
  name: true,
  email: true,
  role: true,
};

const TICKET_LIST_INCLUDE = {
  requester: { select: USER_SUMMARY_SELECT },
  assignee: { select: USER_SUMMARY_SELECT },
  team: { select: { id: true, name: true } },
  category: { select: { id: true, name: true } },
};

export function buildVisibilityWhere(actor) {
  if (actor.role === 'ADMIN') {
    return {};
  }

  if (actor.role === 'AGENT') {
    const triageQueue = {
      assigneeId: null,
      category: { name: TRIAGE_CATEGORY_NAME },
    };
    if (actor.teamId) {
      return {
        OR: [{ assigneeId: actor.id }, { teamId: actor.teamId }, triageQueue],
      };
    }
    return { OR: [{ assigneeId: actor.id }, triageQueue] };
  }

  return { requesterId: actor.id };
}

function canActorAccessTicket(actor, ticket) {
  if (actor.role === 'ADMIN') return true;
  if (actor.role === 'EMPLOYEE') return ticket.requesterId === actor.id;
  if (actor.role === 'AGENT') {
    return (
      ticket.assigneeId === actor.id ||
      Boolean(actor.teamId && ticket.teamId === actor.teamId) ||
      (ticket.assigneeId === null && ticket.category?.name === TRIAGE_CATEGORY_NAME)
    );
  }
  return false;
}

async function fetchAccessibleTicketOrThrow(client, actor, ticketId) {
  const ticket = await client.ticket.findUnique({
    where: { id: ticketId },
    include: TICKET_LIST_INCLUDE,
  });

  if (!ticket) {
    throw new AppError('Ticket not found', 404, 'TICKET_NOT_FOUND');
  }

  if (!canActorAccessTicket(actor, ticket)) {
    throw new AppError('You do not have permission to access this ticket', 403, 'FORBIDDEN');
  }

  return ticket;
}

export async function createTicket(actor, { title, description, categoryId, priority, type }) {
  return prisma.$transaction(async (tx) => {
    let resolvedCategoryId = categoryId;
    if (resolvedCategoryId === undefined && actor.role === 'EMPLOYEE') {
      const triageCategory = await tx.category.findUnique({
        where: { name: TRIAGE_CATEGORY_NAME },
        select: { id: true, isActive: true },
      });
      if (!triageCategory?.isActive) {
        throw new AppError('Ticket triage is not configured', 503, 'TRIAGE_NOT_CONFIGURED');
      }
      resolvedCategoryId = triageCategory.id;
    }
    if (resolvedCategoryId === undefined) {
      throw new AppError('A category is required for this ticket', 400, 'INVALID_CATEGORY');
    }

    const category = await tx.category.findUnique({
      where: { id: resolvedCategoryId },
      include: { defaultTeam: { select: { id: true, name: true } } },
    });

    if (!category || !category.isActive) {
      throw new AppError('Selected category is invalid or inactive', 400, 'INVALID_CATEGORY');
    }

    const assignedAgent = await findLeastLoadedAgent(tx, category.defaultTeamId);
    const initialStatus = assignedAgent ? 'ASSIGNED' : 'OPEN';

    const ticket = await tx.ticket.create({
      data: {
        title,
        description,
        type,
        priority,
        status: initialStatus,
        requesterId: actor.id,
        categoryId: category.id,
        teamId: category.defaultTeamId,
        assigneeId: assignedAgent ? assignedAgent.id : null,
      },
      include: TICKET_LIST_INCLUDE,
    });
    await tx.classificationJob.create({ data: { ticketId: ticket.id } });
    await createSlaForTicket(tx, ticket.id, priority);

    if (assignedAgent) {
      await tx.user.update({
        where: { id: assignedAgent.id },
        data: { lastAssignedAt: new Date() },
      });
    }

    await tx.assignment.create({
      data: {
        ticketId: ticket.id,
        teamId: category.defaultTeamId,
        assigneeId: assignedAgent ? assignedAgent.id : null,
        assignedById: null,
        type: assignedAgent ? 'AUTO' : 'UNASSIGN',
        note: assignedAgent
          ? `Auto-assigned to ${assignedAgent.name} (${category.defaultTeam.name})`
          : `Queued in ${category.defaultTeam.name} (no active agents available)`,
      },
    });

    await recordActivity(tx, {
      ticketId: ticket.id,
      actorId: actor.id,
      action: 'TICKET_CREATED',
      metadata: {
        type,
        priority,
        category: category.name,
      },
    });

    if (assignedAgent) {
      await recordActivity(tx, {
        ticketId: ticket.id,
        actorId: null,
        action: 'ASSIGNED',
        metadata: {
          assignmentType: 'AUTO',
          teamName: category.defaultTeam.name,
          assigneeName: assignedAgent.name,
        },
      });
    }

    return ticket;
  });
}

function buildFilterWhere(actor, query) {
  const conditions = [buildVisibilityWhere(actor)];

  if (query.status) conditions.push({ status: query.status });
  if (query.priority) conditions.push({ priority: query.priority });
  if (query.type) conditions.push({ type: query.type });
  if (query.categoryId) conditions.push({ categoryId: query.categoryId });
  if (query.teamId && actor.role !== 'EMPLOYEE') conditions.push({ teamId: query.teamId });

  if (query.queue === 'my-assigned') {
    conditions.push({ assigneeId: actor.id });
  } else if (query.queue === 'team' && actor.teamId) {
    conditions.push({ teamId: actor.teamId });
  } else if (query.queue === 'unassigned') {
    conditions.push({ assigneeId: null });
  }

  if (query.assignee && actor.role !== 'EMPLOYEE') {
    if (query.assignee === 'me') {
      conditions.push({ assigneeId: actor.id });
    } else if (query.assignee === 'unassigned') {
      conditions.push({ assigneeId: null });
    } else {
      const parsedId = Number.parseInt(query.assignee, 10);
      if (Number.isInteger(parsedId) && parsedId > 0) {
        conditions.push({ assigneeId: parsedId });
      }
    }
  }

  if (query.search) {
    const searchOR = [
      { title: { contains: query.search, mode: 'insensitive' } },
      { description: { contains: query.search, mode: 'insensitive' } },
    ];
    const numberMatch = query.search.match(/^(?:fd-)?(\d+)$/i);
    if (numberMatch) {
      const num = Number.parseInt(numberMatch[1], 10);
      if (Number.isSafeInteger(num) && num > 0 && num <= 2147483647) {
        searchOR.push({ ticketNumber: num });
      }
    }
    conditions.push({ OR: searchOR });
  }

  return { AND: conditions };
}

export async function listTickets(actor, query) {
  const { page, limit, skip } = parsePagination(query);
  const where = buildFilterWhere(actor, query);

  const [tickets, total] = await Promise.all([
    prisma.ticket.findMany({
      where,
      include: TICKET_LIST_INCLUDE,
      orderBy: [{ [query.sortBy]: query.sortOrder }, { id: 'desc' }],
      skip,
      take: limit,
    }),
    prisma.ticket.count({ where }),
  ]);

  return {
    tickets,
    meta: buildPaginationMeta({ page, limit, total }),
  };
}

export async function getTicketDetail(actor, ticketId) {
  const baseTicket = await fetchAccessibleTicketOrThrow(prisma, actor, ticketId);

  const commentWhere = actor.role === 'EMPLOYEE' ? { isInternal: false } : undefined;
  const activityWhere = actor.role === 'EMPLOYEE' ? { isInternal: false } : undefined;

  const [comments, assignments, activities] = await Promise.all([
    prisma.comment.findMany({
      where: { ticketId: baseTicket.id, ...commentWhere },
      include: { author: { select: USER_SUMMARY_SELECT } },
      orderBy: { createdAt: 'asc' },
    }),
    prisma.assignment.findMany({
      where: { ticketId: baseTicket.id },
      include: {
        team: { select: { id: true, name: true } },
        assignee: { select: USER_SUMMARY_SELECT },
        assignedBy: { select: USER_SUMMARY_SELECT },
      },
      orderBy: { createdAt: 'desc' },
    }),
    prisma.ticketActivity.findMany({
      where: { ticketId: baseTicket.id, ...activityWhere },
      include: { actor: { select: USER_SUMMARY_SELECT } },
      orderBy: { createdAt: 'asc' },
    }),
  ]);

  const [sla, classifications, classificationJob] = actor.role === 'EMPLOYEE'
    ? [null, [], null]
    : await Promise.all([
        prisma.slaRecord.findUnique({ where: { ticketId: baseTicket.id } }),
        prisma.classificationResult.findMany({ where: { ticketId: baseTicket.id }, orderBy: { createdAt: 'desc' }, take: 5, include: { evaluation: true } }),
        prisma.classificationJob.findUnique({ where: { ticketId: baseTicket.id }, select: { status: true, attempts: true, lastError: true, updatedAt: true } }),
      ]);

  return {
    ...baseTicket,
    allowedTransitions: getAllowedTransitionsForActor({
      status: baseTicket.status,
      actor,
      ticket: baseTicket,
    }),
    comments,
    assignments,
    activities,
    sla,
    classifications,
    classificationJob,
  };
}

export async function transitionTicketStatus(actor, ticketId, { status: targetStatus, note }) {
  return prisma.$transaction(async (tx) => {
    const existing = await fetchAccessibleTicketOrThrow(tx, actor, ticketId);

    validateStatusTransition({
      fromStatus: existing.status,
      toStatus: targetStatus,
      actor,
      ticket: existing,
    });

    const now = new Date();
    const updateData = { status: targetStatus };

    if (targetStatus === 'RESOLVED') {
      updateData.resolvedAt = now;
    } else if (targetStatus === 'IN_PROGRESS' && existing.status === 'RESOLVED') {
      updateData.resolvedAt = null;
    }

    if (targetStatus === 'CLOSED') {
      updateData.closedAt = now;
    }

    // Returning an ASSIGNED ticket to OPEN unassigns the current agent
    if (existing.status === 'ASSIGNED' && targetStatus === 'OPEN' && existing.assigneeId) {
      updateData.assigneeId = null;
      await tx.assignment.create({
        data: {
          ticketId: existing.id,
          teamId: existing.teamId,
          assigneeId: null,
          assignedById: actor.id,
          type: 'UNASSIGN',
          note: note || 'Returned to unassigned queue',
        },
      });
    }

    const updated = await tx.ticket.update({
      where: { id: existing.id },
      data: updateData,
      include: TICKET_LIST_INCLUDE,
    });

    await recordActivity(tx, {
      ticketId: existing.id,
      actorId: actor.id,
      action: 'STATUS_CHANGED',
      metadata: {
        from: existing.status,
        to: targetStatus,
        ...(note ? { note } : {}),
      },
    });
    await syncSlaLifecycle(tx, existing, targetStatus, actor);

    return updated;
  });
}

export async function updateTicketPriority(actor, ticketId, { priority }) {
  if (actor.role === 'EMPLOYEE') {
    throw new AppError('Only support agents or admins can change priority', 403, 'FORBIDDEN');
  }

  return prisma.$transaction(async (tx) => {
    const existing = await fetchAccessibleTicketOrThrow(tx, actor, ticketId);

    const assessment = assessmentForPriority(priority);
    if (existing.priority === priority && existing.impact === assessment.impact && existing.urgency === assessment.urgency) return existing;

    const updated = await tx.ticket.update({
      where: { id: existing.id },
      data: { priority, ...assessment },
      include: TICKET_LIST_INCLUDE,
    });

    if (existing.priority !== priority) {
      await recordActivity(tx, { ticketId: existing.id, actorId: actor.id, action: 'PRIORITY_CHANGED', metadata: { from: existing.priority, to: priority } });
      await recalculateSlaPriority(tx, existing.id, priority);
    }
    if (existing.impact !== assessment.impact || existing.urgency !== assessment.urgency) await recordActivity(tx, { ticketId: existing.id, actorId: actor.id, action: 'IMPACT_URGENCY_CHANGED', metadata: { fromImpact: existing.impact, toImpact: assessment.impact, fromUrgency: existing.urgency, toUrgency: assessment.urgency, reason: 'Manual priority mapped to deterministic assessment' } });

    return updated;
  });
}

export async function updateTicketAssessment(actor, ticketId, { impact, urgency }) {
  if (actor.role !== 'AGENT' && actor.role !== 'ADMIN') throw new AppError('Only support agents or admins can change impact and urgency', 403, 'FORBIDDEN');
  return prisma.$transaction(async (tx) => {
    const existing = await fetchAccessibleTicketOrThrow(tx, actor, ticketId);
    const priority = calculatePriority(impact, urgency);
    if (existing.impact === impact && existing.urgency === urgency) return existing;
    const updated = await tx.ticket.update({ where: { id: existing.id }, data: { impact, urgency, priority }, include: TICKET_LIST_INCLUDE });
    await recordActivity(tx, { ticketId: existing.id, actorId: actor.id, action: 'IMPACT_URGENCY_CHANGED', metadata: { fromImpact: existing.impact, toImpact: impact, fromUrgency: existing.urgency, toUrgency: urgency, priority } });
    if (existing.priority !== priority) {
      await recalculateSlaPriority(tx, existing.id, priority);
      await recordActivity(tx, { ticketId: existing.id, actorId: actor.id, action: 'PRIORITY_CHANGED', metadata: { from: existing.priority, to: priority, reason: 'Deterministic impact/urgency matrix' } });
    }
    return updated;
  });
}

export async function updateTicketCategory(actor, ticketId, { categoryId, note }) {
  if (actor.role !== 'AGENT' && actor.role !== 'ADMIN') {
    throw new AppError('Only support agents or admins can change category', 403, 'FORBIDDEN');
  }

  return prisma.$transaction(async (tx) => {
    const existing = await fetchAccessibleTicketOrThrow(tx, actor, ticketId);
    if (existing.status === 'CLOSED' || existing.status === 'RESOLVED') {
      throw new AppError('Cannot recategorize a finalized ticket', 400, 'TICKET_FINALIZED');
    }

    const category = await tx.category.findUnique({
      where: { id: categoryId },
      include: { defaultTeam: { select: { id: true, name: true } } },
    });
    if (!category || !category.isActive) {
      throw new AppError('Selected category is invalid or inactive', 400, 'INVALID_CATEGORY');
    }
    if (existing.categoryId === category.id) return existing;

    let assignee = null;
    if (existing.assigneeId) {
      const currentAssignee = await tx.user.findUnique({
        where: { id: existing.assigneeId },
        select: { id: true, name: true, isActive: true, role: true, teamId: true },
      });
      if (
        currentAssignee?.isActive &&
        currentAssignee.role === 'AGENT' &&
        currentAssignee.teamId === category.defaultTeamId
      ) {
        assignee = currentAssignee;
      }
    }

    if (!assignee) assignee = await findLeastLoadedAgent(tx, category.defaultTeamId);

    const routeChanged =
      existing.teamId !== category.defaultTeamId || existing.assigneeId !== (assignee?.id ?? null);
    let nextStatus = existing.status;
    if (assignee && existing.status === 'OPEN') nextStatus = 'ASSIGNED';
    if (!assignee && ['ASSIGNED', 'IN_PROGRESS', 'PENDING'].includes(existing.status)) {
      nextStatus = 'OPEN';
    }

    const updated = await tx.ticket.update({
      where: { id: existing.id },
      data: {
        categoryId: category.id,
        teamId: category.defaultTeamId,
        assigneeId: assignee?.id ?? null,
        status: nextStatus,
      },
      include: TICKET_LIST_INCLUDE,
    });

    if (routeChanged) {
      if (assignee) {
        await tx.user.update({
          where: { id: assignee.id },
          data: { lastAssignedAt: new Date() },
        });
      }
      await tx.assignment.create({
        data: {
          ticketId: existing.id,
          teamId: category.defaultTeamId,
          assigneeId: assignee?.id ?? null,
          assignedById: actor.id,
          type: assignee ? 'AUTO' : 'UNASSIGN',
          note: note || `Routed after category changed to ${category.name}`,
        },
      });
    }

    await recordActivity(tx, {
      ticketId: existing.id,
      actorId: actor.id,
      action: 'CATEGORY_CHANGED',
      metadata: {
        fromCategoryId: existing.categoryId,
        fromCategoryName: existing.category.name,
        toCategoryId: category.id,
        toCategoryName: category.name,
        fromTeamId: existing.teamId,
        toTeamId: category.defaultTeamId,
        fromAssigneeId: existing.assigneeId,
        toAssigneeId: assignee?.id ?? null,
        routeChanged,
        ...(note ? { note } : {}),
      },
    });

    return updated;
  });
}

export async function assignTicket(actor, ticketId, { assigneeId, teamId, note }) {
  if (actor.role === 'EMPLOYEE') {
    throw new AppError('Only support agents or admins can assign tickets', 403, 'FORBIDDEN');
  }

  return prisma.$transaction(async (tx) => {
    const existing = await fetchAccessibleTicketOrThrow(tx, actor, ticketId);

    if (existing.status === 'CLOSED') {
      throw new AppError('Cannot reassign a closed ticket', 400, 'TICKET_CLOSED');
    }

    let nextTeamId = teamId !== undefined ? teamId : existing.teamId;
    let targetAgent = null;

    if (assigneeId !== null) {
      targetAgent = await tx.user.findUnique({
        where: { id: assigneeId },
        select: { id: true, name: true, role: true, isActive: true, teamId: true },
      });

      if (!targetAgent || !targetAgent.isActive || targetAgent.role !== 'AGENT') {
        throw new AppError(
          'Target assignee must be an active support agent',
          400,
          'INVALID_ASSIGNEE',
        );
      }

      if (teamId === undefined && targetAgent.teamId) {
        nextTeamId = targetAgent.teamId;
      }
    }

    if (nextTeamId !== null && nextTeamId !== undefined) {
      const teamExists = await tx.team.findUnique({
        where: { id: nextTeamId },
        select: { id: true },
      });
      if (!teamExists) {
        throw new AppError('Target support team not found', 404, 'TEAM_NOT_FOUND');
      }
    }

    let nextStatus = existing.status;
    if (assigneeId === null && existing.status === 'ASSIGNED') {
      nextStatus = 'OPEN';
    } else if (assigneeId !== null && existing.status === 'OPEN') {
      nextStatus = 'ASSIGNED';
    }

    const updated = await tx.ticket.update({
      where: { id: existing.id },
      data: {
        assigneeId,
        teamId: nextTeamId ?? null,
        status: nextStatus,
      },
      include: TICKET_LIST_INCLUDE,
    });

    if (targetAgent) {
      await tx.user.update({
        where: { id: targetAgent.id },
        data: { lastAssignedAt: new Date() },
      });
    }

    const assignmentType = assigneeId === null ? 'UNASSIGN' : 'MANUAL';
    await tx.assignment.create({
      data: {
        ticketId: existing.id,
        teamId: updated.teamId,
        assigneeId,
        assignedById: actor.id,
        type: assignmentType,
        note: note || null,
      },
    });

    const activityAction =
      assigneeId === null ? 'UNASSIGNED' : existing.assigneeId ? 'REASSIGNED' : 'ASSIGNED';

    await recordActivity(tx, {
      ticketId: existing.id,
      actorId: actor.id,
      action: activityAction,
      metadata: {
        assignmentType,
        fromAssigneeName: existing.assignee?.name || null,
        toAssigneeName: targetAgent?.name || null,
        teamName: updated.team?.name || null,
        ...(note ? { note } : {}),
      },
    });

    return updated;
  });
}

export async function addComment(actor, ticketId, { body, isInternal }) {
  if (actor.role === 'EMPLOYEE' && isInternal) {
    throw new AppError('Employees cannot add internal notes', 403, 'INTERNAL_NOTE_FORBIDDEN');
  }

  return prisma.$transaction(async (tx) => {
    const existing = await fetchAccessibleTicketOrThrow(tx, actor, ticketId);

    const comment = await tx.comment.create({
      data: {
        ticketId: existing.id,
        authorId: actor.id,
        body,
        isInternal,
      },
      include: {
        author: { select: USER_SUMMARY_SELECT },
      },
    });
    if (!isInternal && actor.role !== 'EMPLOYEE') {
      await tx.slaRecord.updateMany({ where: { ticketId: existing.id, firstRespondedAt: null }, data: { firstRespondedAt: new Date() } });
    }

    await recordActivity(tx, {
      ticketId: existing.id,
      actorId: actor.id,
      action: isInternal ? 'INTERNAL_NOTE_ADDED' : 'COMMENT_ADDED',
      isInternal,
      metadata: {
        commentId: comment.id,
      },
    });

    // When requester adds a public reply to a PENDING ticket, automatically resume IN_PROGRESS
    let statusAutoResumed = false;
    if (!isInternal && actor.id === existing.requesterId && existing.status === 'PENDING') {
      await tx.ticket.update({
        where: { id: existing.id },
        data: { status: 'IN_PROGRESS' },
      });
      await syncSlaLifecycle(tx, existing, 'IN_PROGRESS', actor);

      await recordActivity(tx, {
        ticketId: existing.id,
        actorId: actor.id,
        action: 'STATUS_CHANGED',
        metadata: {
          from: 'PENDING',
          to: 'IN_PROGRESS',
          reason: 'Requester replied',
        },
      });
      statusAutoResumed = true;
    }

    return { comment, statusAutoResumed };
  });
}

export async function getDashboardSummary(actor) {
  const visibilityWhere = buildVisibilityWhere(actor);

  const [
    total,
    statusGroups,
    priorityGroups,
    typeGroups,
    recentTickets,
    assignedToMeCount,
    unassignedInScopeCount,
    slaGroups,
  ] = await Promise.all([
    prisma.ticket.count({ where: visibilityWhere }),
    prisma.ticket.groupBy({
      by: ['status'],
      where: visibilityWhere,
      _count: { _all: true },
    }),
    prisma.ticket.groupBy({
      by: ['priority'],
      where: visibilityWhere,
      _count: { _all: true },
    }),
    prisma.ticket.groupBy({
      by: ['type'],
      where: visibilityWhere,
      _count: { _all: true },
    }),
    prisma.ticket.findMany({
      where: visibilityWhere,
      include: TICKET_LIST_INCLUDE,
      orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }],
      take: 5,
    }),
    actor.role !== 'EMPLOYEE'
      ? prisma.ticket.count({
          where: {
            assigneeId: actor.id,
            status: { in: ['ASSIGNED', 'IN_PROGRESS', 'PENDING'] },
          },
        })
      : Promise.resolve(0),
    actor.role !== 'EMPLOYEE'
      ? prisma.ticket.count({
          where: {
            AND: [visibilityWhere, { assigneeId: null, status: { not: 'CLOSED' } }],
          },
        })
      : Promise.resolve(0),
    actor.role !== 'EMPLOYEE'
      ? prisma.slaRecord.groupBy({ by: ['state'], where: { ticket: visibilityWhere }, _count: { _all: true } })
      : Promise.resolve([]),
  ]);

  const byStatus = Object.fromEntries(TICKET_STATUSES.map((s) => [s, 0]));
  for (const row of statusGroups) {
    byStatus[row.status] = row._count._all;
  }

  const byPriority = Object.fromEntries(TICKET_PRIORITIES.map((p) => [p, 0]));
  for (const row of priorityGroups) {
    byPriority[row.priority] = row._count._all;
  }

  const byType = Object.fromEntries(TICKET_TYPES.map((t) => [t, 0]));
  for (const row of typeGroups) {
    byType[row.type] = row._count._all;
  }

  const activeCount =
    byStatus.OPEN + byStatus.ASSIGNED + byStatus.IN_PROGRESS + byStatus.PENDING;

  let adminBreakdown = null;
  if (actor.role === 'ADMIN') {
    const [teamGroups, categoryGroups, teams, categories, agents] = await Promise.all([
      prisma.ticket.groupBy({
        by: ['teamId'],
        where: { status: { not: 'CLOSED' } },
        _count: { _all: true },
      }),
      prisma.ticket.groupBy({
        by: ['categoryId'],
        _count: { _all: true },
      }),
      prisma.team.findMany({ select: { id: true, name: true }, orderBy: { name: 'asc' } }),
      prisma.category.findMany({ select: { id: true, name: true }, orderBy: { name: 'asc' } }),
      prisma.user.findMany({ where: { role: 'AGENT', isActive: true }, select: { id: true, name: true, assignedTickets: { where: { status: { in: ['ASSIGNED', 'IN_PROGRESS', 'PENDING'] } }, select: { id: true } } }, orderBy: { name: 'asc' } }),
    ]);

    const teamMap = new Map(teamGroups.map((g) => [g.teamId, g._count._all]));
    const catMap = new Map(categoryGroups.map((g) => [g.categoryId, g._count._all]));

    adminBreakdown = {
      activeByTeam: teams.map((t) => ({
        id: t.id,
        name: t.name,
        activeTickets: teamMap.get(t.id) ?? 0,
      })),
      totalByCategory: categories.map((c) => ({
        id: c.id,
        name: c.name,
        totalTickets: catMap.get(c.id) ?? 0,
      })),
      workloadByAgent: agents.map((agent) => ({ id: agent.id, name: agent.name, activeTickets: agent.assignedTickets.length })),
      ticketsByPriority: TICKET_PRIORITIES.map((priority) => ({ id: priority, name: priority, totalTickets: byPriority[priority] })),
    };
  }

  return {
    total,
    activeCount,
    assignedToMeCount,
    unassignedInScopeCount,
    byStatus,
    byPriority,
    byType,
    ...(actor.role !== 'EMPLOYEE' ? { sla: Object.fromEntries(['ON_TRACK', 'AT_RISK', 'BREACHED', 'PAUSED', 'COMPLETED'].map((state) => [state, slaGroups.find((row) => row.state === state)?._count._all || 0])) } : {}),
    recentTickets,
    ...(adminBreakdown ? { adminBreakdown } : {}),
  };
}
