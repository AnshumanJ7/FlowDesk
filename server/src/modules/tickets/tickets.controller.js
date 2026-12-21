import { asyncHandler } from '../../utils/asyncHandler.js';
import * as ticketsService from './tickets.service.js';
import { reviewClassification, retryClassification } from '../ai/classification.service.js';

export const getSummary = asyncHandler(async (req, res) => {
  const summary = await ticketsService.getDashboardSummary(req.user);
  return res.status(200).json({ success: true, data: summary });
});

export const listTickets = asyncHandler(async (req, res) => {
  const { tickets, meta } = await ticketsService.listTickets(req.user, req.query);
  return res.status(200).json({ success: true, data: tickets, meta });
});

export const createTicket = asyncHandler(async (req, res) => {
  const ticket = await ticketsService.createTicket(req.user, req.body);
  return res.status(201).json({ success: true, data: ticket });
});

export const getTicketById = asyncHandler(async (req, res) => {
  const ticket = await ticketsService.getTicketDetail(req.user, req.params.id);
  return res.status(200).json({ success: true, data: ticket });
});

export const updateStatus = asyncHandler(async (req, res) => {
  const ticket = await ticketsService.transitionTicketStatus(req.user, req.params.id, req.body);
  return res.status(200).json({ success: true, data: ticket });
});

export const updatePriority = asyncHandler(async (req, res) => {
  const ticket = await ticketsService.updateTicketPriority(req.user, req.params.id, req.body);
  return res.status(200).json({ success: true, data: ticket });
});

export const updateAssessment = asyncHandler(async (req, res) => {
  const ticket = await ticketsService.updateTicketAssessment(req.user, req.params.id, req.body);
  return res.status(200).json({ success: true, data: ticket });
});

export const updateCategory = asyncHandler(async (req, res) => {
  const ticket = await ticketsService.updateTicketCategory(req.user, req.params.id, req.body);
  return res.status(200).json({ success: true, data: ticket });
});

export const assignTicket = asyncHandler(async (req, res) => {
  const ticket = await ticketsService.assignTicket(req.user, req.params.id, req.body);
  return res.status(200).json({ success: true, data: ticket });
});

export const addComment = asyncHandler(async (req, res) => {
  const result = await ticketsService.addComment(req.user, req.params.id, req.body);
  return res.status(201).json({ success: true, data: result });
});

export const reviewAiClassification = asyncHandler(async (req, res) => {
  const result = await reviewClassification(req.user, req.params.id, req.body);
  return res.status(200).json({ success: true, data: result });
});

export const retryAiClassification = asyncHandler(async (req, res) => {
  const job = await retryClassification(req.user, req.params.id);
  return res.status(202).json({ success: true, data: job });
});
