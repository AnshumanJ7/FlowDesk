import { prisma } from '../../config/db.js';
import { recordActivity } from '../tickets/activity.service.js';

export const DEFAULT_SLA_POLICIES = [
  { priority: 'CRITICAL', firstResponseMinutes: 15, resolutionMinutes: 240, atRiskMinutes: 30 },
  { priority: 'HIGH', firstResponseMinutes: 60, resolutionMinutes: 480, atRiskMinutes: 60 },
  { priority: 'MEDIUM', firstResponseMinutes: 240, resolutionMinutes: 1440, atRiskMinutes: 120 },
  { priority: 'LOW', firstResponseMinutes: 480, resolutionMinutes: 2880, atRiskMinutes: 240 },
];

export async function ensureSlaPolicies(client = prisma) {
  for (const policy of DEFAULT_SLA_POLICIES) await client.slaPolicy.upsert({ where: { priority: policy.priority }, create: policy, update: {} });
}

export async function createSlaForTicket(tx, ticketId, priority) {
  const defaults = DEFAULT_SLA_POLICIES.find((row) => row.priority === priority);
  const policy = await tx.slaPolicy.upsert({ where: { priority }, create: defaults, update: {} });
  if (!policy) throw new Error(`SLA policy missing for ${priority}`);
  const now = new Date();
  return tx.slaRecord.create({ data: { ticketId, priority, firstResponseDueAt: new Date(now.getTime() + policy.firstResponseMinutes * 60000), resolutionDueAt: new Date(now.getTime() + policy.resolutionMinutes * 60000) } });
}

export async function recalculateSlaPriority(tx, ticketId, priority) {
  const [policy, sla] = await Promise.all([tx.slaPolicy.findUnique({ where: { priority } }), tx.slaRecord.findUnique({ where: { ticketId } })]);
  if (!policy || !sla || sla.completedAt) return;
  const pausedMs = sla.pausedTotalSeconds * 1000;
  await tx.slaRecord.update({ where: { ticketId }, data: { priority, firstResponseDueAt: sla.firstRespondedAt ? undefined : new Date(sla.startedAt.getTime() + pausedMs + policy.firstResponseMinutes * 60000), resolutionDueAt: new Date(sla.startedAt.getTime() + pausedMs + policy.resolutionMinutes * 60000) } });
}

export async function syncSlaLifecycle(tx, ticket, status, actorId) {
  const sla = await tx.slaRecord.findUnique({ where: { ticketId: ticket.id } });
  if (!sla) return;
  const now = new Date();
  if (status === 'PENDING' && sla.state !== 'PAUSED' && !sla.completedAt) {
    await tx.slaRecord.update({ where: { ticketId: ticket.id }, data: { state: 'PAUSED', pausedAt: now } });
  } else if (sla.state === 'PAUSED' && status !== 'PENDING') {
    const seconds = Math.max(0, Math.floor((now - sla.pausedAt) / 1000));
    await tx.slaRecord.update({ where: { ticketId: ticket.id }, data: { state: 'ON_TRACK', pausedAt: null, pausedTotalSeconds: { increment: seconds }, firstResponseDueAt: new Date(sla.firstResponseDueAt.getTime() + seconds * 1000), resolutionDueAt: new Date(sla.resolutionDueAt.getTime() + seconds * 1000) } });
  }
  if (status === 'RESOLVED' || status === 'CLOSED') await tx.slaRecord.update({ where: { ticketId: ticket.id }, data: { state: 'COMPLETED', completedAt: now } });
  if (ticket.status === 'RESOLVED' && status === 'IN_PROGRESS') await tx.slaRecord.update({ where: { ticketId: ticket.id }, data: { state: 'ON_TRACK', completedAt: null } });
  if (actorId && ['AGENT', 'ADMIN'].includes(actorId.role) && !sla.firstRespondedAt) await tx.slaRecord.update({ where: { ticketId: ticket.id }, data: { firstRespondedAt: now } });
}

export async function processSlaMonitor() {
  const due = await prisma.slaRecord.findMany({ where: { state: { in: ['ON_TRACK', 'AT_RISK', 'BREACHED'] }, completedAt: null, pausedAt: null }, take: 100, include: { ticket: { select: { id: true, priority: true, teamId: true } } } });
  const now = Date.now();
  for (const sla of due) {
    const policy = await prisma.slaPolicy.findUnique({ where: { priority: sla.priority } });
    const responseLate = !sla.firstRespondedAt && now >= sla.firstResponseDueAt.getTime();
    const resolutionLate = now >= sla.resolutionDueAt.getTime();
    const atRisk = !responseLate && !resolutionLate && (sla.firstResponseDueAt.getTime() - now <= policy.atRiskMinutes * 60000 || sla.resolutionDueAt.getTime() - now <= policy.atRiskMinutes * 60000);
    const breached = responseLate || resolutionLate;
    if (!atRisk && !breached) continue;
    await prisma.$transaction(async (tx) => {
      const current = await tx.slaRecord.findUnique({ where: { id: sla.id } });
      if (!current || current.state === 'COMPLETED' || current.state === 'PAUSED') return;
      const first = responseLate && !current.firstResponseBreachedAt;
      const resolution = resolutionLate && !current.resolutionBreachedAt;
      if (!first && !resolution && current.state === (breached ? 'BREACHED' : 'AT_RISK')) return;
      const claimed = await tx.slaRecord.updateMany({
        where: { id: sla.id, state: current.state, ...(first ? { firstResponseBreachedAt: null } : {}), ...(resolution ? { resolutionBreachedAt: null } : {}) },
        data: { state: breached ? 'BREACHED' : 'AT_RISK', firstResponseBreachedAt: first ? new Date() : undefined, resolutionBreachedAt: resolution ? new Date() : undefined, escalatedAt: breached && !current.escalatedAt ? new Date() : undefined },
      });
      if (claimed.count !== 1) return;
      await recordActivity(tx, { ticketId: sla.ticketId, action: breached ? 'SLA_BREACHED' : 'SLA_AT_RISK', isInternal: true, metadata: { firstResponse: first, resolution, teamId: sla.ticket.teamId, escalation: breached ? 'admin-and-team-review' : 'approaching-deadline' } });
    });
  }
}

export function startSlaWorker(intervalMs) {
  let running = false;
  const timer = setInterval(async () => { if (running) return; running = true; try { await processSlaMonitor(); } catch (e) { console.error('SLA monitor error:', e.message); } finally { running = false; } }, intervalMs);
  timer.unref();
  return () => clearInterval(timer);
}
