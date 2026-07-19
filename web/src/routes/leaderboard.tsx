import { useQuery } from '@tanstack/react-query';
import { createFileRoute } from '@tanstack/react-router';
import { useState } from 'react';
import { leaderboardByScoreQueryOptions, leaderboardQueryOptions } from '@/api/analytics';
import { LeaderboardTable } from '@/components/leaderboard-table';
import { PageHeader } from '@/components/page-header';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

export const Route = createFileRoute('/leaderboard')({
  component: LeaderboardPage,
});

function LeaderboardPage(): React.ReactElement {
  const [limit, setLimit] = useState(10);
  const [minScore, setMinScore] = useState(10);
  const [scoreFilterEnabled, setScoreFilterEnabled] = useState(false);

  const topQuery = useQuery(leaderboardQueryOptions(limit));
  const scoreQuery = useQuery({
    ...leaderboardByScoreQueryOptions(minScore),
    enabled: scoreFilterEnabled,
  });

  return (
    <div className="space-y-10">
      <PageHeader
        eyebrow="Rankings"
        title="Leaderboard"
        description="Top URLs ranked by click count, with optional minimum score filtering."
      />

      <Card>
        <CardHeader>
          <CardTitle>Top URLs</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex flex-wrap items-end gap-3">
            <div className="space-y-2">
              <Label htmlFor="limit">Limit</Label>
              <Input
                id="limit"
                type="number"
                min={1}
                max={100}
                value={limit}
                onChange={(event) => setLimit(Number(event.target.value))}
                className="w-28"
              />
            </div>
            <Button onClick={() => void topQuery.refetch()}>Refresh</Button>
          </div>
          <LeaderboardTable entries={topQuery.data?.entries ?? []} isLoading={topQuery.isLoading} />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Filter by minimum score</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex flex-wrap items-end gap-3">
            <div className="space-y-2">
              <Label htmlFor="min-score">Min clicks</Label>
              <Input
                id="min-score"
                type="number"
                min={0}
                value={minScore}
                onChange={(event) => setMinScore(Number(event.target.value))}
                className="w-28"
              />
            </div>
            <Button variant="secondary" onClick={() => setScoreFilterEnabled(true)}>
              Apply filter
            </Button>
          </div>
          {scoreFilterEnabled ? (
            <div className="surface-muted space-y-3 p-4">
              <p className="text-sm text-muted-foreground">
                {scoreQuery.data?.count ?? 0} URLs with at least {minScore} clicks
              </p>
              <div className="flex flex-wrap gap-2">
                {(scoreQuery.data?.codes ?? []).map((code) => (
                  <Badge key={code} variant="outline" className="font-mono">
                    {code}
                  </Badge>
                ))}
              </div>
            </div>
          ) : null}
        </CardContent>
      </Card>
    </div>
  );
}
