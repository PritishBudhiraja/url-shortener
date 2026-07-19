export class AppError extends Error {
  readonly statusCode: number;
  readonly errorCode: string;

  constructor(statusCode: number, errorCode: string, message: string) {
    super(message);
    this.name = 'AppError';
    this.statusCode = statusCode;
    this.errorCode = errorCode;
  }
}

export function isAppError(error: unknown): error is AppError {
  return error instanceof AppError;
}

export const appErrors = {
  notFound: (message: string) => new AppError(404, 'not_found', message),
  conflict: (message: string) => new AppError(409, 'conflict', message),
  serviceUnavailable: (message: string) => new AppError(503, 'service_unavailable', message),
  internal: (message: string) => new AppError(500, 'internal_error', message),
};
