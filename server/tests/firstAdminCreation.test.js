import bcrypt from 'bcryptjs';
import { describe, expect, it, vi } from 'vitest';
import {
  createFirstAdmin,
  FirstAdminCreationError,
} from '../src/modules/users/firstAdminBootstrap.js';
import { readHiddenInput } from '../src/utils/readHiddenInput.js';

function makeClient({ findUser = null, activeAdmin = null, create } = {}) {
  const tx = {
    user: {
      findUnique: vi.fn(async () => findUser),
      findFirst: vi.fn(async () => activeAdmin),
      create: vi.fn(create || (async ({ data, select }) => ({
        id: 101,
        name: data.name,
        email: data.email,
        role: data.role,
        isActive: data.isActive,
        ...(select.passwordHash ? { passwordHash: data.passwordHash } : {}),
      }))),
    },
  };
  const client = {
    tx,
    $transaction: vi.fn(async (callback, options) => {
      expect(options).toEqual({ isolationLevel: 'Serializable' });
      return callback(tx);
    }),
  };
  return client;
}

const validInput = {
  name: '  Production Administrator  ',
  email: 'New.Admin@Example.Test',
  password: 'SafePassword123!',
};

describe('create first administrator', () => {
  it('creates one active Admin with a bcrypt hash and no plaintext password in the result', async () => {
    const client = makeClient();

    const result = await createFirstAdmin(client, validInput);

    expect(result).toMatchObject({
      id: 101,
      name: 'Production Administrator',
      email: 'new.admin@example.test',
      role: 'ADMIN',
      isActive: true,
    });
    expect(result).not.toHaveProperty('passwordHash');
    const createArgs = client.tx.user.create.mock.calls[0][0];
    expect(createArgs.data).toMatchObject({
      name: 'Production Administrator',
      email: 'new.admin@example.test',
      role: 'ADMIN',
      isActive: true,
    });
    expect(createArgs.data).not.toHaveProperty('teamId');
    expect(createArgs.data.passwordHash).not.toBe(validInput.password);
    expect(await bcrypt.compare(validInput.password, createArgs.data.passwordHash)).toBe(true);
  });

  it('rejects invalid name, email or password before opening a transaction', async () => {
    const client = makeClient();

    await expect(createFirstAdmin(client, { ...validInput, name: 'A' }))
      .rejects.toThrow(/name: Name must be at least 2 characters/);
    await expect(createFirstAdmin(client, { ...validInput, email: 'not-an-email' }))
      .rejects.toThrow(/email: Valid email is required/);
    await expect(createFirstAdmin(client, { ...validInput, password: 'short' }))
      .rejects.toThrow(/password: Password must be at least 8 characters/);

    expect(client.$transaction).not.toHaveBeenCalled();
  });

  it('fails without changing an existing account when the email already exists', async () => {
    const client = makeClient({ findUser: { id: 44 } });

    await expect(createFirstAdmin(client, validInput)).rejects.toThrow(/already exists/);

    expect(client.tx.user.create).not.toHaveBeenCalled();
  });

  it('fails without creating another account when an active Admin already exists', async () => {
    const client = makeClient({ activeAdmin: { id: 7 } });

    await expect(createFirstAdmin(client, validInput)).rejects.toThrow(/active administrator already exists/);

    expect(client.tx.user.create).not.toHaveBeenCalled();
  });

  it('remains safe when repeated with the same email', async () => {
    const accounts = [];
    const tx = {
      user: {
        findUnique: vi.fn(async ({ where }) => accounts.find((user) => user.email === where.email) || null),
        findFirst: vi.fn(async () => accounts.find((user) => user.role === 'ADMIN' && user.isActive) || null),
        create: vi.fn(async ({ data }) => {
          const user = { id: accounts.length + 1, ...data };
          accounts.push(user);
          return { id: user.id, name: user.name, email: user.email, role: user.role, isActive: user.isActive };
        }),
      },
    };
    const client = { $transaction: vi.fn((callback) => callback(tx)) };

    await createFirstAdmin(client, validInput);
    await expect(createFirstAdmin(client, validInput)).rejects.toThrow(/already exists/);

    expect(accounts).toHaveLength(1);
    expect(tx.user.create).toHaveBeenCalledOnce();
  });

  it('converts a unique-email race into a safe duplicate error', async () => {
    const client = makeClient({ create: async () => { throw Object.assign(new Error('database details'), { code: 'P2002' }); } });

    await expect(createFirstAdmin(client, validInput)).rejects.toMatchObject({
      name: FirstAdminCreationError.name,
      message: 'An account with this email already exists. No account was created.',
    });
  });

  it('refuses to read a password from a non-interactive, potentially echoed input', async () => {
    const output = { write: vi.fn() };

    await expect(readHiddenInput('Password: ', { isTTY: false }, output))
      .rejects.toThrow(/private interactive terminal/);
    expect(output.write).not.toHaveBeenCalled();
  });
});
