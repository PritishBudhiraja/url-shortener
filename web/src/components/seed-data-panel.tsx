import { useQuery, useQueryClient } from '@tanstack/react-query';
import { clearDemoData, seedDemoData, seedStatusQueryOptions } from '@/api/ops';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { useMutationWithToast } from '@/hooks/use-mutation-with-toast';
import { toast } from '@/hooks/use-toast';
import { confirmClearDemoData } from '@/lib/confirm';

export function SeedDataPanel(): React.ReactElement {
  const queryClient = useQueryClient();
  const { data, isLoading } = useQuery(seedStatusQueryOptions());

  const seedMutation = useMutationWithToast({
    mutationFn: seedDemoData,
    onSuccess: (result) => {
      toast({
        title: 'Demo data seeded',
        description: `${result.urls} URLs, ${result.clicks} clicks across ${result.users} users`,
      });
      void queryClient.invalidateQueries();
    },
  });

  const clearMutation = useMutationWithToast({
    mutationFn: clearDemoData,
    onSuccess: () => {
      toast({ title: 'Demo data cleared' });
      void queryClient.invalidateQueries();
    },
  });

  const statusLabel = !data?.seeded ? 'Empty' : data.urlCount > 0 ? 'Seeded' : 'Mixed';

  return (
    <Card className="h-fit">
      <CardHeader>
        <CardTitle>Demo data</CardTitle>
        <CardDescription>
          Prefill sample URLs, users, clicks, and analytics so you can explore the UI instantly.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {isLoading ? (
          <Skeleton className="h-16 w-full" />
        ) : (
          <div className="surface-muted p-4">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-sm font-medium">Status</span>
              <Badge variant={data?.seeded ? 'success' : 'secondary'}>{statusLabel}</Badge>
            </div>
            <p className="mt-2 text-sm text-muted-foreground">
              {data?.urlCount ? `${data.urlCount} demo URLs in Redis` : 'No demo data loaded yet'}
            </p>
          </div>
        )}

        <div className="flex flex-col gap-2">
          <Button
            onClick={() => seedMutation.mutate(undefined)}
            disabled={seedMutation.isPending || clearMutation.isPending}
            className="w-full"
          >
            Seed demo data
          </Button>
          <Button
            variant="outline"
            onClick={() => {
              if (confirmClearDemoData()) {
                clearMutation.mutate(undefined);
              }
            }}
            disabled={!data?.seeded || seedMutation.isPending || clearMutation.isPending}
            className="w-full text-destructive hover:text-destructive"
          >
            Clear demo data
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
