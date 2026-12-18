import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { prisma } from '../../config/db.js';
import { env } from '../../config/env.js';
import { AppError } from '../../utils/AppError.js';
import { SAFE_USER_SELECT } from '../users/user.select.js';

const BCRYPT_ROUNDS = 12;
const ONE_DAY_MS = 24 * 60 * 60 * 1000;

function signAuthToken(user) {
  return jwt.sign({ sub: user.id, role: user.role }, env.JWT_SECRET, {
    expiresIn: env.JWT_EXPIRES_IN,
  });
}

export function getAuthCookieOptions() {
  return {
    httpOnly: true,
    sameSite: 'lax',
    secure: env.NODE_ENV === 'production',
    path: '/',
    maxAge: ONE_DAY_MS,
  };
}

export function getClearCookieOptions() {
  return {
    httpOnly: true,
    sameSite: 'lax',
    secure: env.NODE_ENV === 'production',
    path: '/',
  };
}

export async function registerEmployee({ name, email, password }) {
  const existing = await prisma.user.findUnique({ where: { email }, select: { id: true } });
  if (existing) {
    throw new AppError('An account with this email already exists', 409, 'EMAIL_IN_USE');
  }

  const passwordHash = await bcrypt.hash(password, BCRYPT_ROUNDS);

  // Public self-registration always creates an EMPLOYEE account regardless of input
  const user = await prisma.user.create({
    data: {
      name,
      email,
      passwordHash,
      role: 'EMPLOYEE',
    },
    select: SAFE_USER_SELECT,
  });

  const token = signAuthToken(user);
  return { user, token };
}

export async function loginUser({ email, password }) {
  const record = await prisma.user.findUnique({
    where: { email },
    select: {
      ...SAFE_USER_SELECT,
      passwordHash: true,
    },
  });

  if (!record) {
    throw new AppError('Invalid email or password', 401, 'INVALID_CREDENTIALS');
  }

  const isValidPassword = await bcrypt.compare(password, record.passwordHash);
  if (!isValidPassword) {
    throw new AppError('Invalid email or password', 401, 'INVALID_CREDENTIALS');
  }

  if (!record.isActive) {
    throw new AppError('Account has been deactivated', 403, 'ACCOUNT_INACTIVE');
  }

  const { passwordHash: _omitted, ...user } = record;
  const token = signAuthToken(user);
  return { user, token };
}

export async function updateOwnProfile(userId, { name, currentPassword, newPassword }) {
  const updateData = {};

  if (name) {
    updateData.name = name;
  }

  if (newPassword) {
    const existing = await prisma.user.findUnique({
      where: { id: userId },
      select: { passwordHash: true },
    });

    if (!existing) {
      throw new AppError('User not found', 404, 'NOT_FOUND');
    }

    const matches = await bcrypt.compare(currentPassword, existing.passwordHash);
    if (!matches) {
      throw new AppError('Current password is incorrect', 401, 'INVALID_CREDENTIALS');
    }

    updateData.passwordHash = await bcrypt.hash(newPassword, BCRYPT_ROUNDS);
  }

  return prisma.user.update({
    where: { id: userId },
    data: updateData,
    select: SAFE_USER_SELECT,
  });
}
