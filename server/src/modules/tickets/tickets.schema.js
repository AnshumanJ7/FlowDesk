import { z } from 'zod';
import { TICKET_PRIORITIES, TICKET_STATUSES, TICKET_TYPES } from './ticketStateMachine.js';

export const ticketIdParamSchema = z.object({
  id: z.coerce.number().int().positive('Invalid ticket ID'),
});

export const createTicketSchema = z.object({
  title: z.string().trim().min(3, 'Title must be at least 3 characters').max(150),
  description: z.string().trim().min(10, 'Description must be at least 10 characters').max(5000),
  categoryId: z.coerce.number().int().positive('Please select a category').optional(),
  priority: z.enum(TICKET_PRIORITIES).default('MEDIUM'),
  type: z.enum(TICKET_TYPES).default('INCIDENT'),
});

export const listTicketsQuerySchema = z.object({
  page: z.coerce.number().int().positive().optional(),
  limit: z.coerce.number().int().positive().max(50).optional(),
  status: z.enum(TICKET_STATUSES).optional(),
  priority: z.enum(TICKET_PRIORITIES).optional(),
  type: z.enum(TICKET_TYPES).optional(),
  categoryId: z.coerce.number().int().positive().optional(),
  teamId: z.coerce.number().int().positive().optional(),
  assignee: z.string().trim().optional(),
  queue: z.enum(['my-assigned', 'team', 'unassigned', 'all']).optional(),
  search: z.string().trim().max(100).optional(),
  sortBy: z.enum(['createdAt', 'updatedAt', 'priority']).default('createdAt'),
  sortOrder: z.enum(['asc', 'desc']).default('desc'),
});

export const updateStatusSchema = z.object({
  status: z.enum(TICKET_STATUSES),
  note: z.string().trim().max(500).optional(),
});

export const updatePrioritySchema = z.object({
  priority: z.enum(TICKET_PRIORITIES),
});

export const updateAssessmentSchema = z.object({ impact: z.enum(['LOW', 'MEDIUM', 'HIGH']), urgency: z.enum(['LOW', 'MEDIUM', 'HIGH']) });

export const updateTicketCategorySchema = z.object({
  categoryId: z.coerce.number().int().positive('Please select an active category'),
  note: z.string().trim().max(300).optional(),
});

export const reviewClassificationSchema = z.object({
  classificationId: z.string().uuid(), decision: z.enum(['accept', 'reject', 'correct']),
  categoryId: z.coerce.number().int().positive().optional(),
  impact: z.enum(['LOW', 'MEDIUM', 'HIGH']).optional(), urgency: z.enum(['LOW', 'MEDIUM', 'HIGH']).optional(),
}).refine((value) => value.decision !== 'correct' || Boolean(value.categoryId || value.impact || value.urgency), 'Correction requires a category, impact, or urgency');

export const assignTicketSchema = z.object({
  assigneeId: z.coerce.number().int().positive().nullable(),
  teamId: z.coerce.number().int().positive().nullable().optional(),
  note: z.string().trim().max(300).optional(),
});

export const createCommentSchema = z.object({
  body: z.string().trim().min(1, 'Comment cannot be empty').max(3000),
  isInternal: z.boolean().default(false),
});
