import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import request from 'supertest';
import app from '../src/app.js';
import { prisma } from '../src/config/db.js';
import { createTestUser, resetDatabase } from './helpers/testDb.js';

describe('Authentication, Cookies & CSRF protection (/api/auth)', () => {
  beforeEach(async () => {
    await resetDatabase();
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('registers a new employee, sets HttpOnly cookie, and ignores client-supplied role', async () => {
    const res = await request(app)
      .post('/api/auth/register')
      .send({
        name: 'Jane Doe',
        email: 'Jane.Doe@Flowdesk.local',
        password: 'Password123!',
        role: 'ADMIN',
      });

    expect(res.status).toBe(201);
    expect(res.body.success).toBe(true);
    expect(res.body.data.user).toMatchObject({
      name: 'Jane Doe',
      email: 'jane.doe@flowdesk.local',
      role: 'EMPLOYEE',
      isActive: true,
    });
    expect(res.body.data.user.passwordHash).toBeUndefined();

    const cookies = res.headers['set-cookie'];
    expect(cookies).toBeDefined();
    expect(cookies[0]).toContain('flowdesk_token=');
    expect(cookies[0]).toContain('HttpOnly');
    expect(cookies[0]).toContain('SameSite=Lax');
  });

  it('rejects duplicate email registration with 409', async () => {
    await createTestUser({ email: 'dup@flowdesk.local' });

    const res = await request(app).post('/api/auth/register').send({
      name: 'Duplicate',
      email: 'dup@flowdesk.local',
      password: 'Password123!',
    });

    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('EMAIL_IN_USE');
  });

  it('logs in, accesses /me, updates profile & password, and logs out', async () => {
    await createTestUser({
      name: 'Evan',
      email: 'evan@flowdesk.local',
      password: 'Password123!',
      role: 'EMPLOYEE',
    });

    const agent = request.agent(app);

    const unauthRes = await agent.get('/api/auth/me');
    expect(unauthRes.status).toBe(401);

    const loginRes = await agent.post('/api/auth/login').send({
      email: 'evan@flowdesk.local',
      password: 'Password123!',
    });
    expect(loginRes.status).toBe(200);
    expect(loginRes.body.data.user.passwordHash).toBeUndefined();

    const meRes = await agent.get('/api/auth/me');
    expect(meRes.status).toBe(200);
    expect(meRes.body.data.user.email).toBe('evan@flowdesk.local');

    const updateRes = await agent.patch('/api/auth/me').send({
      name: 'Evan Updated',
      currentPassword: 'Password123!',
      newPassword: 'NewPassword456!',
    });
    expect(updateRes.status).toBe(200);
    expect(updateRes.body.data.user.name).toBe('Evan Updated');

    const logoutRes = await agent.post('/api/auth/logout');
    expect(logoutRes.status).toBe(200);

    const afterLogoutRes = await agent.get('/api/auth/me');
    expect(afterLogoutRes.status).toBe(401);

    // Verify new password works
    const reloginRes = await agent.post('/api/auth/login').send({
      email: 'evan@flowdesk.local',
      password: 'NewPassword456!',
    });
    expect(reloginRes.status).toBe(200);
  });

  it('blocks deactivated users from logging in or using existing cookies', async () => {
    const user = await createTestUser({
      email: 'inactive@flowdesk.local',
      password: 'Password123!',
      isActive: true,
    });

    const agent = request.agent(app);
    await agent.post('/api/auth/login').send({
      email: 'inactive@flowdesk.local',
      password: 'Password123!',
    });

    await prisma.user.update({
      where: { id: user.id },
      data: { isActive: false },
    });

    const meRes = await agent.get('/api/auth/me');
    expect(meRes.status).toBe(403);
    expect(meRes.body.error.code).toBe('ACCOUNT_INACTIVE');
  });

  it('enforces CSRF Origin and Content-Type checks on mutating endpoints', async () => {
    const badOriginRes = await request(app)
      .post('/api/auth/login')
      .set('Origin', 'https://evil.example.com')
      .send({ email: 'a@b.com', password: 'Password123!' });

    expect(badOriginRes.status).toBe(403);
    expect(badOriginRes.body.error.code).toBe('CSRF_ORIGIN_MISMATCH');

    const formContentRes = await request(app)
      .post('/api/auth/login')
      .set('Origin', 'https://flowdesk.vercel.app')
      .set('Content-Type', 'application/x-www-form-urlencoded')
      .send('email=a@b.com&password=Password123!');

    expect(formContentRes.status).toBe(415);
    expect(formContentRes.body.error.code).toBe('UNSUPPORTED_MEDIA_TYPE');
  });

});
