import { z } from 'zod';

export const categoryIdParamSchema = z.object({
  id: z.coerce.number().int().positive('Invalid category ID'),
});

export const listCategoriesQuerySchema = z.object({
  includeInactive: z
    .enum(['true', 'false'])
    .optional()
    .transform((val) => val === 'true'),
});

export const createCategorySchema = z.object({
  name: z.string().trim().min(2, 'Category name must be at least 2 characters').max(80),
  description: z.string().trim().max(300).optional(),
  defaultTeamId: z.coerce.number().int().positive('Valid defaultTeamId is required'),
});

export const updateCategorySchema = z
  .object({
    name: z.string().trim().min(2).max(80).optional(),
    description: z.string().trim().max(300).nullable().optional(),
    defaultTeamId: z.coerce.number().int().positive().optional(),
    isActive: z.boolean().optional(),
  })
  .refine(
    (data) =>
      data.name !== undefined ||
      data.description !== undefined ||
      data.defaultTeamId !== undefined ||
      data.isActive !== undefined,
    { message: 'Provide at least one field to update' },
  );
