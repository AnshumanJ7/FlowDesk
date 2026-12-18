import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { prisma } from '../config/db.js';
import { AppError } from '../utils/AppError.js';
import { SAFE_USER_SELECT } from '../modules/users/user.select.js';

export const AUTH_COOKIE_NAME = 'flowdesk_token';

export async function authenticate(req, _res, next) {
  const token = req.cookies?.[AUTH_COOKIE_NAME];

  if (!token) {
    return next(new AppError('Authentication required', 401, 'AUTHENTICATION_REQUIRED'));
  }

  let payload;
  try {
    payload = jwt.verify(token, env.JWT_SECRET);
  } catch {
    return next(new AppError('Invalid or expired session token', 401, 'INVALID_TOKEN'));
  }

  const userId = Number(payload.sub);
  if (!Number.isInteger(userId)) {
    return next(new AppError('Invalid session token payload', 401, 'INVALID_TOKEN'));
  }

  try {
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: SAFE_USER_SELECT,
    });

    if (!user) {
      return next(new AppError('User account no longer exists', 401, 'INVALID_TOKEN'));
    }

    if (!user.isActive) {
      return next(new AppError('Account has been deactivated', 403, 'ACCOUNT_INACTIVE'));
    }

    req.user = user;
    return next();
  } catch (err) {
    return next(err);
  }
}
