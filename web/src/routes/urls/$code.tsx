import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { createFileRoute, Link } from '@tanstack/react-router';
import { ArrowLeft } from 'lucide-react';
import {
  uniqueVisitorsQueryOptions,
  urlCountersQueryOptions,
  urlQueryOptions,
  urlRankQueryOptions,
  urlVisitsQueryOptions,
} from '@/api';
import { deleteUrl, updateUrlMeta } from '@/api/urls';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { Switch } from '@/components/ui/switch';
import { UrlCard } from '@/components/url-card';
import { VisitsTable } from '@/components/visits-table';
import { withLockRetry } from '@/hooks/use-mutation-with-toast';
import { toast } from '@/hooks/use-toast';
import { formatNumber } from '@/lib/utils';

export const Route = createFileRoute('/urls/$code')({
  loader: ({ context, params }) =>
    context.queryClient.ensureQueryData(urlQueryOptions(params.code)),
  component: UrlDetailPage,
});

function UrlDetailPage(): React.ReactElement {
  const { code } = Route.useParams();
  const queryClient = useQueryClient();
  const urlQuery = useQuery(urlQueryOptions(code));
  const visitsQuery = useQuery(urlVisitsQueryOptions(code));
  const rankQuery = useQuery(urlRankQueryOptions(code));
  const uniqueQuery = useQuery(uniqueVisitorsQueryOptions(code));
  const countersQuery = useQuery(urlCountersQueryOptions(code));

  const metaMutation = useMutation({
    mutationFn: (isPrivate: boolean) => withLockRetry(() => updateUrlMeta(code, { isPrivate })),
    onSuccess: () => {
      toast({ title: 'Metadata updated' });
      void queryClient.invalidateQueries({ queryKey: urlQueryOptions(code).queryKey });
    },
    onError: (error) => {
      toast({
        variant: 'destructive',
        title: 'Update failed',
        description: error instanceof Error ? error.message : 'Could not update metadata',
      });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: () => withLockRetry(() => deleteUrl(code)),
    onSuccess: () => {
      toast({ title: 'URL deleted' });
      window.history.back();
    },
  });

  if (urlQuery.isLoading || !urlQuery.data) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-8 w-48" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }

  const url = urlQuery.data;

  return (
    <div className="space-y-8">
      <Button variant="ghost" asChild className="-ml-2 w-fit px-2">
        <Link to="/dashboard">
          <ArrowLeft className="h-4 w-4" />
          Back to dashboard
        </Link>
      </Button>

      <UrlCard
        url={url}
        showActions={false}
        onDelete={() => {
          if (window.confirm(`Delete ${code}?`)) {
            deleteMutation.mutate();
          }
        }}
      />

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        <StatCard title="Rank" value={rankQuery.data ? `#${rankQuery.data.rank}` : '—'} />
        <StatCard
          title="Unique visitors"
          value={uniqueQuery.data ? formatNumber(uniqueQuery.data.estimatedUniqueVisitors) : '—'}
        />
        <StatCard
          title="Counter sync"
          value={countersQuery.data ? (countersQuery.data.inSync ? 'In sync' : 'Out of sync') : '—'}
          highlight={countersQuery.data?.inSync}
        />
        <StatCard
          title="TTL"
          value={
            url.ttlSeconds === -1
              ? 'No expiry'
              : url.ttlSeconds <= 0
                ? 'Expired'
                : `${formatNumber(url.ttlSeconds)}s`
          }
        />
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Privacy</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1">
            <Badge variant={url.meta.isPrivate ? 'secondary' : 'outline'}>
              {url.meta.isPrivate ? 'Private' : 'Public'}
            </Badge>
            <p className="text-sm text-muted-foreground">Toggle whether this URL is private.</p>
          </div>
          <Switch
            checked={url.meta.isPrivate}
            disabled={metaMutation.isPending}
            onCheckedChange={(checked) => metaMutation.mutate(checked)}
          />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Recent visits</CardTitle>
        </CardHeader>
        <CardContent>
          <VisitsTable visits={visitsQuery.data?.visits ?? []} isLoading={visitsQuery.isLoading} />
        </CardContent>
      </Card>
    </div>
  );
}

function StatCard({
  title,
  value,
  highlight,
}: {
  readonly title: string;
  readonly value: string;
  readonly highlight?: boolean;
}): React.ReactElement {
  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="text-sm font-medium text-muted-foreground">{title}</CardTitle>
      </CardHeader>
      <CardContent>
        <div
          className={
            highlight === true
              ? 'font-serif text-2xl text-success'
              : highlight === false
                ? 'font-serif text-2xl text-destructive'
                : 'font-serif text-2xl'
          }
        >
          {value}
        </div>
      </CardContent>
    </Card>
  );
}
