import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import request from 'supertest';
import app from '../src/app.js';
import { prisma } from '../src/config/db.js';
import { createTestUser, resetDatabase } from './helpers/testDb.js';

async function loginAs(email, password = 'Password123!') {
  const agent = request.agent(app);
  const res = await agent.post('/api/auth/login').send({ email, password });
  expect(res.status).toBe(200);
  return agent;
}

describe('Tickets workflow, auto-assignment, lifecycle & RBAC (/api/tickets)', () => {
  let hwTeam;
  let swTeam;
  let emptyTeam;
  let hwCategory;
  let swCategory;
  let emptyTeamCategory;
  let triageTeam;
  let triageCategory;
  let admin;
  let hwAgent1;
  let hwAgent2;
  let swAgent;
  let employee1;
  let employee2;

  beforeEach(async () => {
    await resetDatabase();

    hwTeam = await prisma.team.create({ data: { name: 'Hardware Support' } });
    swTeam = await prisma.team.create({ data: { name: 'Software & Access' } });
    emptyTeam = await prisma.team.create({ data: { name: 'Empty Queue Team' } });
    triageTeam = await prisma.team.create({ data: { name: 'IT Service Desk' } });

    hwCategory = await prisma.category.create({
      data: { name: 'Hardware Issue', defaultTeamId: hwTeam.id },
    });
    swCategory = await prisma.category.create({
      data: { name: 'Software Issue', defaultTeamId: swTeam.id },
    });
    emptyTeamCategory = await prisma.category.create({
      data: { name: 'Facilities IT', defaultTeamId: emptyTeam.id },
    });
    triageCategory = await prisma.category.create({
      data: { name: 'General IT Support / Unclassified', defaultTeamId: triageTeam.id },
    });

    admin = await createTestUser({ name: 'Admin', email: 'admin@test.local', role: 'ADMIN' });
    hwAgent1 = await createTestUser({
      name: 'HW Agent 1',
      email: 'hw1@test.local',
      role: 'AGENT',
      teamId: hwTeam.id,
    });
    hwAgent2 = await createTestUser({
      name: 'HW Agent 2',
      email: 'hw2@test.local',
      role: 'AGENT',
      teamId: hwTeam.id,
    });
    swAgent = await createTestUser({
      name: 'SW Agent',
      email: 'sw1@test.local',
      role: 'AGENT',
      teamId: swTeam.id,
    });
    employee1 = await createTestUser({
      name: 'Employee 1',
      email: 'emp1@test.local',
      role: 'EMPLOYEE',
    });
    employee2 = await createTestUser({
      name: 'Employee 2',
      email: 'emp2@test.local',
      role: 'EMPLOYEE',
    });
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('auto-assigns tickets to the least-loaded active agent and records Assignment + TicketActivity', async () => {
    const empSession = await loginAs(employee1.email);

    // 1st ticket -> hwAgent1 (both have 0 load, lowest id wins)
    const r1 = await empSession.post('/api/tickets').send({
      title: 'Monitor flickering',
      description: 'External monitor flickers every few seconds over HDMI.',
      categoryId: hwCategory.id,
      priority: 'HIGH',
      type: 'INCIDENT',
    });
    expect(r1.status).toBe(201);
    expect(r1.body.data.status).toBe('ASSIGNED');
    expect(r1.body.data.assigneeId).toBe(hwAgent1.id);
    expect(r1.body.data.teamId).toBe(hwTeam.id);

    // 2nd ticket -> hwAgent2 (0 load vs hwAgent1's 1)
    const r2 = await empSession.post('/api/tickets').send({
      title: 'Keyboard sticky keys',
      description: 'Spacebar gets stuck frequently on office workstation.',
      categoryId: hwCategory.id,
      priority: 'LOW',
      type: 'SERVICE_REQUEST',
    });
    expect(r2.status).toBe(201);
    expect(r2.body.data.assigneeId).toBe(hwAgent2.id);
    expect(r2.body.data.type).toBe('SERVICE_REQUEST');

    // Verify Assignment and TicketActivity persisted atomically
    const detail = await empSession.get(`/api/tickets/${r1.body.data.id}`);
    expect(detail.status).toBe(200);
    expect(detail.body.data.assignments).toHaveLength(1);
    expect(detail.body.data.assignments[0].type).toBe('AUTO');
    expect(detail.body.data.activities.map((a) => a.action)).toEqual([
      'TICKET_CREATED',
      'ASSIGNED',
    ]);
  });

  it('falls back to OPEN unassigned when no active agent exists in default team', async () => {
    const empSession = await loginAs(employee1.email);

    const res = await empSession.post('/api/tickets').send({
      title: 'Conference room projector offline',
      description: 'Room 4B ceiling projector does not power on.',
      categoryId: emptyTeamCategory.id,
      priority: 'MEDIUM',
    });

    expect(res.status).toBe(201);
    expect(res.body.data.status).toBe('OPEN');
    expect(res.body.data.assigneeId).toBeNull();
    expect(res.body.data.teamId).toBe(emptyTeam.id);

    const assignments = await prisma.assignment.findMany({
      where: { ticketId: res.body.data.id },
    });
    expect(assignments).toHaveLength(1);
    expect(assignments[0].type).toBe('UNASSIGN');
  });

  it('creates a category-free employee ticket in triage and preserves explicit-category clients', async () => {
    const empSession = await loginAs(employee1.email);
    const created = await empSession.post('/api/tickets').send({
      title: 'Need help connecting a new device',
      description: 'My new workstation cannot connect to the company network.',
      type: 'SERVICE_REQUEST',
      teamId: swTeam.id,
      assigneeId: swAgent.id,
      status: 'RESOLVED',
    });

    expect(created.status).toBe(201);
    expect(created.body.data).toMatchObject({
      requesterId: employee1.id,
      type: 'SERVICE_REQUEST',
      priority: 'MEDIUM',
      categoryId: triageCategory.id,
      teamId: triageTeam.id,
      assigneeId: null,
      status: 'OPEN',
    });

    const legacy = await empSession.post('/api/tickets').send({
      title: 'Existing client category contract',
      description: 'Legacy consumers continue to send a known active category.',
      categoryId: swCategory.id,
      priority: 'HIGH',
    });
    expect(legacy.status).toBe(201);
    expect(legacy.body.data).toMatchObject({
      categoryId: swCategory.id,
      priority: 'HIGH',
      teamId: swTeam.id,
    });
  });

  it('lets agents access unassigned triage tickets and recategorize with consistent routing history', async () => {
    const empSession = await loginAs(employee1.email);
    const agentSession = await loginAs(hwAgent1.email);
    const created = await empSession.post('/api/tickets').send({
      title: 'Laptop display has stopped working',
      description: 'The built-in display is black but an external monitor still works.',
      type: 'INCIDENT',
    });
    const ticketId = created.body.data.id;

    const queue = await agentSession.get('/api/tickets?queue=all');
    expect(queue.body.data.some((ticket) => ticket.id === ticketId)).toBe(true);

    const corrected = await agentSession.patch(`/api/tickets/${ticketId}/category`).send({
      categoryId: hwCategory.id,
      note: 'Confirmed as a hardware issue',
    });
    expect(corrected.status).toBe(200);
    expect(corrected.body.data).toMatchObject({
      categoryId: hwCategory.id,
      teamId: hwTeam.id,
      assigneeId: hwAgent1.id,
      status: 'ASSIGNED',
    });

    const detail = await agentSession.get(`/api/tickets/${ticketId}`);
    expect(detail.body.data.assignments).toHaveLength(2);
    expect(detail.body.data.assignments[0]).toMatchObject({
      type: 'AUTO',
      teamId: hwTeam.id,
      assigneeId: hwAgent1.id,
    });
    expect(detail.body.data.activities.some((activity) => activity.action === 'CATEGORY_CHANGED')).toBe(true);
  });

  it('keeps recategorized tickets open and unassigned if the destination team has no agent', async () => {
    const empSession = await loginAs(employee1.email);
    const adminSession = await loginAs(admin.email);
    const created = await empSession.post('/api/tickets').send({
      title: 'Unclassified workplace issue',
      description: 'The issue needs review by an available support team.',
    });

    const corrected = await adminSession.patch(`/api/tickets/${created.body.data.id}/category`).send({
      categoryId: emptyTeamCategory.id,
    });
    expect(corrected.status).toBe(200);
    expect(corrected.body.data).toMatchObject({
      categoryId: emptyTeamCategory.id,
      teamId: emptyTeam.id,
      assigneeId: null,
      status: 'OPEN',
    });
  });

  it('rejects employee category correction and inactive destination categories', async () => {
    const empSession = await loginAs(employee1.email);
    const agentSession = await loginAs(hwAgent1.email);
    const created = await empSession.post('/api/tickets').send({
      title: 'Unclassified workplace issue',
      description: 'The issue needs review by an available support team.',
    });
    const ticketId = created.body.data.id;

    expect((await empSession.patch(`/api/tickets/${ticketId}/category`).send({ categoryId: hwCategory.id })).status).toBe(403);
    await prisma.category.update({ where: { id: hwCategory.id }, data: { isActive: false } });
    const inactive = await agentSession.patch(`/api/tickets/${ticketId}/category`).send({ categoryId: hwCategory.id });
    expect(inactive.status).toBe(400);
    expect(inactive.body.error.code).toBe('INVALID_CATEGORY');
  });

  it('enforces strict role-based ticket visibility and hides internal notes from employees', async () => {
    const emp1Session = await loginAs(employee1.email);
    const emp2Session = await loginAs(employee2.email);
    const hwSession = await loginAs(hwAgent1.email);
    const swSession = await loginAs(swAgent.email);

    const created = await emp1Session.post('/api/tickets').send({
      title: 'Laptop battery swelling',
      description: 'Bottom case is bulging slightly near the trackpad.',
      categoryId: hwCategory.id,
      priority: 'CRITICAL',
    });
    const ticketId = created.body.data.id;

    // Employee 2 cannot view Employee 1's ticket
    expect((await emp2Session.get(`/api/tickets/${ticketId}`)).status).toBe(403);
    expect((await emp2Session.get('/api/tickets')).body.data).toHaveLength(0);

    // Software agent cannot view Hardware team ticket
    expect((await swSession.get(`/api/tickets/${ticketId}`)).status).toBe(403);

    // Employee cannot post internal notes
    const empInternal = await emp1Session.post(`/api/tickets/${ticketId}/comments`).send({
      body: 'Trying to mark internal',
      isInternal: true,
    });
    expect(empInternal.status).toBe(403);
    expect(empInternal.body.error.code).toBe('INTERNAL_NOTE_FORBIDDEN');

    // Hardware agent posts internal note + public reply
    expect(
      (
        await hwSession.post(`/api/tickets/${ticketId}/comments`).send({
          body: 'Internal: order replacement battery SKU-992',
          isInternal: true,
        })
      ).status,
    ).toBe(201);

    expect(
      (
        await hwSession.post(`/api/tickets/${ticketId}/comments`).send({
          body: 'Please bring your laptop to IT desk B2 today.',
          isInternal: false,
        })
      ).status,
    ).toBe(201);

    // Employee sees ONLY public comment and NO internal activity
    const empDetail = await emp1Session.get(`/api/tickets/${ticketId}`);
    expect(empDetail.body.data.comments).toHaveLength(1);
    expect(empDetail.body.data.comments[0].isInternal).toBe(false);
    expect(empDetail.body.data.activities.some((a) => a.action === 'INTERNAL_NOTE_ADDED')).toBe(
      false,
    );

    // Agent sees BOTH comments and internal activity
    const agentDetail = await hwSession.get(`/api/tickets/${ticketId}`);
    expect(agentDetail.body.data.comments).toHaveLength(2);
    expect(agentDetail.body.data.activities.some((a) => a.action === 'INTERNAL_NOTE_ADDED')).toBe(
      true,
    );
  });

  it('enforces valid lifecycle transitions and auto-resumes PENDING tickets on requester reply', async () => {
    const empSession = await loginAs(employee1.email);
    const hwSession = await loginAs(hwAgent1.email);

    const created = await empSession.post('/api/tickets').send({
      title: 'Docker Desktop fails to start',
      description: 'WSL2 backend fails with error code 0x800701bc.',
      categoryId: hwCategory.id,
    });
    const ticketId = created.body.data.id;

    // Invalid jump ASSIGNED -> CLOSED
    const invalidRes = await hwSession
      .patch(`/api/tickets/${ticketId}/status`)
      .send({ status: 'CLOSED' });
    expect(invalidRes.status).toBe(400);
    expect(invalidRes.body.error.code).toBe('INVALID_STATUS_TRANSITION');

    // ASSIGNED -> IN_PROGRESS -> PENDING
    expect(
      (await hwSession.patch(`/api/tickets/${ticketId}/status`).send({ status: 'IN_PROGRESS' }))
        .status,
    ).toBe(200);
    expect(
      (await hwSession.patch(`/api/tickets/${ticketId}/status`).send({ status: 'PENDING' }))
        .status,
    ).toBe(200);

    // Employee public reply automatically resumes PENDING -> IN_PROGRESS
    const replyRes = await empSession.post(`/api/tickets/${ticketId}/comments`).send({
      body: 'I updated WSL and rebooted as requested.',
      isInternal: false,
    });
    expect(replyRes.status).toBe(201);
    expect(replyRes.body.data.statusAutoResumed).toBe(true);

    const afterReply = await hwSession.get(`/api/tickets/${ticketId}`);
    expect(afterReply.body.data.status).toBe('IN_PROGRESS');

    // Agent resolves -> Employee closes
    const resolveRes = await hwSession
      .patch(`/api/tickets/${ticketId}/status`)
      .send({ status: 'RESOLVED' });
    expect(resolveRes.status).toBe(200);
    expect(resolveRes.body.data.resolvedAt).toBeTruthy();

    const closeRes = await empSession
      .patch(`/api/tickets/${ticketId}/status`)
      .send({ status: 'CLOSED' });
    expect(closeRes.status).toBe(200);
    expect(closeRes.body.data.closedAt).toBeTruthy();

    // Terminal state CLOSED rejects further changes
    const reopenClosed = await hwSession
      .patch(`/api/tickets/${ticketId}/status`)
      .send({ status: 'IN_PROGRESS' });
    expect(reopenClosed.status).toBe(400);
  });

  it('supports manual reassignment, unassignment, priority updates, filtering, search, pagination & summary', async () => {
    const empSession = await loginAs(employee1.email);
    const adminSession = await loginAs(admin.email);

    const t1 = await empSession.post('/api/tickets').send({
      title: 'VPN certificate expired',
      description: 'Need new client certificate for remote VPN access.',
      categoryId: swCategory.id,
      priority: 'LOW',
    });
    const t2 = await empSession.post('/api/tickets').send({
      title: 'Broken laptop hinge',
      description: 'Right hinge cracked while opening display.',
      categoryId: hwCategory.id,
      priority: 'CRITICAL',
    });

    const t1Id = t1.body.data.id;
    const t2Num = t2.body.data.ticketNumber;

    // Employee cannot change priority or reassign
    expect(
      (await empSession.patch(`/api/tickets/${t1Id}/priority`).send({ priority: 'HIGH' })).status,
    ).toBe(403);
    expect(
      (await empSession.patch(`/api/tickets/${t1Id}/assign`).send({ assigneeId: hwAgent2.id }))
        .status,
    ).toBe(403);

    // Admin reassigns t1 to hwAgent2 and updates priority
    const reassignRes = await adminSession.patch(`/api/tickets/${t1Id}/assign`).send({
      assigneeId: hwAgent2.id,
      note: 'Escalated to hardware specialist',
    });
    expect(reassignRes.status).toBe(200);
    expect(reassignRes.body.data.assigneeId).toBe(hwAgent2.id);

    const prioRes = await adminSession
      .patch(`/api/tickets/${t1Id}/priority`)
      .send({ priority: 'HIGH' });
    expect(prioRes.status).toBe(200);
    expect(prioRes.body.data.priority).toBe('HIGH');

    // Search by FD-<ticketNumber>
    const searchRes = await adminSession.get(`/api/tickets?search=FD-${t2Num}`);
    expect(searchRes.status).toBe(200);
    expect(searchRes.body.data).toHaveLength(1);
    expect(searchRes.body.data[0].id).toBe(t2.body.data.id);

    // Pagination & sorting
    const page1 = await adminSession.get('/api/tickets?page=1&limit=1&sortBy=priority&sortOrder=desc');
    expect(page1.status).toBe(200);
    expect(page1.body.data).toHaveLength(1);
    expect(page1.body.data[0].priority).toBe('CRITICAL');
    expect(page1.body.meta).toEqual({
      page: 1,
      limit: 1,
      total: 2,
      totalPages: 2,
    });

    // Dashboard summary counts match actual DB records
    const summaryRes = await adminSession.get('/api/tickets/summary');
    expect(summaryRes.status).toBe(200);
    expect(summaryRes.body.data.total).toBe(2);
    expect(summaryRes.body.data.byPriority.CRITICAL).toBe(1);
    expect(summaryRes.body.data.byPriority.HIGH).toBe(1);
  });
});
