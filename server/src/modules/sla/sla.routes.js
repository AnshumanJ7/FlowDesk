import { Router } from 'express';
import { z } from 'zod';
import { authenticate } from '../../middleware/authenticate.js';
import { authorize } from '../../middleware/authorize.js';
import { validate } from '../../middleware/validate.js';
import { asyncHandler } from '../../utils/asyncHandler.js';
import { prisma } from '../../config/db.js';
import { ensureSlaPolicies } from './sla.service.js';

const router = Router();
const prioritySchema = z.object({ priority: z.enum(['LOW', 'MEDIUM', 'HIGH', 'CRITICAL']) });
const policySchema = z.object({ firstResponseMinutes: z.coerce.number().int().min(1).max(100800), resolutionMinutes: z.coerce.number().int().min(1).max(201600), atRiskMinutes: z.coerce.number().int().min(1).max(10080) }).refine((value) => value.firstResponseMinutes <= value.resolutionMinutes, 'First response target must not exceed resolution target');
router.use(authenticate, authorize('ADMIN'));
router.get('/policies', asyncHandler(async (_req, res) => { await ensureSlaPolicies(); return res.json({ success: true, data: await prisma.slaPolicy.findMany({ orderBy: { priority: 'asc' } }) }); }));
router.put('/policies/:priority', validate({ params: prioritySchema, body: policySchema }), asyncHandler(async (req, res) => {
  const policy = await prisma.$transaction(async (tx) => {
    const updated = await tx.slaPolicy.update({ where: { priority: req.params.priority }, data: req.body });
    const records = await tx.slaRecord.findMany({ where: { priority: updated.priority, completedAt: null } });
    for (const sla of records) await tx.slaRecord.update({ where: { id: sla.id }, data: { firstResponseDueAt: sla.firstRespondedAt ? undefined : new Date(sla.startedAt.getTime() + sla.pausedTotalSeconds * 1000 + updated.firstResponseMinutes * 60000), resolutionDueAt: new Date(sla.startedAt.getTime() + sla.pausedTotalSeconds * 1000 + updated.resolutionMinutes * 60000) } });
    return updated;
  });
  return res.json({ success: true, data: policy });
}));
export default router;
