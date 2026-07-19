import { useQuery } from '@tanstack/react-query';
import { createFileRoute } from '@tanstack/react-router';
import { useState } from 'react';
import { Bar, BarChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import {
  clickEventsQueryOptions,
  dailyClicksQueryOptions,
  fetchClickStreamCount,
  geoNearbyQueryOptions,
} from '@/api/analytics';
import { ClickEventsTable } from '@/components/click-events-table';
import { PageHeader } from '@/components/page-header';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { formatNumber } from '@/lib/utils';

export const Route = createFileRoute('/analytics')({
  loader: async () => {
    const count = await fetchClickStreamCount();
    return count;
  },
  component: AnalyticsPage,
});

function AnalyticsPage(): React.ReactElement {
  const loaderData = Route.useLoaderData();
  const clicksQuery = useQuery(clickEventsQueryOptions(20));
  const dailyQuery = useQuery(dailyClicksQueryOptions());
  const [latitude, setLatitude] = useState('40.7128');
  const [longitude, setLongitude] = useState('-74.0060');
  const [geoEnabled, setGeoEnabled] = useState(false);

  const geoQuery = useQuery({
    ...geoNearbyQueryOptions(Number(latitude), Number(longitude), 100),
    enabled: geoEnabled,
  });

  const chartData = [
    { name: dailyQuery.data?.date ?? 'Today', clicks: dailyQuery.data?.activeSlots ?? 0 },
  ];

  return (
    <div className="space-y-10">
      <PageHeader
        eyebrow={`${formatNumber(loaderData.length)} stream events`}
        title="Analytics"
        description="Daily activity, nearby URLs, and the latest click events from the Redis stream."
      />

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Daily clicks</CardTitle>
          </CardHeader>
          <CardContent className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData}>
                <XAxis
                  dataKey="name"
                  stroke="hsl(var(--muted-foreground))"
                  tick={{ fill: 'hsl(var(--muted-foreground))', fontSize: 12 }}
                />
                <YAxis
                  allowDecimals={false}
                  stroke="hsl(var(--muted-foreground))"
                  tick={{ fill: 'hsl(var(--muted-foreground))', fontSize: 12 }}
                />
                <Tooltip
                  contentStyle={{
                    background: 'hsl(var(--card))',
                    border: '1px solid hsl(var(--border))',
                    borderRadius: '0.5rem',
                    color: 'hsl(var(--foreground))',
                    fontSize: '13px',
                  }}
                />
                <Bar dataKey="clicks" fill="hsl(var(--primary))" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Nearby URLs</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="lat">Latitude</Label>
                <Input
                  id="lat"
                  value={latitude}
                  onChange={(event) => setLatitude(event.target.value)}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="lng">Longitude</Label>
                <Input
                  id="lng"
                  value={longitude}
                  onChange={(event) => setLongitude(event.target.value)}
                />
              </div>
            </div>
            <Button onClick={() => setGeoEnabled(true)}>Search nearby</Button>
            {geoEnabled ? (
              <div className="space-y-2">
                {(geoQuery.data?.entries ?? []).map((entry) => (
                  <div key={entry.code} className="surface-muted p-4 text-sm">
                    <Badge variant="outline" className="font-mono">
                      {entry.code}
                    </Badge>
                    <div className="mt-2 text-muted-foreground">
                      {entry.distanceKm.toFixed(1)} km away · {entry.latitude.toFixed(4)},{' '}
                      {entry.longitude.toFixed(4)}
                    </div>
                  </div>
                ))}
              </div>
            ) : null}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Recent click events</CardTitle>
        </CardHeader>
        <CardContent>
          <ClickEventsTable
            events={clicksQuery.data?.events ?? []}
            isLoading={clicksQuery.isLoading}
          />
        </CardContent>
      </Card>
    </div>
  );
}
