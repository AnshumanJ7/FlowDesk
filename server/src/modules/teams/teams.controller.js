import { asyncHandler } from '../../utils/asyncHandler.js';
import * as teamsService from './teams.service.js';

export const getTeams = asyncHandler(async (_req, res) => {
  const teams = await teamsService.listTeams();
  return res.status(200).json({ success: true, data: teams });
});

export const createTeam = asyncHandler(async (req, res) => {
  const team = await teamsService.createTeam(req.body);
  return res.status(201).json({ success: true, data: team });
});

export const updateTeam = asyncHandler(async (req, res) => {
  const team = await teamsService.updateTeam(req.params.id, req.body);
  return res.status(200).json({ success: true, data: team });
});
