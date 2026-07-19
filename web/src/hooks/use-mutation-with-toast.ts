import {
  type UseMutationOptions,
  type UseMutationResult,
  useMutation,
} from '@tanstack/react-query';
import { toast } from '@/hooks/use-toast';
import { MAX_RETRIES } from '@/lib/constants';
import { ApiError, isApiError } from '@/lib/errors';

export function useMutationWithToast<TData, TVariables, TContext = unknown>(
  options: UseMutationOptions<TData, Error, TVariables, TContext>,
): UseMutationResult<TData, Error, TVariables, TContext> {
  return useMutation({
    ...options,
    onError: (error, variables, onMutateResult, context) => {
      const description = isApiError(error)
        ? error.message
        : error instanceof Error
          ? error.message
          : 'Something went wrong';

      toast({
        variant: 'destructive',
        title: isApiError(error) && error.isRateLimit ? 'Rate limit exceeded' : 'Error',
        description,
      });

      options.onError?.(error, variables, onMutateResult, context);
    },
    onSuccess: (data, variables, onMutateResult, context) => {
      options.onSuccess?.(data, variables, onMutateResult, context);
    },
  });
}

export async function withLockRetry<T>(
  operation: () => Promise<T>,
  maxAttempts = MAX_RETRIES,
): Promise<T> {
  let lastError: Error | undefined;

  for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
    try {
      return await operation();
    } catch (error) {
      if (error instanceof ApiError && error.isLockConflict && attempt < maxAttempts - 1) {
        lastError = error;
        await new Promise((resolve) => window.setTimeout(resolve, 300 * 2 ** attempt));
        continue;
      }
      throw error;
    }
  }

  throw lastError ?? new Error('Operation failed after retries');
}
