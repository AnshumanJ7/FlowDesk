import { prisma } from '../../config/db.js';
import { AppError } from '../../utils/AppError.js';

export async function listTeams() {
  return prisma.team.findMany({
    orderBy: { name: 'asc' },
    include: {
      _count: {
        select: {
          members: true,
          categories: true,
        },
      },
    },
  });
}

export async function createTeam({ name, description }) {
  return prisma.team.create({
    data: { name, description },
    include: {
      _count: {
        select: { members: true, categories: true },
      },
    },
  });
}

export async function updateTeam(teamId, data) {
  const existing = await prisma.team.findUnique({ where: { id: teamId }, select: { id: true } });
  if (!existing) {
    throw new AppError('Team not found', 404, 'TEAM_NOT_FOUND');
  }

  return prisma.team.update({
    where: { id: teamId },
    data,
    include: {
      _count: {
        select: { members: true, categories: true },
      },
    },
  });
}
