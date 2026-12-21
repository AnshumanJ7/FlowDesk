import { Router } from 'express';
import { z } from 'zod';
import { authenticate } from '../../middleware/authenticate.js';
import { authorize } from '../../middleware/authorize.js';
import { validate } from '../../middleware/validate.js';
import { asyncHandler } from '../../utils/asyncHandler.js';
import * as service from './ai.service.js';

const router = Router();
router.use(authenticate, authorize('ADMIN'));
router.get('/metrics', asyncHandler(async (_req, res) => res.json({ success: true, data: await service.getAiMetrics() })));
router.put('/evaluations/:classificationId', validate({ params: z.object({ classificationId: z.string().uuid() }), body: z.object({ expectedCategoryId: z.coerce.number().int().positive() }) }), asyncHandler(async (req, res) => res.json({ success: true, data: await service.labelEvaluation(req.user, req.params.classificationId, req.body.expectedCategoryId) })));
export default router;
