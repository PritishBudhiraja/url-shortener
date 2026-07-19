import { z } from 'zod';

export const SHORT_CODE_REGEX = /^[0-9A-Za-z]{6,12}$/;
export const SHORT_CODE_MIN_LENGTH = 6;
export const SHORT_CODE_MAX_LENGTH = 12;

export const shortCodeSchema = z
  .string()
  .regex(SHORT_CODE_REGEX, 'Invalid short code format');

export const createUrlSchema = z
  .object({
    url: z.string().url('Please enter a valid URL'),
    expiresInSeconds: z.number().int().positive().optional(),
    ownerId: z.string().min(1).optional(),
    isPrivate: z.boolean().optional(),
    latitude: z.number().min(-90).max(90).optional(),
    longitude: z.number().min(-180).max(180).optional(),
  })
  .refine(
    (value) =>
      (value.latitude === undefined && value.longitude === undefined) ||
      (value.latitude !== undefined && value.longitude !== undefined),
    { message: 'latitude and longitude must be provided together' },
  );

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

export function isValidShortCode(code: string): boolean {
  return SHORT_CODE_REGEX.test(code);
}
