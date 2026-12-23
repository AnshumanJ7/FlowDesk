import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import request from 'supertest';
import app from '../src/app.js';
import { prisma } from '../src/config/db.js';
import { createTestUser, resetDatabase } from './helpers/testDb.js';
import { bootstrapTriageConfiguration, ensureTriageConfiguration, TRIAGE_CATEGORY_NAME, TRIAGE_TEAM_NAME } from '../src/modules/categories/triage.js';

async function loginAs(email, password = 'Password123!') {
  const agent = request.agent(app);
  const res = await agent.post('/api/auth/login').send({ email, password });
  expect(res.status).toBe(200);
  return agent;
}

describe('RBAC & Org Structure (/api/users, /api/teams, /api/categories)', () => {
  let adminUser;
  let agentUser;
  let employeeUser;
  let hardwareTeam;

  beforeEach(async () => {
    await resetDatabase();

    hardwareTeam = await prisma.team.create({
      data: { name: 'Hardware Support', description: 'Devices and laptops' },
    });

    adminUser = await createTestUser({
      name: 'Admin',
      email: 'admin@flowdesk.local',
      role: 'ADMIN',
    });

    agentUser = await createTestUser({
      name: 'Alice Agent',
      email: 'alice@flowdesk.local',
      role: 'AGENT',
      teamId: hardwareTeam.id,
    });

    employeeUser = await createTestUser({
      name: 'Evan Employee',
      email: 'employee@flowdesk.local',
      role: 'EMPLOYEE',
    });
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('keeps the dedicated triage team and category idempotent and correctly mapped', async () => {
    const first = await ensureTriageConfiguration(prisma);
    const second = await ensureTriageConfiguration(prisma);

    expect(second.team.id).toBe(first.team.id);
    expect(second.category.id).toBe(first.category.id);
    expect(second.category.defaultTeamId).toBe(second.team.id);
    expect(await prisma.team.count({ where: { name: 'IT Service Desk' } })).toBe(1);
    expect(await prisma.category.count({ where: { name: 'General IT Support / Unclassified' } })).toBe(1);
  });

  it('bootstraps only missing triage records and leaves existing records unchanged', async () => {
    const first = await bootstrapTriageConfiguration(prisma);
    const teamAfterCreate = await prisma.team.findUnique({ where: { name: 'IT Service Desk' } });
    await prisma.team.update({ where: { id: teamAfterCreate.id }, data: { description: 'Customer-owned team description' } });
    await prisma.category.update({ where: { id: first.category.id }, data: { description: 'Customer-owned category description' } });

    const second = await bootstrapTriageConfiguration(prisma);

    expect(second.teamCreated).toBe(false);
    expect(second.categoryCreated).toBe(false);
    expect(second.team.description).toBe('Customer-owned team description');
    expect(second.category.description).toBe('Customer-owned category description');
    expect(await prisma.user.count()).toBe(3);
  });

  it('refuses to overwrite an existing triage category mapped to another team', async () => {
    const existingCategory = await prisma.category.create({
      data: { name: TRIAGE_CATEGORY_NAME, defaultTeamId: hardwareTeam.id },
    });

    await expect(bootstrapTriageConfiguration(prisma)).rejects.toThrow(/No existing records were changed/);

    expect(await prisma.team.findUnique({ where: { name: TRIAGE_TEAM_NAME } })).toBeNull();
    expect(await prisma.category.findUnique({ where: { id: existingCategory.id } })).toMatchObject({
      defaultTeamId: hardwareTeam.id,
      isActive: true,
    });
  });

  it('denies non-admin access to admin-only endpoints with 403', async () => {
    const employeeAgent = await loginAs(employeeUser.email);
    const supportAgent = await loginAs(agentUser.email);

    expect((await employeeAgent.get('/api/users')).status).toBe(403);
    expect((await supportAgent.get('/api/users')).status).toBe(403);
    expect(
      (await employeeAgent.post('/api/teams').send({ name: 'Rogue Team' })).status,
    ).toBe(403);
    expect(
      (
        await supportAgent
          .post('/api/categories')
          .send({ name: 'Rogue Cat', defaultTeamId: hardwareTeam.id })
      ).status,
    ).toBe(403);
  });

  it('allows authenticated users to list teams and active categories only', async () => {
    await prisma.category.createMany({
      data: [
        { name: 'Laptops', defaultTeamId: hardwareTeam.id, isActive: true },
        { name: 'Legacy Fax', defaultTeamId: hardwareTeam.id, isActive: false },
      ],
    });

    const employeeAgent = await loginAs(employeeUser.email);
    const adminAgent = await loginAs(adminUser.email);

    const teamsRes = await employeeAgent.get('/api/teams');
    expect(teamsRes.status).toBe(200);
    expect(teamsRes.body.data).toHaveLength(1);

    const empCats = await employeeAgent.get('/api/categories?includeInactive=true');
    expect(empCats.status).toBe(200);
    expect(empCats.body.data).toHaveLength(1);
    expect(empCats.body.data[0].name).toBe('Laptops');

    const adminCats = await adminAgent.get('/api/categories?includeInactive=true');
    expect(adminCats.status).toBe(200);
    expect(adminCats.body.data).toHaveLength(2);
  });

  it('allows admin to create teams, categories, and team-assigned agents', async () => {
    const adminAgent = await loginAs(adminUser.email);

    const teamRes = await adminAgent.post('/api/teams').send({
      name: 'Network & VPN',
      description: 'Connectivity issues',
    });
    expect(teamRes.status).toBe(201);
    const networkTeamId = teamRes.body.data.id;

    const catRes = await adminAgent.post('/api/categories').send({
      name: 'VPN Access',
      defaultTeamId: networkTeamId,
    });
    expect(catRes.status).toBe(201);
    expect(catRes.body.data.defaultTeam.name).toBe('Network & VPN');

    const userRes = await adminAgent.post('/api/users').send({
      name: 'Bob Network',
      email: 'bob@flowdesk.local',
      password: 'Password123!',
      role: 'AGENT',
      teamId: networkTeamId,
    });
    expect(userRes.status).toBe(201);
    expect(userRes.body.data.role).toBe('AGENT');
    expect(userRes.body.data.team.name).toBe('Network & VPN');
    expect(userRes.body.data.passwordHash).toBeUndefined();
  });

  it('prevents admin from self-deactivating or removing the last active admin', async () => {
    const adminAgent = await loginAs(adminUser.email);

    const selfDeactivate = await adminAgent
      .patch(`/api/users/${adminUser.id}`)
      .send({ isActive: false });
    expect(selfDeactivate.status).toBe(400);
    expect(selfDeactivate.body.error.code).toBe('SELF_DEACTIVATION_FORBIDDEN');

    const demoteLastAdmin = await adminAgent
      .patch(`/api/users/${adminUser.id}`)
      .send({ role: 'AGENT' });
    expect(demoteLastAdmin.status).toBe(400);
    expect(demoteLastAdmin.body.error.code).toBe('LAST_ADMIN_PROTECTED');
  });
});
