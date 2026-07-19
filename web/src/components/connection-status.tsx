import { Badge } from '@/components/ui/badge';
import type { SseConnectionState } from '@/hooks/use-sse';
import { cn } from '@/lib/utils';

interface ConnectionStatusProps {
  readonly state: SseConnectionState;
}

const LABELS: Record<SseConnectionState, string> = {
  connecting: 'Connecting',
  connected: 'Live',
  disconnected: 'Disconnected',
  error: 'Error',
};

export function ConnectionStatus({ state }: ConnectionStatusProps): React.ReactElement {
  const variant =
    state === 'connected' ? 'success' : state === 'connecting' ? 'secondary' : 'destructive';

  return (
    <Badge variant={variant} className="gap-2">
      <span
        className={cn(
          'h-1.5 w-1.5 rounded-full',
          state === 'connected' && 'bg-success',
          state === 'connecting' && 'bg-amber-400',
          state === 'disconnected' && 'bg-muted-foreground',
          state === 'error' && 'bg-destructive',
        )}
      />
      {LABELS[state]}
    </Badge>
  );
}
