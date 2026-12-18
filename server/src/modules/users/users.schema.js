import { z } from 'zod';

const ROLE_ENUM = z.enum(['EMPLOYEE', 'AGENT', 'ADMIN']);

export const userIdParamSchema = z.object({
  id: z.coerce.number().int().positive('Invalid user ID'),
});

export const listUsersQuerySchema = z.object({
  page: z.coerce.number().int().positive().optional(),
  limit: z.coerce.number().int().positive().max(50).optional(),
  role: ROLE_ENUM.optional(),
  teamId: z.coerce.number().int().positive().optional(),
  isActive: z
    .enum(['true', 'false'])
    .optional()
    .transform((val) => (val === undefined ? undefined : val === 'true')),
  search: z.string().trim().max(100).optional(),
});

export const createUserSchema = z.object({
  name: z.string().trim().min(2).max(100),
  email: z.string().trim().email().toLowerCase(),
  password: z.string().min(8).max(128),
  role: ROLE_ENUM.default('EMPLOYEE'),
  teamId: z.coerce.number().int().positive().nullable().optional(),
});

export const updateUserSchema = z
  .object({
    name: z.string().trim().min(2).max(100).optional(),
    role: ROLE_ENUM.optional(),
    teamId: z.coerce.number().int().positive().nullable().optional(),
    isActive: z.boolean().optional(),
  })
  .refine(
    (data) =>
      data.name !== undefined ||
      data.role !== undefined ||
      data.teamId !== undefined ||
      data.isActive !== undefined,
    { message: 'Provide at least one field to update' },
  );
