import { asyncHandler } from '../../utils/asyncHandler.js';
import * as categoriesService from './categories.service.js';

export const getCategories = asyncHandler(async (req, res) => {
  const categories = await categoriesService.listCategories({
    includeInactive: req.query.includeInactive,
    requesterRole: req.user.role,
  });
  return res.status(200).json({ success: true, data: categories });
});

export const createCategory = asyncHandler(async (req, res) => {
  const category = await categoriesService.createCategory(req.body);
  return res.status(201).json({ success: true, data: category });
});

export const updateCategory = asyncHandler(async (req, res) => {
  const category = await categoriesService.updateCategory(req.params.id, req.body);
  return res.status(200).json({ success: true, data: category });
});
