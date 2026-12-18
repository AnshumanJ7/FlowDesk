import bcrypt from 'bcryptjs';
import { prisma } from '../../config/db.js';
import { AppError } from '../../utils/AppError.js';
import { buildPaginationMeta, parsePagination } from '../../utils/pagination.js';
import { SAFE_USER_SELECT } from './user.select.js';

const BCRYPT_ROUNDS = 12;

async function validateTeamAssignment(role, teamId) {
  if (teamId === undefined || teamId === null) return;

  if (role !== 'AGENT') {
    throw new AppError(
      'Only AGENT users can be assigned to a support team',
      400,
      'INVALID_TEAM_ASSIGNMENT',
    );
  }

  const team = await prisma.team.findUnique({ where: { id: teamId }, select: { id: true } });
  if (!team) {
    throw new AppError('Support team not found', 404, 'TEAM_NOT_FOUND');
  }
}

export async function listUsers(query) {
  const { page, limit, skip } = parsePagination(query);

  const where = {
    ...(query.role ? { role: query.role } : {}),
    ...(query.teamId ? { teamId: query.teamId } : {}),
    ...(query.isActive !== undefined ? { isActive: query.isActive } : {}),
    ...(query.search
      ? {
          OR: [
            { name: { contains: query.search, mode: 'insensitive' } },
            { email: { contains: query.search, mode: 'insensitive' } },
          ],
        }
      : {}),
  };

  const [users, total] = await Promise.all([
    prisma.user.findMany({
      where,
      select: SAFE_USER_SELECT,
      orderBy: [{ role: 'asc' }, { name: 'asc' }],
      skip,
      take: limit,
    }),
    prisma.user.count({ where }),
  ]);

  return {
    users,
    meta: buildPaginationMeta({ page, limit, total }),
  };
}

export async function listActiveAgents({ teamId } = {}) {
  const agents = await prisma.user.findMany({
    where: {
      role: 'AGENT',
      isActive: true,
      ...(teamId ? { teamId } : {}),
    },
    select: {
      id: true,
      name: true,
      email: true,
      teamId: true,
      team: { select: { id: true, name: true } },
    },
    orderBy: { name: 'asc' },
  });

  if (agents.length === 0) return [];

  const workloads = await prisma.ticket.groupBy({
    by: ['assigneeId'],
    where: {
      assigneeId: { in: agents.map((a) => a.id) },
      status: { in: ['ASSIGNED', 'IN_PROGRESS'] },
    },
    _count: { _all: true },
  });

  const loadMap = new Map(workloads.map((w) => [w.assigneeId, w._count._all]));

  return agents.map((agent) => ({
    ...agent,
    activeTicketCount: loadMap.get(agent.id) ?? 0,
  }));
}

export async function createUser({ name, email, password, role, teamId }) {
  const existing = await prisma.user.findUnique({ where: { email }, select: { id: true } });
  if (existing) {
    throw new AppError('An account with this email already exists', 409, 'EMAIL_IN_USE');
  }

  await validateTeamAssignment(role, teamId);
  const passwordHash = await bcrypt.hash(password, BCRYPT_ROUNDS);

  return prisma.user.create({
    data: {
      name,
      email,
      passwordHash,
      role,
      teamId: role === 'AGENT' ? (teamId ?? null) : null,
    },
    select: SAFE_USER_SELECT,
  });
}

export async function updateUser(targetUserId, actorUserId, data) {
  const target = await prisma.user.findUnique({
    where: { id: targetUserId },
    select: { id: true, role: true, isActive: true, teamId: true },
  });

  if (!target) {
    throw new AppError('User not found', 404, 'USER_NOT_FOUND');
  }

  if (targetUserId === actorUserId && data.isActive === false) {
    throw new AppError('You cannot deactivate your own account', 400, 'SELF_DEACTIVATION_FORBIDDEN');
  }

  const nextRole = data.role ?? target.role;
  const nextIsActive = data.isActive ?? target.isActive;

  // Prevent removing or deactivating the last active administrator
  if (target.role === 'ADMIN' && target.isActive && (nextRole !== 'ADMIN' || !nextIsActive)) {
    const activeAdminCount = await prisma.user.count({
      where: { role: 'ADMIN', isActive: true },
    });
    if (activeAdminCount <= 1) {
      throw new AppError(
        'Cannot remove or deactivate the last active administrator',
        400,
        'LAST_ADMIN_PROTECTED',
      );
    }
  }

  const nextTeamId = nextRole === 'AGENT' ? (data.teamId !== undefined ? data.teamId : target.teamId) : null;
  await validateTeamAssignment(nextRole, nextTeamId);

  return prisma.user.update({
    where: { id: targetUserId },
    data: {
      ...(data.name !== undefined ? { name: data.name } : {}),
      ...(data.role !== undefined ? { role: data.role } : {}),
      ...(data.isActive !== undefined ? { isActive: data.isActive } : {}),
      teamId: nextTeamId,
    },
    select: SAFE_USER_SELECT,
  });
}
