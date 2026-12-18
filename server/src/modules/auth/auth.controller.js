import { asyncHandler } from '../../utils/asyncHandler.js';
import { AUTH_COOKIE_NAME } from '../../middleware/authenticate.js';
import * as authService from './auth.service.js';

export const register = asyncHandler(async (req, res) => {
  const { user, token } = await authService.registerEmployee(req.body);

  res.cookie(AUTH_COOKIE_NAME, token, authService.getAuthCookieOptions());

  return res.status(201).json({
    success: true,
    data: { user },
  });
});

export const login = asyncHandler(async (req, res) => {
  const { user, token } = await authService.loginUser(req.body);

  res.cookie(AUTH_COOKIE_NAME, token, authService.getAuthCookieOptions());

  return res.status(200).json({
    success: true,
    data: { user },
  });
});

export const logout = asyncHandler(async (_req, res) => {
  res.clearCookie(AUTH_COOKIE_NAME, authService.getClearCookieOptions());

  return res.status(200).json({
    success: true,
    data: { message: 'Logged out successfully' },
  });
});

export const getMe = asyncHandler(async (req, res) => {
  return res.status(200).json({
    success: true,
    data: { user: req.user },
  });
});

export const updateMe = asyncHandler(async (req, res) => {
  const user = await authService.updateOwnProfile(req.user.id, req.body);

  return res.status(200).json({
    success: true,
    data: { user },
  });
});
