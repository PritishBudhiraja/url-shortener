import { describe, expect, it } from 'vitest';
import { AppError, appErrors, isAppError } from '../../src/utils/app-error.js';

describe('AppError', () => {
  it('carries statusCode and errorCode', () => {
    const error = new AppError(404, 'not_found', 'Missing');

    expect(error.statusCode).toBe(404);
    expect(error.errorCode).toBe('not_found');
    expect(error.message).toBe('Missing');
    expect(isAppError(error)).toBe(true);
  });

  it('factory helpers create typed errors', () => {
    const error = appErrors.serviceUnavailable('Unavailable');

    expect(error.statusCode).toBe(503);
    expect(error.errorCode).toBe('service_unavailable');
    expect(isAppError(error)).toBe(true);
  });
});
