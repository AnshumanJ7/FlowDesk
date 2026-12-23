import bcrypt from 'bcryptjs';
import { registerSchema } from '../auth/auth.schema.js';

const BCRYPT_ROUNDS = 12;

export class FirstAdminBootstrapError extends Error {
  constructor(message) {
    super(message);
    this.name = 'FirstAdminBootstrapError';
  }
}

export class FirstAdminCreationError extends Error {
  constructor(message) {
    super(message);
    this.name = 'FirstAdminCreationError';
  }
}

/** Creates the first active administrator without changing any existing user. */
export async function createFirstAdmin(client, input) {
  const parsed = registerSchema.safeParse(input);
  if (!parsed.success) {
    const issues = parsed.error.issues
      .map((issue) => `${issue.path.join('.') || 'input'}: ${issue.message}`)
      .join('; ');
    throw new FirstAdminCreationError(`Invalid administrator details: ${issues}`);
  }

  const { name, email, password } = parsed.data;
  const passwordHash = await bcrypt.hash(password, BCRYPT_ROUNDS);

  try {
    return await client.$transaction(async (tx) => {
      const existingUser = await tx.user.findUnique({ where: { email }, select: { id: true } });
      if (existingUser) {
        throw new FirstAdminCreationError('An account with this email already exists. No account was created.');
      }

      const existingAdmin = await tx.user.findFirst({
        where: { role: 'ADMIN', isActive: true },
        select: { id: true },
      });
      if (existingAdmin) {
        throw new FirstAdminCreationError('An active administrator already exists. No account was created.');
      }

      return tx.user.create({
        data: { name, email, passwordHash, role: 'ADMIN', isActive: true },
        select: { id: true, name: true, email: true, role: true, isActive: true },
      });
    }, { isolationLevel: 'Serializable' });
  } catch (error) {
    if (error instanceof FirstAdminCreationError) throw error;
    if (error?.code === 'P2002') {
      throw new FirstAdminCreationError('An account with this email already exists. No account was created.');
    }
    throw error;
  }
}

/** Promotes exactly one active employee and changes no other user field. */
export async function promoteExistingEmployeeToAdmin(client, email) {
  const normalizedEmail = email.trim().toLowerCase();

  return client.$transaction(async (tx) => {
    const matches = await tx.user.findMany({
      where: { email: normalizedEmail },
      select: { id: true, role: true, isActive: true },
      take: 2,
    });

    if (matches.length !== 1) {
      throw new FirstAdminBootstrapError(
        matches.length === 0
          ? 'No account with the specified email was found. No changes were made.'
          : 'More than one account matched the specified email. No changes were made.',
      );
    }

    const target = matches[0];
    if (!target.isActive) {
      throw new FirstAdminBootstrapError('The matching account is inactive. No changes were made.');
    }
    if (target.role !== 'EMPLOYEE') {
      throw new FirstAdminBootstrapError('The matching account is not an EMPLOYEE. No changes were made.');
    }

    const updated = await tx.user.updateMany({
      where: { id: target.id, role: 'EMPLOYEE', isActive: true },
      data: { role: 'ADMIN' },
    });
    if (updated.count !== 1) {
      throw new FirstAdminBootstrapError('The account changed during promotion. No changes were made.');
    }

    return { id: target.id, role: 'ADMIN' };
  }, { isolationLevel: 'Serializable' });
}
