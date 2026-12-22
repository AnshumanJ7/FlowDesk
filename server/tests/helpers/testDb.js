import bcrypt from 'bcryptjs';
import { prisma } from '../../src/config/db.js';

export async function resetDatabase() {
  await prisma.classificationEvaluation.deleteMany();
  await prisma.classificationResult.deleteMany();
  await prisma.classificationJob.deleteMany();
  await prisma.knowledgeArticle.deleteMany();
  await prisma.slaRecord.deleteMany();
  await prisma.slaPolicy.deleteMany();
  await prisma.ticketActivity.deleteMany();
  await prisma.assignment.deleteMany();
  await prisma.comment.deleteMany();
  await prisma.ticket.deleteMany();
  await prisma.category.deleteMany();
  await prisma.user.deleteMany();
  await prisma.team.deleteMany();
}

export async function createTestUser({
  name = 'Test User',
  email,
  password = 'Password123!',
  role = 'EMPLOYEE',
  teamId = null,
  isActive = true,
}) {
  const passwordHash = await bcrypt.hash(password, 4);
  return prisma.user.create({
    data: { name, email, passwordHash, role, teamId, isActive },
  });
}
