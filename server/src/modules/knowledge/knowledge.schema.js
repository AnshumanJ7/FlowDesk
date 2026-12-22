import { z } from 'zod';

const articleFields = {
  title: z.string().trim().min(4).max(180),
  summary: z.string().trim().max(600).nullable().optional(),
  content: z.string().trim().min(40).max(30000),
  categoryId: z.coerce.number().int().positive().nullable().optional(),
  tags: z.array(z.string().trim().min(1).max(40)).max(20).optional(),
};

export const createArticleSchema = z.object(articleFields);
export const updateArticleSchema = z.object(articleFields).partial().refine((data) => Object.keys(data).length > 0, 'Provide at least one field to update');
export const articleIdSchema = z.object({ id: z.string().uuid() });
export const listArticlesSchema = z.object({
  q: z.string().trim().max(120).optional(),
  categoryId: z.coerce.number().int().positive().optional(),
  tag: z.string().trim().min(1).max(40).optional(),
  status: z.enum(['DRAFT', 'PUBLISHED', 'ARCHIVED']).optional(),
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().positive().max(50).default(20),
});
export const copilotSchema = z.object({ question: z.string().trim().max(2000).optional() });
