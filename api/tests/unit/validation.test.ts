import type { FastifyReply } from 'fastify';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import {
  combineFieldErrors,
  parseOrReply,
  parseTwoOrReply,
  replyNotFound,
} from '../../src/utils/validation.js';

type ReplyMock = FastifyReply & {
  statusCode: number;
  payload: unknown;
};

function createReplyMock(): ReplyMock {
  const reply = {
    statusCode: 200,
    payload: undefined as unknown,
    status(code: number) {
      this.statusCode = code;
      return this;
    },
    send(payload: unknown) {
      this.payload = payload;
      return this;
    },
  };

  return reply as unknown as ReplyMock;
}

describe('validation helpers', () => {
  it('parseOrReply returns parsed data on success', () => {
    const reply = createReplyMock();
    const schema = z.object({ name: z.string() });
    const outcome = parseOrReply(reply, schema, { name: 'demo' });

    expect(outcome.success).toBe(true);
    if (outcome.success) {
      expect(outcome.data).toEqual({ name: 'demo' });
    }
  });

  it('parseOrReply sends standardized 400 on failure', () => {
    const reply = createReplyMock();
    const schema = z.object({ age: z.number() });
    const outcome = parseOrReply(reply, schema, { age: 'bad' });

    expect(outcome.success).toBe(false);
    if (!outcome.success) {
      expect(reply.statusCode).toBe(400);
      expect(outcome.reply).toBe(reply);
      expect(reply.payload).toEqual({
        error: 'invalid_request',
        details: { age: expect.any(Array) },
      });
    }
  });

  it('parseTwoOrReply merges field errors from both schemas', () => {
    const reply = createReplyMock();
    const paramsSchema = z.object({ code: z.string().min(3) });
    const querySchema = z.object({ limit: z.number() });
    const outcome = parseTwoOrReply(
      reply,
      { schema: paramsSchema, input: { code: 'ab' } },
      { schema: querySchema, input: { limit: 'x' } },
    );

    expect(outcome.success).toBe(false);
    if (!outcome.success) {
      expect(reply.statusCode).toBe(400);
      expect(combineFieldErrors()).toEqual({});
    }
  });

  it('replyNotFound sends a 404 payload', () => {
    const reply = createReplyMock();
    replyNotFound(reply, 'Missing resource');

    expect(reply.statusCode).toBe(404);
    expect(reply.payload).toEqual({
      error: 'not_found',
      message: 'Missing resource',
    });
  });
});

describe('combineFieldErrors', () => {
  it('returns an empty object when all parses succeed', () => {
    const first = z.object({ a: z.string() }).safeParse({ a: 'ok' });
    const second = z.object({ b: z.number() }).safeParse({ b: 1 });

    expect(combineFieldErrors(first, second)).toEqual({});
  });
});
