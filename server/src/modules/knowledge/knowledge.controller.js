import { asyncHandler } from '../../utils/asyncHandler.js';
import * as service from './knowledge.service.js';

export const list = asyncHandler(async (req, res) => {
  const result = await service.listArticles(req.user, req.query);
  return res.json({ success: true, data: result.items, meta: result.meta });
});
export const create = asyncHandler(async (req, res) => res.status(201).json({ success: true, data: await service.createArticle(req.user, req.body) }));
export const get = asyncHandler(async (req, res) => res.json({ success: true, data: await service.getArticle(req.user, req.params.id) }));
export const update = asyncHandler(async (req, res) => res.json({ success: true, data: await service.updateArticle(req.user, req.params.id, req.body) }));
export const publish = asyncHandler(async (req, res) => res.json({ success: true, data: await service.publishArticle(req.user, req.params.id) }));
export const archive = asyncHandler(async (req, res) => res.json({ success: true, data: await service.archiveArticle(req.user, req.params.id) }));
export const copilot = asyncHandler(async (req, res) => res.json({ success: true, data: await service.copilotForTicket(req.user, req.params.ticketId, req.body) }));
