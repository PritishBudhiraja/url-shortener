import { ConnectionStatus } from '@/components/connection-status';
import { DataTableEmptyState } from '@/components/data-table';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { useSse } from '@/hooks/use-sse';
import { cn, formatRelativeTime } from '@/lib/utils';
import type { ClickNotificationPayload } from '@/types';

interface LiveFeedProps {
  readonly url: string;
}

export function LiveFeed({ url }: LiveFeedProps): React.ReactElement {
  const { state, events } = useSse(url);

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between gap-4">
        <CardTitle>Live click feed</CardTitle>
        <ConnectionStatus state={state} />
      </CardHeader>
      <CardContent className="space-y-2">
        {events.length === 0 ? (
          <DataTableEmptyState
            message={
              state === 'connected'
                ? 'Waiting for clicks...'
                : 'Connecting to live notifications...'
            }
          />
        ) : (
          events.map((event, index) => (
            <LiveFeedItem
              key={`${event.code}-${event.timestamp}-${event.ipHash}-${event.clickCount}`}
              event={event}
              isLatest={index === 0}
            />
          ))
        )}
      </CardContent>
    </Card>
  );
}

function LiveFeedItem({
  event,
  isLatest,
}: {
  readonly event: ClickNotificationPayload;
  readonly isLatest: boolean;
}): React.ReactElement {
  return (
    <div
      className={cn(
        'rounded-xl border border-border bg-card px-4 py-3 text-sm',
        isLatest && 'border-primary/25 bg-primary/5',
      )}
    >
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="font-medium">
            <span className="font-mono text-primary">{event.code}</span> clicked
          </p>
          <p className="mt-1 text-muted-foreground">
            Owner {event.ownerId} · {formatRelativeTime(event.timestamp)}
          </p>
        </div>
        <span className="shrink-0 text-xs font-medium text-muted-foreground">
          {event.clickCount} total
        </span>
      </div>
    </div>
  );
}
