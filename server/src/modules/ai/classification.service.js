import { z } from 'zod';
import { prisma } from '../../config/db.js';
import { env } from '../../config/env.js';
import { recordActivity } from '../tickets/activity.service.js';
import { findLeastLoadedAgent } from '../tickets/assignment.service.js';
import { calculatePriority } from '../tickets/priorityPolicy.js';
import { recalculateSlaPriority } from '../sla/sla.service.js';
import { buildVisibilityWhere } from '../tickets/tickets.service.js';
import { AppError } from '../../utils/AppError.js';
import { classifyWithGemini } from './gemini.provider.js';

const SAFE_PROVIDER_MESSAGES = {
  AUTHENTICATION_FAILED: 'Gemini authentication failed',
  INVALID_MODEL: 'Gemini model is invalid or unavailable',
  QUOTA_EXCEEDED: 'Gemini quota exceeded',
  RATE_LIMITED: 'Gemini rate limit reached',
  NETWORK_ERROR: 'Gemini network request failed',
  TIMEOUT: 'Gemini request timed out',
  PROVIDER_OUTAGE: 'Gemini provider unavailable',
  MALFORMED_RESPONSE: 'Gemini returned an invalid response',
  REQUEST_FAILED: 'Gemini provider request failed',
};
const SAFE_PROVIDER_MESSAGE_VALUES = new Set([
  ...Object.values(SAFE_PROVIDER_MESSAGES),
  'Gemini returned an empty response',
  'Gemini returned invalid JSON',
  'AI provider is not configured',
]);

const resultSchema = z.object({
  categoryId: z.number().int().positive().nullable(),
  summary: z.string().trim().min(1).max(500),
  symptoms: z.array(z.string().trim().min(1).max(200)).max(20),
  details: z.array(z.object({ key: z.string().trim().min(1).max(80), value: z.string().trim().max(500) })).max(20),
  missingInformation: z.array(z.string().trim().min(1).max(200)).max(20),
  impact: z.enum(['LOW', 'MEDIUM', 'HIGH']).nullable(),
  urgency: z.enum(['LOW', 'MEDIUM', 'HIGH']).nullable(),
  confidence: z.number().min(0).max(1),
  humanReviewRecommended: z.boolean(),
});

export async function processClassificationJob() {
  const jobs = await prisma.$queryRaw`UPDATE "ClassificationJob" SET "status" = 'PROCESSING', "lockedAt" = NOW(), "attempts" = "attempts" + 1, "updatedAt" = NOW() WHERE "id" = (SELECT "id" FROM "ClassificationJob" WHERE (("status" = 'PENDING' AND "availableAt" <= NOW()) OR ("status" = 'PROCESSING' AND "lockedAt" < NOW() - INTERVAL '2 minutes')) ORDER BY "createdAt" FOR UPDATE SKIP LOCKED LIMIT 1) RETURNING "id", "ticketId", "attempts"`;
  const job = jobs[0];
  if (!job) return false;
  const started = Date.now();
  try {
    const ticket = await prisma.ticket.findUnique({ where: { id: job.ticketId }, select: { title: true, description: true } });
    if (!ticket) throw Object.assign(new Error('Ticket no longer exists'), { retryable: false });
    const categories = await prisma.category.findMany({ where: { isActive: true }, select: { id: true, name: true }, orderBy: { name: 'asc' } });
    if (env.GEMINI_API_KEY) await prisma.classificationJob.update({ where: { id: job.id }, data: { providerCalls: { increment: 1 } } });
    const provider = await classifyWithGemini({ ...ticket, categories });
    const value = resultSchema.parse(provider.data);
    const categoryId = value.categoryId && categories.some((c) => c.id === value.categoryId) ? value.categoryId : null;
    const needsReview = value.humanReviewRecommended || value.confidence < env.CLASSIFICATION_REVIEW_THRESHOLD || !categoryId || !value.impact || !value.urgency;
    await prisma.$transaction(async (tx) => {
      await tx.classificationResult.create({ data: {
        ticketId: job.ticketId, suggestedCategoryId: categoryId, model: provider.model, summary: value.summary,
        symptoms: value.symptoms, extractedDetails: value.details, missingInformation: value.missingInformation,
        suggestedImpact: value.impact, suggestedUrgency: value.urgency, confidence: value.confidence,
        humanReviewRecommended: needsReview, latencyMs: Date.now() - started,
        inputTokens: provider.inputTokens, outputTokens: provider.outputTokens,
      } });
      await tx.classificationJob.update({ where: { id: job.id }, data: { status: 'SUCCEEDED', lockedAt: null, lastError: null } });
    });
  } catch (error) {
    const attempts = job.attempts;
    const exhausted = attempts >= env.CLASSIFICATION_MAX_ATTEMPTS || error.retryable === false;
    const category = error.category || (error instanceof z.ZodError ? 'INVALID_CLASSIFICATION' : 'CLASSIFICATION_ERROR');
    const safeMessage = SAFE_PROVIDER_MESSAGE_VALUES.has(error.message)
      ? error.message
      : SAFE_PROVIDER_MESSAGES[error.category]
        || (error instanceof z.ZodError ? 'Gemini response failed validation' : 'Classification processing failed');
    const status = Number.isInteger(error.status) ? error.status : null;
    const diagnostic = `${category}${status ? ` HTTP ${status}` : ''}: ${safeMessage}`;
    if (error.category || error.cause) {
      console.error('Classification provider attempt failed', JSON.stringify({
        jobId: job.id, attempt: attempts, operation: error.operation || 'classification',
        httpStatus: status, error: safeMessage,
        category, retryable: error.retryable !== false,
      }));
    }
    const exponentialDelayMs = Math.min(300000, 2000 * (2 ** Math.max(0, attempts - 1)));
    const retryDelayMs = Math.floor(exponentialDelayMs * (0.75 + Math.random() * 0.25));
    await prisma.classificationJob.update({ where: { id: job.id }, data: {
      attempts, status: exhausted ? 'FAILED' : 'PENDING', lockedAt: null,
      availableAt: new Date(Date.now() + retryDelayMs),
      lastError: diagnostic.slice(0, 300),
    } });
  }
  return true;
}

export function startClassificationWorker() {
  let running = false;
  const timer = setInterval(async () => {
    if (running) return;
    running = true;
    try { while (await processClassificationJob()) {} } catch (error) { console.error('Classification worker error:', error.message); } finally { running = false; }
  }, 1500);
  timer.unref();
  return () => clearInterval(timer);
}

export async function reviewClassification(actor, ticketId, { classificationId, decision, categoryId, impact, urgency }) {
  return prisma.$transaction(async (tx) => {
    const visibleTicket = await tx.ticket.findFirst({ where: { id: ticketId, ...buildVisibilityWhere(actor) }, select: { id: true } });
    if (!visibleTicket) throw new AppError('Ticket not found', 404, 'TICKET_NOT_FOUND');
    await tx.$queryRaw`SELECT "id" FROM "ClassificationResult" WHERE "id" = ${classificationId} AND "ticketId" = ${ticketId} FOR UPDATE`;
    const row = await tx.classificationResult.findFirst({ where: { id: classificationId, ticketId } });
    if (!row) throw new AppError('Classification not found', 404, 'CLASSIFICATION_NOT_FOUND');
    if (row.reviewStatus !== 'PENDING') throw new AppError('Classification has already been reviewed', 409, 'CLASSIFICATION_ALREADY_REVIEWED');
    const status = decision === 'accept' ? 'ACCEPTED' : decision === 'reject' ? 'REJECTED' : 'CORRECTED';
    const finalCategoryId = decision === 'accept' ? row.suggestedCategoryId : categoryId;
    const ticketBefore = await tx.ticket.findUnique({ where: { id: ticketId }, select: { impact: true, urgency: true, priority: true, categoryId: true, status: true, assigneeId: true } });
    const finalImpact = impact || (decision === 'accept' ? row.suggestedImpact : ticketBefore.impact);
    const finalUrgency = urgency || (decision === 'accept' ? row.suggestedUrgency : ticketBefore.urgency);
    let targetCategory = null;
    if (finalCategoryId) {
      const category = await tx.category.findFirst({ where: { id: finalCategoryId, isActive: true } });
      if (!category) throw new AppError('Selected category is invalid or inactive', 400, 'INVALID_CATEGORY');
      if (ticketBefore.categoryId !== category.id && ['RESOLVED', 'CLOSED'].includes(ticketBefore.status)) throw new AppError('Cannot recategorize a finalized ticket', 400, 'TICKET_FINALIZED');
      targetCategory = category;
    }
    const updated = await tx.classificationResult.update({ where: { id: row.id }, data: { reviewStatus: status, reviewedById: actor.id, reviewedAt: new Date() } });
    const ticket = await tx.ticket.findUnique({ where: { id: ticketId } });
    const updateData = { impact: finalImpact, urgency: finalUrgency };
    if (finalImpact && finalUrgency) updateData.priority = calculatePriority(finalImpact, finalUrgency);
    if (targetCategory && ticket.categoryId !== targetCategory.id) {
      let agent = null;
      if (ticket.assigneeId) {
        const current = await tx.user.findUnique({ where: { id: ticket.assigneeId }, select: { id: true, name: true, isActive: true, role: true, teamId: true } });
        if (current?.isActive && current.role === 'AGENT' && current.teamId === targetCategory.defaultTeamId) agent = current;
      }
      if (!agent) agent = await findLeastLoadedAgent(tx, targetCategory.defaultTeamId);
      updateData.categoryId = targetCategory.id;
      updateData.teamId = targetCategory.defaultTeamId;
      updateData.assigneeId = agent?.id ?? null;
      if (agent && ticket.status === 'OPEN') updateData.status = 'ASSIGNED';
      if (!agent && ['ASSIGNED', 'IN_PROGRESS', 'PENDING'].includes(ticket.status)) updateData.status = 'OPEN';
      if (agent) await tx.user.update({ where: { id: agent.id }, data: { lastAssignedAt: new Date() } });
      await tx.assignment.create({ data: { ticketId, teamId: targetCategory.defaultTeamId, assigneeId: agent?.id ?? null, assignedById: actor.id, type: agent ? 'AUTO' : 'UNASSIGN', note: `Agent confirmed AI classification: ${targetCategory.name}` } });
      await recordActivity(tx, { ticketId, actorId: actor.id, action: 'CATEGORY_CHANGED', metadata: { fromCategoryId: ticket.categoryId, toCategoryId: targetCategory.id, source: 'agent-classification-review' } });
      await recordActivity(tx, { ticketId, actorId: actor.id, action: agent ? (ticket.assigneeId ? 'REASSIGNED' : 'ASSIGNED') : 'UNASSIGNED', metadata: { assignmentType: agent ? 'AUTO' : 'UNASSIGN', toAssigneeName: agent?.name || null, teamId: targetCategory.defaultTeamId } });
    }
    if (finalImpact && finalUrgency && updateData.priority !== ticket.priority) {
      await recalculateSlaPriority(tx, ticketId, updateData.priority);
      await recordActivity(tx, { ticketId, actorId: actor.id, action: 'PRIORITY_CHANGED', metadata: { from: ticket.priority, to: updateData.priority, reason: 'Agent-confirmed impact/urgency' } });
    }
    await tx.ticket.update({ where: { id: ticketId }, data: updateData });
    await recordActivity(tx, { ticketId, actorId: actor.id, action: 'CLASSIFICATION_REVIEWED', metadata: { decision: status, classificationId: row.id, categoryId: finalCategoryId, impact: finalImpact, urgency: finalUrgency } });
    return updated;
  });
}

export async function retryClassification(actor, ticketId) {
  return prisma.$transaction(async (tx) => {
    const visibleTicket = await tx.ticket.findFirst({ where: { id: ticketId, ...buildVisibilityWhere(actor) }, select: { id: true } });
    if (!visibleTicket) throw new AppError('Ticket not found', 404, 'TICKET_NOT_FOUND');
    const job = await tx.classificationJob.findUnique({ where: { ticketId } });
    if (!job) throw new AppError('Classification job not found', 404, 'CLASSIFICATION_JOB_NOT_FOUND');
    if (job.status !== 'FAILED') throw new AppError('Only failed classification jobs can be retried', 409, 'CLASSIFICATION_NOT_FAILED');
    const updated = await tx.classificationJob.updateMany({ where: { id: job.id, status: 'FAILED' }, data: { status: 'PENDING', attempts: 0, availableAt: new Date(), lockedAt: null, lastError: null } });
    if (updated.count !== 1) throw new AppError('Classification job state changed; refresh and retry', 409, 'CLASSIFICATION_STATE_CHANGED');
    return tx.classificationJob.findUnique({ where: { id: job.id } });
  });
}
