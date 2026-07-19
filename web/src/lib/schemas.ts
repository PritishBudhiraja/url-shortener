import { z } from 'zod';
import { SHORT_CODE_REGEX } from './constants';

export const shortCodeSchema = z.string().regex(SHORT_CODE_REGEX, 'Invalid short code format');

export const createUrlSchema = z.object({
  url: z.string().url('Please enter a valid URL'),
  expiresInSeconds: z.number().positive().optional(),
  ownerId: z.string().min(1).optional(),
  isPrivate: z.boolean().optional(),
  latitude: z.number().min(-90).max(90).optional(),
  longitude: z.number().min(-180).max(180).optional(),
});

export const updateMetaSchema = z.object({
  isPrivate: z.boolean(),
});

export const usernameSchema = z.object({
  username: z
    .string()
    .min(3, 'Username must be at least 3 characters')
    .max(32, 'Username must be at most 32 characters')
    .regex(
      /^[a-zA-Z0-9_-]+$/,
      'Username can only contain letters, numbers, underscores, and hyphens',
    ),
});

export type CreateUrlInput = z.infer<typeof createUrlSchema>;
export type UpdateMetaInput = z.infer<typeof updateMetaSchema>;
export type UsernameInput = z.infer<typeof usernameSchema>;
