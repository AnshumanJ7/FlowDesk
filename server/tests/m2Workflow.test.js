import { beforeEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';

vi.mock('../src/modules/ai/gemini.provider.js', () => ({ classifyWithGemini: vi.fn(), ProviderError: class ProviderError extends Error {} }));

import { prisma } from '../src/config/db.js';
import app from '../src/app.js';
import { classifyWithGemini } from '../src/modules/ai/gemini.provider.js';
import { processClassificationJob, reviewClassification } from '../src/modules/ai/classification.service.js';
import { calculatePriority, IMPACT_URGENCY_PRIORITY_MATRIX } from '../src/modules/tickets/priorityPolicy.js';
import { addComment, createTicket, getTicketDetail, transitionTicketStatus } from '../src/modules/tickets/tickets.service.js';
import { processSlaMonitor, syncSlaLifecycle } from '../src/modules/sla/sla.service.js';
import { resetDatabase, createTestUser } from './helpers/testDb.js';

describe('M2 AI and SLA workflow', () => {
  let employee;
  let agent;
  let category;
  let secondCategory;
  let ticket;

  beforeEach(async () => {
    vi.clearAllMocks();
    await resetDatabase();
    const team = await prisma.team.create({ data: { name: 'M2 Support' } });
    const otherTeam = await prisma.team.create({ data: { name: 'M2 Network' } });
    category = await prisma.category.create({ data: { name: 'Workstation', defaultTeamId: team.id } });
    secondCategory = await prisma.category.create({ data: { name: 'Network', defaultTeamId: otherTeam.id } });
    employee = await createTestUser({ name: 'M2 Employee', email: 'm2-employee@example.test' });
    agent = await createTestUser({ name: 'M2 Agent', email: 'm2-agent@example.test', role: 'AGENT', teamId: team.id });
    ticket = await createTicket({ id: employee.id, role: 'EMPLOYEE' }, { title: 'Laptop will not boot', description: 'Laptop shows a blank screen after power on.', type: 'INCIDENT', categoryId: category.id, priority: 'MEDIUM' });
  });

  it('calculates every impact and urgency combination deterministically', () => {
    expect(Object.keys(IMPACT_URGENCY_PRIORITY_MATRIX)).toHaveLength(3);
    for (const [impact, row] of Object.entries(IMPACT_URGENCY_PRIORITY_MATRIX)) {
      for (const [urgency, expected] of Object.entries(row)) expect(calculatePriority(impact, urgency)).toBe(expected);
    }
    expect(calculatePriority(null, 'HIGH')).toBe('MEDIUM');
  });

  it('stores validated AI output without changing the confirmed category until an agent accepts it', async () => {
    classifyWithGemini.mockResolvedValue({ model: 'mock-model', inputTokens: 22, outputTokens: 18, data: { categoryId: secondCategory.id, summary: 'The laptop fails to start.', symptoms: ['Blank screen'], details: [{ key: 'device', value: 'laptop' }], missingInformation: [], impact: 'HIGH', urgency: 'MEDIUM', confidence: 0.91, humanReviewRecommended: false } });
    await expect(processClassificationJob()).resolves.toBe(true);
    const result = await prisma.classificationResult.findFirst({ where: { ticketId: ticket.id } });
    const job = await prisma.classificationJob.findUnique({ where: { ticketId: ticket.id } });
    expect(result, job.lastError).not.toBeNull();
    expect(result.suggestedCategoryId).toBe(secondCategory.id);
    const beforeReview = await prisma.ticket.findUnique({ where: { id: ticket.id } });
    expect(beforeReview.categoryId).toBe(category.id);
    expect(beforeReview.impact).toBeNull();
    expect(beforeReview.priority).toBe('MEDIUM');
    await expect(reviewClassification({ id: 999, role: 'AGENT', teamId: null }, ticket.id, { classificationId: result.id, decision: 'accept' })).rejects.toThrow('Ticket not found');
    await reviewClassification(agent, ticket.id, { classificationId: result.id, decision: 'accept' });
    const reviewedTicket = await prisma.ticket.findUnique({ where: { id: ticket.id } });
    expect(reviewedTicket.categoryId).toBe(secondCategory.id);
    expect(reviewedTicket.priority).toBe('HIGH');
    expect(await prisma.assignment.count({ where: { ticketId: ticket.id } })).toBeGreaterThan(1);
  });

  it('rejects malformed provider output and retries with bounded durable state', async () => {
    classifyWithGemini.mockResolvedValue({ model: 'mock', inputTokens: null, outputTokens: null, data: { nonsense: true } });
    await processClassificationJob();
    const job = await prisma.classificationJob.findUnique({ where: { ticketId: ticket.id } });
    expect(job.status).toBe('PENDING');
    expect(job.attempts).toBe(1);
    expect(job.lastError).toBeTruthy();
    for (let retry = 0; retry < 3; retry += 1) {
      await prisma.classificationJob.update({ where: { id: job.id }, data: { availableAt: new Date(Date.now() - 10) } });
      await processClassificationJob();
    }
    expect((await prisma.classificationJob.findUnique({ where: { id: job.id } })).status).toBe('FAILED');
  });

  it('backs off retryable provider outages, preserves safe diagnostics, and leaves ticket/SLA operations available', async () => {
    const providerError = Object.assign(new Error('Gemini provider unavailable'), {
      category: 'PROVIDER_OUTAGE', status: 503, operation: 'generateContent', retryable: true,
      cause: new Error('private ticket body and credential-like provider details'),
    });
    classifyWithGemini.mockRejectedValue(providerError);
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const random = vi.spyOn(Math, 'random').mockReturnValue(0.5);
    const startedAt = Date.now();
    try {
      await expect(processClassificationJob()).resolves.toBe(true);
      const job = await prisma.classificationJob.findUnique({ where: { ticketId: ticket.id } });
      expect(job.status).toBe('PENDING');
      expect(job.attempts).toBe(1);
      expect(job.lastError).toContain('PROVIDER_OUTAGE HTTP 503: Gemini provider unavailable');
      expect(job.lastError).not.toContain('private ticket body');
      expect(job.availableAt.getTime() - startedAt).toBeGreaterThanOrEqual(1500);
      expect(job.availableAt.getTime() - startedAt).toBeLessThanOrEqual(2000);
      expect(log).toHaveBeenCalledWith('Classification provider attempt failed', expect.stringContaining('"jobId"'));
      expect(log.mock.calls[0][1]).toContain('"httpStatus":503');
      expect(log.mock.calls[0][1]).not.toContain('private ticket body');

      const detailed = await getTicketDetail({ id: agent.id, role: 'AGENT', teamId: agent.teamId }, ticket.id);
      expect(detailed.classificationJob.status).toBe('PENDING');
      expect(detailed.sla).not.toBeNull();
      await addComment({ id: agent.id, role: 'AGENT', teamId: agent.teamId }, ticket.id, { body: 'Manual support update', isInternal: false });
      await transitionTicketStatus({ id: agent.id, role: 'AGENT', teamId: agent.teamId }, ticket.id, { status: 'IN_PROGRESS' });
      expect((await prisma.ticket.findUnique({ where: { id: ticket.id } })).status).toBe('IN_PROGRESS');

      const independentlyCreated = await createTicket({ id: employee.id, role: 'EMPLOYEE' }, { title: 'Second ticket during provider outage', description: 'Ticket submission must not wait for AI.', type: 'INCIDENT', categoryId: category.id, priority: 'MEDIUM' });
      expect(independentlyCreated.id).toBeTruthy();
      expect(await prisma.classificationJob.findUnique({ where: { ticketId: independentlyCreated.id } })).toMatchObject({ status: 'PENDING', attempts: 0 });
      expect(await prisma.slaRecord.findUnique({ where: { ticketId: independentlyCreated.id } })).not.toBeNull();
    } finally {
      random.mockRestore();
      log.mockRestore();
    }
  });

  it('pauses and resumes SLA clocks, and records one breach event', async () => {
    const before = await prisma.slaRecord.findUnique({ where: { ticketId: ticket.id } });
    await prisma.$transaction((tx) => syncSlaLifecycle(tx, ticket, 'PENDING', agent));
    expect((await prisma.slaRecord.findUnique({ where: { ticketId: ticket.id } })).state).toBe('PAUSED');
    await prisma.$transaction((tx) => syncSlaLifecycle(tx, { ...ticket, status: 'PENDING' }, 'IN_PROGRESS', agent));
    const resumed = await prisma.slaRecord.findUnique({ where: { ticketId: ticket.id } });
    expect(resumed.state).toBe('ON_TRACK');
    expect(resumed.firstRespondedAt).not.toBeNull();
    await prisma.slaRecord.update({ where: { ticketId: ticket.id }, data: { resolutionDueAt: new Date(Date.now() - 1000) } });
    await Promise.all([processSlaMonitor(), processSlaMonitor()]);
    expect(await prisma.ticketActivity.count({ where: { ticketId: ticket.id, action: 'SLA_BREACHED' } })).toBe(1);
    expect(before.firstResponseDueAt).toBeInstanceOf(Date);
  });

  it('claims a classification job only once when workers race', async () => {
    classifyWithGemini.mockImplementation(async () => {
      await new Promise((resolve) => setTimeout(resolve, 60));
      return { model: 'mock-model', inputTokens: 1, outputTokens: 1, data: { categoryId: category.id, summary: 'Boot issue.', symptoms: [], details: [], missingInformation: [], impact: 'MEDIUM', urgency: 'MEDIUM', confidence: 0.8, humanReviewRecommended: false } };
    });
    const outcomes = await Promise.all([processClassificationJob(), processClassificationJob()]);
    expect(outcomes.filter(Boolean)).toHaveLength(1);
    expect(classifyWithGemini).toHaveBeenCalledTimes(1);
  });

  it('exposes AI metrics and editable SLA policies only to admins', async () => {
    const admin = await createTestUser({ name: 'M2 Admin', email: 'm2-admin@example.test', role: 'ADMIN' });
    const adminSession = request.agent(app);
    await adminSession.post('/api/auth/login').send({ email: admin.email, password: 'Password123!' }).expect(200);
    const metrics = await adminSession.get('/api/ai/metrics').expect(200);
    expect(metrics.body.data.categoryAccuracy).toBeNull();
    expect(metrics.body.data.evaluatedCount).toBe(0);
    const policies = await adminSession.get('/api/sla/policies').expect(200);
    expect(policies.body.data).toHaveLength(4);
    await adminSession.put('/api/sla/policies/HIGH').send({ firstResponseMinutes: 45, resolutionMinutes: 300, atRiskMinutes: 20 }).expect(200);
    await request(app).get('/api/ai/metrics').expect(401);
    await request(app).get('/api/sla/policies').expect(401);
  });
});

