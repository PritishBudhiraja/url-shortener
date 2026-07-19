import { useQuery } from '@tanstack/react-query';
import { rateLimitStatusQueryOptions } from '@/api/ops';
import { Badge } from '@/components/ui/badge';
import { useCountdown } from '@/hooks/use-countdown';
import { cn } from '@/lib/utils';
import type { RateLimitScope } from '@/types';

interface RateLimitBannerProps {
  readonly scope: RateLimitScope;
}

export function RateLimitBanner({ scope }: RateLimitBannerProps): React.ReactElement | null {
  const { data } = useQuery(rateLimitStatusQueryOptions(scope));
  const secondsLeft = useCountdown(data?.resetAtEpochMs);

  if (!data) {
    return null;
  }

  return (
    <div
      className={cn(
        'flex flex-wrap items-center gap-2 rounded-xl border px-4 py-3 text-sm',
        data.allowed ? 'border-border bg-muted/50' : 'border-destructive/25 bg-destructive/10',
      )}
    >
      <span className="font-medium">Rate limit ({scope})</span>
      <Badge variant={data.allowed ? 'secondary' : 'destructive'}>
        {data.remaining}/{data.limit} remaining
      </Badge>
      {!data.allowed && secondsLeft > 0 ? (
        <span className="text-muted-foreground">Try again in {secondsLeft}s</span>
      ) : null}
    </div>
  );
}
