import { shortCodeSchema as sharedShortCodeSchema } from '@url-shortener/shared';
import type { FastifyReply } from 'fastify';
import { z } from 'zod';

export const shortCodeSchema = sharedShortCodeSchema;

export const shortCodeParamsSchema = z.object({ code: shortCodeSchema });

export function replyInvalid(reply: FastifyReply, details: unknown): FastifyReply {
  return reply.status(400).send({ error: 'invalid_request', details });
}

export function replyInvalidMessage(reply: FastifyReply, message: string): FastifyReply {
  return reply.status(400).send({ error: 'invalid_request', message });
}

export function replyNotFound(
  reply: FastifyReply,
  message = 'Short URL not found or expired',
): FastifyReply {
  return reply.status(404).send({ error: 'not_found', message });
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
 * Validates two request sources at once. On any failure, sends a single merged
 * 400 response with all field errors.
 */
export function parseTwoOrReply<S1 extends z.ZodTypeAny, S2 extends z.ZodTypeAny>(
  reply: FastifyReply,
  first: { schema: S1; input: unknown },
  second: { schema: S2; input: unknown },
): ParseOutcome<[z.output<S1>, z.output<S2>]> {
  const firstResult = first.schema.safeParse(first.input);
  const secondResult = second.schema.safeParse(second.input);

  if (!firstResult.success || !secondResult.success) {
    return {
      success: false,
      reply: replyInvalid(reply, combineFieldErrors(firstResult, secondResult)),
    };
  }

  return { success: true, data: [firstResult.data, secondResult.data] };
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
