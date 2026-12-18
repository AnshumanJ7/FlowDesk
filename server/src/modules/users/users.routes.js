import { Router } from 'express';
import { authenticate } from '../../middleware/authenticate.js';
import { authorize } from '../../middleware/authorize.js';
import { validate } from '../../middleware/validate.js';
import * as usersController from './users.controller.js';
import {
  createUserSchema,
  listUsersQuerySchema,
  updateUserSchema,
  userIdParamSchema,
} from './users.schema.js';

const router = Router();

router.use(authenticate);

// Agents & Admins can fetch active agents for manual assignment/reassignment
router.get('/agents', authorize('AGENT', 'ADMIN'), usersController.getActiveAgents);

router.use(authorize('ADMIN'));

router.get('/', validate({ query: listUsersQuerySchema }), usersController.getUsers);
router.post('/', validate({ body: createUserSchema }), usersController.createUser);
router.patch(
  '/:id',
  validate({ params: userIdParamSchema, body: updateUserSchema }),
  usersController.updateUser,
);

export default router;
