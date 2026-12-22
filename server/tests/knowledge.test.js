import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import { prisma } from '../src/config/db.js';
import { env } from '../src/config/env.js';
import app from '../src/app.js';
import { archiveArticle, createArticle, copilotForTicket, getArticle, listArticles, publishArticle, updateArticle } from '../src/modules/knowledge/knowledge.service.js';
import { resetDatabase, createTestUser } from './helpers/testDb.js';

vi.mock('../src/modules/ai/gemini.provider.js', () => ({
  embedKnowledgeTexts: vi.fn(),
  generateGroundedCopilot: vi.fn(),
}));

import { embedKnowledgeTexts, generateGroundedCopilot } from '../src/modules/ai/gemini.provider.js';

const previousGeminiKey = env.GEMINI_API_KEY;
afterEach(() => { env.GEMINI_API_KEY = previousGeminiKey; });

describe('M3 knowledge base and agent copilot', () => {
  let agent;
  let otherAgent;
  let employee;
  let admin;
  let category;

  beforeEach(async () => {
    vi.clearAllMocks();
    env.GEMINI_API_KEY = 'mock-key';
    await resetDatabase();
    const team = await prisma.team.create({ data: { name: 'M3 Support' } });
    category = await prisma.category.create({ data: { name: 'M3 Network', defaultTeamId: team.id } });
    agent = await createTestUser({ name: 'Agent One', email: 'm3-agent@example.test', role: 'AGENT', teamId: team.id });
    otherAgent = await createTestUser({ name: 'Agent Two', email: 'm3-other@example.test', role: 'AGENT' });
    employee = await createTestUser({ name: 'Employee', email: 'm3-employee@example.test' });
    admin = await createTestUser({ name: 'Admin', email: 'm3-admin@example.test', role: 'ADMIN' });
    embedKnowledgeTexts.mockImplementation(async (texts) => texts.map(() => ({ values: [1, 0, 0], model: 'mock-embed' })));
  });

  it('chunks articles and lets agents manage their own drafts while restricting other drafts', async () => {
    const draft = await createArticle(agent, {
      title: 'Troubleshoot VPN disconnects',
      summary: 'Steps to investigate recurring VPN disconnections.',
      content: 'Check the client version, network stability, and keepalive configuration before escalating to the network team.',
      categoryId: category.id, tags: ['vpn', ' network ', 'vpn'],
    });
    expect(draft.status).toBe('DRAFT');
    expect(draft.tags).toEqual(['vpn', 'network']);
    expect(draft._count.chunks).toBeGreaterThan(0);
    expect((await prisma.knowledgeChunk.findFirst({ where: { articleId: draft.id } })).embedding).toEqual([1, 0, 0]);
    expect((await listArticles(agent, { page: 1, limit: 20 })).items.map((item) => item.id)).toContain(draft.id);
    await expect(getArticle(otherAgent, draft.id)).rejects.toMatchObject({ statusCode: 404 });
    await expect(listArticles(employee, { page: 1, limit: 20 })).rejects.toMatchObject({ statusCode: 403 });
    await expect(updateArticle(otherAgent, draft.id, { title: 'Attempted private draft edit' })).rejects.toMatchObject({ statusCode: 403 });
  });

  it('publishes articles for agent browsing and supports scoped search', async () => {
    const draft = await createArticle(agent, {
      title: 'Reset VPN credentials safely',
      content: 'Verify the user identity, revoke stale VPN sessions, and ask the user to sign in using the approved authentication flow.',
      categoryId: category.id, tags: ['vpn', 'access'],
    });
    await publishArticle(admin, draft.id);
    const found = await listArticles(otherAgent, { q: 'VPN', categoryId: category.id, tag: 'access', page: 1, limit: 10 });
    expect(found.items.map((item) => item.id)).toContain(draft.id);
    await expect(publishArticle(agent, draft.id)).rejects.toMatchObject({ statusCode: 403 });
  });

  it('updates and archives through the authorized lifecycle without deleting article data', async () => {
    const draft = await createArticle(agent, {
      title: 'Network troubleshooting checklist',
      content: 'Check the cable, connection status, and assigned network support team before recording the troubleshooting outcome.',
      tags: ['network'],
    });
    const updated = await updateArticle(agent, draft.id, {
      title: 'Network troubleshooting checklist v2',
      content: 'Check the cable, connection status, assigned network support team, and recent configuration changes before recording the troubleshooting outcome.',
    });
    expect(updated.title).toContain('v2');
    expect(updated._count.chunks).toBeGreaterThan(0);
    await publishArticle(admin, draft.id);
    await archiveArticle(admin, draft.id);
    await expect(getArticle(otherAgent, draft.id)).rejects.toMatchObject({ statusCode: 404 });
    expect(await prisma.knowledgeArticle.findUnique({ where: { id: draft.id } })).toMatchObject({ status: 'ARCHIVED' });
  });

  it('grounds copilot citations in published articles and accessible resolved tickets without internal notes', async () => {
    const article = await createArticle(agent, {
      title: 'VPN reconnect procedure',
      content: 'Confirm the VPN client is current, verify the network path, and use the approved reconnect procedure before escalating.',
      tags: ['vpn'],
    });
    await publishArticle(admin, article.id);
    const ticket = await prisma.ticket.create({ data: {
      title: 'VPN disconnects during calls', description: 'VPN disconnects during calls after sleep.',
      status: 'RESOLVED', priority: 'MEDIUM', requesterId: employee.id, assigneeId: agent.id,
      teamId: agent.teamId, categoryId: category.id,
      comments: { create: [
        { authorId: agent.id, body: 'Public note: updated the VPN profile and verified reconnect.', isInternal: false },
        { authorId: agent.id, body: 'Secret internal note that must never enter retrieval.', isInternal: true },
      ] },
    } });
    const otherTeam = await prisma.team.create({ data: { name: 'Restricted M3 Team' } });
    const restrictedTicket = await prisma.ticket.create({ data: {
      title: 'VPN reconnect security investigation', description: 'Restricted matching ticket from another team.',
      status: 'RESOLVED', priority: 'HIGH', requesterId: employee.id, assigneeId: otherAgent.id,
      teamId: otherTeam.id, categoryId: category.id,
    } });
    generateGroundedCopilot.mockImplementation(async ({ sources }) => ({
      model: 'mock-model',
      data: { troubleshooting: 'Verify the client and reconnect using the published procedure.', draftResponse: 'Please retry the approved reconnect procedure.', sourceIds: sources.map((source) => source.id) },
    }));
    const result = await copilotForTicket(agent, ticket.id, { question: 'VPN reconnect' });
    expect(result.draftResponse).toContain('Please retry');
    expect(result.sources.map((source) => source.type)).toEqual(expect.arrayContaining(['knowledge_article', 'resolved_ticket']));
    const promptSources = generateGroundedCopilot.mock.calls[0][0].sources;
    expect(JSON.stringify(promptSources)).not.toContain('Secret internal note');
    expect(promptSources.map((source) => source.id)).not.toContain(`ticket:${restrictedTicket.id}`);
    expect(result.sources.every((source) => source.path)).toBe(true);
  });

  it('does not expose inaccessible tickets or private drafts to the copilot', async () => {
    const ticket = await prisma.ticket.create({ data: {
      title: 'Private team ticket', description: 'Resolved ticket for a different team.', status: 'RESOLVED',
      priority: 'LOW', requesterId: employee.id, teamId: agent.teamId, assigneeId: agent.id,
      categoryId: category.id,
    } });
    await expect(copilotForTicket(otherAgent, ticket.id, {})).rejects.toMatchObject({ statusCode: 404 });
    await expect(copilotForTicket(employee, ticket.id, {})).rejects.toMatchObject({ statusCode: 403 });
    expect(generateGroundedCopilot).not.toHaveBeenCalled();
  });

  it('returns no fabricated copilot text when retrieval finds no sources', async () => {
    const ticket = await prisma.ticket.create({ data: {
      title: 'Unresolved obscure issue', description: 'An uncommon error needs investigation by the support team.',
      status: 'IN_PROGRESS', priority: 'LOW', requesterId: employee.id, assigneeId: agent.id,
      teamId: agent.teamId, categoryId: category.id,
    } });
    const result = await copilotForTicket(agent, ticket.id, { question: 'obscure unsupported issue' });
    expect(result.draftResponse).toBe('');
    expect(result.sources).toEqual([]);
    expect(generateGroundedCopilot).not.toHaveBeenCalled();
  });

  it('enforces support roles at the HTTP boundary', async () => {
    const employeeSession = request.agent(app);
    await employeeSession.post('/api/auth/login').send({ email: employee.email, password: 'Password123!' }).expect(200);
    await employeeSession.get('/api/knowledge').expect(403);
    await employeeSession.post('/api/copilot/tickets/1').send({}).expect(403);

    const agentSession = request.agent(app);
    await agentSession.post('/api/auth/login').send({ email: agent.email, password: 'Password123!' }).expect(200);
    const response = await agentSession.post('/api/knowledge').send({
      title: 'HTTP-created support draft',
      summary: 'A concise summary for the new support article.',
      content: 'This article was created through the protected agent knowledge route for role coverage and request validation.',
      categoryId: category.id,
      tags: ['test', 'support'],
    }).expect(201);
    expect(response.body.data).toMatchObject({
      status: 'DRAFT',
      title: 'HTTP-created support draft',
      summary: 'A concise summary for the new support article.',
      categoryId: category.id,
      tags: ['test', 'support'],
    });
    await agentSession.get(`/api/knowledge/${response.body.data.id}`).expect(200);
  });
});
