import { Router } from 'express';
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
  updateStatusSchema,
  updateTicketCategorySchema,
} from './tickets.schema.js';

const router = Router();

router.use(authenticate);

router.get('/summary', ticketsController.getSummary);
router.get('/', validate({ query: listTicketsQuerySchema }), ticketsController.listTickets);
router.post('/', validate({ body: createTicketSchema }), ticketsController.createTicket);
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

router.patch(
  '/:id/category',
  authorize('AGENT', 'ADMIN'),
  validate({ params: ticketIdParamSchema, body: updateTicketCategorySchema }),
  ticketsController.updateCategory,
);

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
