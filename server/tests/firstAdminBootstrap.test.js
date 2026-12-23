import { describe, expect, it, vi } from 'vitest';
import {
  FirstAdminBootstrapError,
  promoteExistingEmployeeToAdmin,
} from '../src/modules/users/firstAdminBootstrap.js';

function makeClient(user, updateCount = 1) {
  const tx = {
    user: {
      findMany: vi.fn(async () => (Array.isArray(user) ? user : user ? [user] : [])),
      updateMany: vi.fn(async ({ data }) => {
        if (updateCount === 1) Object.assign(user, data);
        return { count: updateCount };
      }),
    },
  };
  const client = {
    $transaction: vi.fn(async (callback, options) => {
      expect(options).toEqual({ isolationLevel: 'Serializable' });
      return callback(tx);
    }),
  };
  return { client, tx };
}

describe('first administrator bootstrap', () => {
  it('promotes an active employee and changes only the role', async () => {
    const user = {
      id: 12,
      email: 'first.admin@example.test',
      name: 'Existing Employee',
      passwordHash: 'unchanged-hash',
      role: 'EMPLOYEE',
      isActive: true,
      teamId: null,
    };
    const original = { ...user };
    const { client, tx } = makeClient(user);

    const result = await promoteExistingEmployeeToAdmin(client, ' First.Admin@example.test ');

    expect(result).toEqual({ id: user.id, role: 'ADMIN' });
    expect(user).toEqual({ ...original, role: 'ADMIN' });
    expect(tx.user.findMany).toHaveBeenCalledWith({
      where: { email: 'first.admin@example.test' },
      select: { id: true, role: true, isActive: true },
      take: 2,
    });
    expect(tx.user.updateMany).toHaveBeenCalledWith({
      where: { id: user.id, role: 'EMPLOYEE', isActive: true },
      data: { role: 'ADMIN' },
    });
  });

  it('fails without updating when no employee account matches', async () => {
    const { client, tx } = makeClient(null);

    await expect(promoteExistingEmployeeToAdmin(client, 'missing@example.test'))
      .rejects.toBeInstanceOf(FirstAdminBootstrapError);
    expect(tx.user.updateMany).not.toHaveBeenCalled();
  });

  it('fails without updating when more than one account matches', async () => {
    const { client, tx } = makeClient([
      { id: 1, role: 'EMPLOYEE', isActive: true },
      { id: 2, role: 'EMPLOYEE', isActive: true },
    ]);

    await expect(promoteExistingEmployeeToAdmin(client, 'employee@example.test'))
      .rejects.toThrow(/More than one account matched/);
    expect(tx.user.updateMany).not.toHaveBeenCalled();
  });

  it.each([
    [{ id: 3, role: 'EMPLOYEE', isActive: false }, /inactive/],
    [{ id: 4, role: 'AGENT', isActive: true }, /not an EMPLOYEE/],
    [{ id: 5, role: 'ADMIN', isActive: true }, /not an EMPLOYEE/],
  ])('fails safely when the matching account is not eligible', async (user, message) => {
    const { client, tx } = makeClient(user);

    await expect(promoteExistingEmployeeToAdmin(client, 'employee@example.test'))
      .rejects.toThrow(message);
    expect(tx.user.updateMany).not.toHaveBeenCalled();
  });

  it('fails if the account no longer matches the conditional update', async () => {
    const user = { id: 7, role: 'EMPLOYEE', isActive: true };
    const { client, tx } = makeClient(user, 0);

    await expect(promoteExistingEmployeeToAdmin(client, 'employee@example.test'))
      .rejects.toThrow(/changed during promotion/);
    expect(tx.user.updateMany).toHaveBeenCalledOnce();
  });
});
