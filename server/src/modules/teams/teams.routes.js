import { Router } from 'express';
import { authenticate } from '../../middleware/authenticate.js';
import { authorize } from '../../middleware/authorize.js';
import { validate } from '../../middleware/validate.js';
import * as teamsController from './teams.controller.js';
import { createTeamSchema, teamIdParamSchema, updateTeamSchema } from './teams.schema.js';

const router = Router();

router.use(authenticate);

router.get('/', teamsController.getTeams);
router.post('/', authorize('ADMIN'), validate({ body: createTeamSchema }), teamsController.createTeam);
router.patch(
  '/:id',
  authorize('ADMIN'),
  validate({ params: teamIdParamSchema, body: updateTeamSchema }),
  teamsController.updateTeam,
);

export default router;
