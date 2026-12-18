import { z } from 'zod';

export const teamIdParamSchema = z.object({
  id: z.coerce.number().int().positive('Invalid team ID'),
});

export const createTeamSchema = z.object({
  name: z.string().trim().min(2, 'Team name must be at least 2 characters').max(80),
  description: z.string().trim().max(300).optional(),
});

export const updateTeamSchema = z
  .object({
    name: z.string().trim().min(2).max(80).optional(),
    description: z.string().trim().max(300).nullable().optional(),
  })
  .refine((data) => data.name !== undefined || data.description !== undefined, {
    message: 'Provide at least one field to update',
  });
