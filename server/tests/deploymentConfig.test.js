import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import app from '../src/app.js';
import { env } from '../src/config/env.js';
import { csrfOriginCheck } from '../src/middleware/csrfOriginCheck.js';
import { getAuthCookieOptions } from '../src/modules/auth/auth.service.js';

const vercelConfigPath = fileURLToPath(new URL('../../client/vercel.json', import.meta.url));

describe('deployment configuration', () => {
  it('proxies API traffic before the filesystem and SPA fallback routes', () => {
    const config = JSON.parse(readFileSync(vercelConfigPath, 'utf8'));

    expect(config.routes[0]).toMatchObject({
      src: '/api/(.*)',
      dest: '${RENDER_API_ORIGIN}/api/$1',
      env: ['RENDER_API_ORIGIN'],
    });
    expect(config.routes[1]).toMatchObject({ handle: 'filesystem' });
    expect(config.routes[2]).toMatchObject({ src: '/(.*)', dest: '/index.html' });
  });

  it('uses separate runtime and migration database URLs when configured', () => {
    expect(env.DATABASE_URL).toContain('flowdesk_test');
    expect(env.DIRECT_URL).toBe(env.DATABASE_URL);
  });

  it('trusts only the Render proxy hop for forwarded request metadata', () => {
    expect(app.get('trust proxy')).toBe(1);
  });

  it('accepts the canonical Vercel Origin through the Render proxy and rejects other origins', () => {
    const makeRequest = (origin) => ({
      method: 'POST',
      get: (name) => ({
        origin,
        referer: undefined,
        'content-length': '2',
        'transfer-encoding': undefined,
      }[name.toLowerCase()]),
      is: () => true,
    });
    const runCsrf = (origin) => {
      let error;
      csrfOriginCheck(makeRequest(origin), {}, (nextError) => { error = nextError; });
      return error;
    };

    expect(runCsrf('https://flowdesk.vercel.app')).toBeUndefined();
    expect(runCsrf('https://untrusted.example')).toMatchObject({
      statusCode: 403,
      code: 'CSRF_ORIGIN_MISMATCH',
    });
  });

  it('keeps authentication cookies Secure, HttpOnly and SameSite=Lax in production', () => {
    const originalNodeEnv = env.NODE_ENV;
    try {
      env.NODE_ENV = 'production';
      expect(getAuthCookieOptions()).toMatchObject({ httpOnly: true, secure: true, sameSite: 'lax' });
    } finally {
      env.NODE_ENV = originalNodeEnv;
    }
  });
});
