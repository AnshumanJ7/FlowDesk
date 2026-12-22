import { Router } from 'express';
import { authenticate } from '../../middleware/authenticate.js';
import { authorize } from '../../middleware/authorize.js';
import { validate } from '../../middleware/validate.js';
import * as controller from './knowledge.controller.js';
import { articleIdSchema, createArticleSchema, listArticlesSchema, updateArticleSchema } from './knowledge.schema.js';

const router = Router();
router.use(authenticate, authorize('AGENT', 'ADMIN'));

router.get('/', validate({ query: listArticlesSchema }), controller.list);
router.post('/', validate({ body: createArticleSchema }), controller.create);
router.post('/:id/publish', validate({ params: articleIdSchema }), controller.publish);
router.post('/:id/archive', validate({ params: articleIdSchema }), controller.archive);
router.get('/:id', validate({ params: articleIdSchema }), controller.get);
router.patch('/:id', validate({ params: articleIdSchema, body: updateArticleSchema }), controller.update);

export default router;
