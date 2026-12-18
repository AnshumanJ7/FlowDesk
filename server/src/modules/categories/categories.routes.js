import { Router } from 'express';
import { authenticate } from '../../middleware/authenticate.js';
import { authorize } from '../../middleware/authorize.js';
import { validate } from '../../middleware/validate.js';
import * as categoriesController from './categories.controller.js';
import {
  categoryIdParamSchema,
  createCategorySchema,
  listCategoriesQuerySchema,
  updateCategorySchema,
} from './categories.schema.js';

const router = Router();

router.use(authenticate);

router.get('/', validate({ query: listCategoriesQuerySchema }), categoriesController.getCategories);
router.post(
  '/',
  authorize('ADMIN'),
  validate({ body: createCategorySchema }),
  categoriesController.createCategory,
);
router.patch(
  '/:id',
  authorize('ADMIN'),
  validate({ params: categoryIdParamSchema, body: updateCategorySchema }),
  categoriesController.updateCategory,
);

export default router;
