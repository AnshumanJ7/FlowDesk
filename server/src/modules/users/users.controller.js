import { asyncHandler } from '../../utils/asyncHandler.js';
import * as usersService from './users.service.js';

export const getUsers = asyncHandler(async (req, res) => {
  const { users, meta } = await usersService.listUsers(req.query);
  return res.status(200).json({ success: true, data: users, meta });
});

export const getActiveAgents = asyncHandler(async (req, res) => {
  const teamId = req.query.teamId ? Number(req.query.teamId) : undefined;
  const agents = await usersService.listActiveAgents({
    teamId: Number.isInteger(teamId) && teamId > 0 ? teamId : undefined,
  });
  return res.status(200).json({ success: true, data: agents });
});

export const createUser = asyncHandler(async (req, res) => {
  const user = await usersService.createUser(req.body);
  return res.status(201).json({ success: true, data: user });
});

export const updateUser = asyncHandler(async (req, res) => {
  const user = await usersService.updateUser(req.params.id, req.user.id, req.body);
  return res.status(200).json({ success: true, data: user });
});
