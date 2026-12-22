import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import { authenticate } from '../../middleware/authenticate.js';
import { authorize } from '../../middleware/authorize.js';
import { validate } from '../../middleware/validate.js';
import * as controller from './knowledge.controller.js';

const router = Router();
const copilotLimit = rateLimit({ windowMs: 60_000, limit: 10, standardHeaders: 'draft-7', legacyHeaders: false, message: { success: false, error: { code: 'RATE_LIMITED', message: 'Please wait before requesting more copilot suggestions.' } } });
router.use(authenticate, authorize('AGENT', 'ADMIN'));
router.post('/tickets/:ticketId', copilotLimit, validate({ params: z.object({ ticketId: z.coerce.number().int().positive() }), body: z.object({ question: z.string().trim().max(2000).optional() }) }), controller.copilot);
export default router;
