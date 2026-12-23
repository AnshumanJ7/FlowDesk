process.env.NODE_ENV = 'test';
process.env.PORT = '5001';
process.env.CLIENT_URL = 'https://flowdesk.vercel.app';
const testDatabaseUrl =
  process.env.TEST_DATABASE_URL ||
  'postgresql://flowdesk:flowdesk_dev_password@localhost:5432/flowdesk_test?schema=public';
process.env.DATABASE_URL = testDatabaseUrl;
process.env.DIRECT_URL = testDatabaseUrl;
process.env.JWT_SECRET = 'test-jwt-secret-key-at-least-32-chars';
process.env.JWT_EXPIRES_IN = '1h';
process.env.GEMINI_API_KEY = '';
