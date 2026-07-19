import { useQuery, useQueryClient } from '@tanstack/react-query';
import { createFileRoute } from '@tanstack/react-router';
import { useState } from 'react';
import { deleteUrl, userUrlsQueryOptions } from '@/api';
import { PageHeader } from '@/components/page-header';
import { SeedDataPanel } from '@/components/seed-data-panel';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { UserUrlsTable } from '@/components/user-urls-table';
import { withLockRetry } from '@/hooks/use-mutation-with-toast';
import { toast } from '@/hooks/use-toast';
import { useUserId } from '@/hooks/use-user-id';

export const Route = createFileRoute('/dashboard')({
  component: DashboardPage,
});

function DashboardPage(): React.ReactElement {
  const { userId } = useUserId();
  const [activeOnly, setActiveOnly] = useState(true);
  const queryClient = useQueryClient();
  const { data, isLoading, refetch } = useQuery(userUrlsQueryOptions(userId, activeOnly));

  const handleDelete = async (code: string): Promise<void> => {
    if (!window.confirm(`Delete ${code}?`)) return;
    try {
      await withLockRetry(() => deleteUrl(code));
      toast({ title: 'URL deleted', description: code });
      void refetch();
      void queryClient.invalidateQueries();
    } catch (error) {
      toast({
        variant: 'destructive',
        title: 'Delete failed',
        description: error instanceof Error ? error.message : 'Could not delete URL',
      });
    }
  };

  return (
    <div className="space-y-10">
      <PageHeader
        eyebrow="Dashboard"
        title="Your links"
        description={`Manage URLs owned by ${userId}. Filter active links or remove codes you no longer need.`}
      />

      <div className="grid gap-6 lg:grid-cols-[2fr_1fr]">
        <Card>
          <CardHeader>
            <CardTitle>URL list</CardTitle>
            <CardDescription>
              {data ? `${data.count} URLs` : 'Loading...'}
              {data?.staleCount ? ` · ${data.staleCount} stale hidden` : ''}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="surface-muted flex items-center justify-between p-4">
              <div>
                <Label htmlFor="active-only">Active only</Label>
                <p className="text-sm text-muted-foreground">Hide expired or deleted codes</p>
              </div>
              <Switch id="active-only" checked={activeOnly} onCheckedChange={setActiveOnly} />
            </div>
            <UserUrlsTable
              codes={data?.codes ?? []}
              isLoading={isLoading}
              onDelete={(code) => void handleDelete(code)}
            />
            <Button variant="outline" onClick={() => void refetch()}>
              Refresh
            </Button>
          </CardContent>
        </Card>
        <SeedDataPanel />
      </div>
    </div>
  );
}
