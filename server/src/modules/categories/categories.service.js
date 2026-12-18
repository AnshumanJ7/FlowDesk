import { prisma } from '../../config/db.js';
import { AppError } from '../../utils/AppError.js';

const CATEGORY_INCLUDE = {
  defaultTeam: {
    select: {
      id: true,
      name: true,
    },
  },
};

export async function listCategories({ includeInactive = false, requesterRole }) {
  // Non-admin users only see active categories when submitting tickets
  const showInactive = includeInactive && requesterRole === 'ADMIN';

  return prisma.category.findMany({
    where: showInactive ? undefined : { isActive: true },
    orderBy: { name: 'asc' },
    include: CATEGORY_INCLUDE,
  });
}

async function ensureTeamExists(teamId) {
  const team = await prisma.team.findUnique({ where: { id: teamId }, select: { id: true } });
  if (!team) {
    throw new AppError('Default support team not found', 404, 'TEAM_NOT_FOUND');
  }
}

export async function createCategory({ name, description, defaultTeamId }) {
  await ensureTeamExists(defaultTeamId);

  return prisma.category.create({
    data: { name, description, defaultTeamId },
    include: CATEGORY_INCLUDE,
  });
}

export async function updateCategory(categoryId, data) {
  const existing = await prisma.category.findUnique({
    where: { id: categoryId },
    select: { id: true },
  });
  if (!existing) {
    throw new AppError('Category not found', 404, 'CATEGORY_NOT_FOUND');
  }

  if (data.defaultTeamId !== undefined) {
    await ensureTeamExists(data.defaultTeamId);
  }

  return prisma.category.update({
    where: { id: categoryId },
    data,
    include: CATEGORY_INCLUDE,
  });
}
