import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { authenticate } from '../../middleware/authenticate.js';
import { authorize } from '../../middleware/authorize.js';
import { validate } from '../../middleware/validate.js';
import * as ticketsController from './tickets.controller.js';
import {
  assignTicketSchema,
  createCommentSchema,
  createTicketSchema,
  listTicketsQuerySchema,
  ticketIdParamSchema,
  updatePrioritySchema,
  updateAssessmentSchema,
  updateStatusSchema,
  updateTicketCategorySchema,
  reviewClassificationSchema,
} from './tickets.schema.js';

const router = Router();
const creationLimit = rateLimit({ windowMs: 60_000, limit: 12, standardHeaders: 'draft-7', legacyHeaders: false, message: { success: false, error: { code: 'RATE_LIMITED', message: 'Please wait before submitting another ticket.' } } });

router.use(authenticate);

router.get('/summary', ticketsController.getSummary);
router.get('/', validate({ query: listTicketsQuerySchema }), ticketsController.listTickets);
router.post('/', creationLimit, validate({ body: createTicketSchema }), ticketsController.createTicket);
router.get('/:id', validate({ params: ticketIdParamSchema }), ticketsController.getTicketById);

router.patch(
  '/:id/status',
  validate({ params: ticketIdParamSchema, body: updateStatusSchema }),
  ticketsController.updateStatus,
);

router.patch(
  '/:id/priority',
  authorize('AGENT', 'ADMIN'),
  validate({ params: ticketIdParamSchema, body: updatePrioritySchema }),
  ticketsController.updatePriority,
);

router.patch('/:id/assessment', authorize('AGENT', 'ADMIN'), validate({ params: ticketIdParamSchema, body: updateAssessmentSchema }), ticketsController.updateAssessment);

router.patch(
  '/:id/category',
  authorize('AGENT', 'ADMIN'),
  validate({ params: ticketIdParamSchema, body: updateTicketCategorySchema }),
  ticketsController.updateCategory,
);

router.patch('/:id/classification', authorize('AGENT', 'ADMIN'), validate({ params: ticketIdParamSchema, body: reviewClassificationSchema }), ticketsController.reviewAiClassification);
router.post('/:id/classification/retry', authorize('AGENT', 'ADMIN'), validate({ params: ticketIdParamSchema }), ticketsController.retryAiClassification);

router.patch(
  '/:id/assign',
  authorize('AGENT', 'ADMIN'),
  validate({ params: ticketIdParamSchema, body: assignTicketSchema }),
  ticketsController.assignTicket,
);

router.post(
  '/:id/comments',
  validate({ params: ticketIdParamSchema, body: createCommentSchema }),
  ticketsController.addComment,
);

export default router;
