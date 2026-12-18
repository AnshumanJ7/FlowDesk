process.env.NODE_ENV = 'test';
process.env.PORT = process.env.PORT || '5001';
process.env.CLIENT_URL = process.env.CLIENT_URL || 'http://localhost:5173';
process.env.DATABASE_URL =
  process.env.DATABASE_URL ||
  'postgresql://flowdesk:flowdesk_dev_password@localhost:5432/flowdesk_test?schema=public';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-jwt-secret-key-at-least-32-chars';
process.env.JWT_EXPIRES_IN = process.env.JWT_EXPIRES_IN || '1h';
