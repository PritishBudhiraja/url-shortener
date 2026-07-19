import type { FastifyReply } from 'fastify';
import { z } from 'zod';
import { isValidShortCode } from './short-code.js';

export const shortCodeSchema = z
  .string()
  .refine(isValidShortCode, { message: 'invalid short code format' });

export const shortCodeParamsSchema = z.object({ code: shortCodeSchema });

export function replyInvalid(reply: FastifyReply, details: unknown): FastifyReply {
  return reply.status(400).send({ error: 'invalid_request', details });
}

export function replyInvalidMessage(reply: FastifyReply, message: string): FastifyReply {
  return reply.status(400).send({ error: 'invalid_request', message });
}

export type ParseOutcome<T> = { success: true; data: T } | { success: false; reply: FastifyReply };

/**
 * Validates a single request source (params, query, or body) against a schema.
 * On failure it sends a standardized 400 response and returns the reply so the
 * caller can `return outcome.reply` immediately. The generic captures the
 * schema's output type so defaults/transforms are reflected correctly.
 */
export function parseOrReply<S extends z.ZodTypeAny>(
  reply: FastifyReply,
  schema: S,
  input: unknown,
): ParseOutcome<z.output<S>> {
  const parsed = schema.safeParse(input);

  if (!parsed.success) {
    return {
      success: false,
      reply: replyInvalid(reply, parsed.error.flatten().fieldErrors),
    };
  }

  return { success: true, data: parsed.data };
}

/**
 * Merges the field errors of multiple failed safeParse results into a single
 * object, used when a handler validates more than one request source at once.
 */
export function combineFieldErrors(
  ...results: Array<z.ZodSafeParseResult<unknown>>
): Record<string, string[]> {
  const merged: Record<string, string[]> = {};

  for (const result of results) {
    if (!result.success) {
      Object.assign(merged, result.error.flatten().fieldErrors);
    }
  }

  return merged;
}
