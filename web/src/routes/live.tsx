import { createFileRoute } from '@tanstack/react-router';
import { createLiveNotificationsUrl } from '@/api/ops';
import { LiveFeed } from '@/components/live-feed';
import { PageHeader } from '@/components/page-header';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useUserId } from '@/hooks/use-user-id';

export const Route = createFileRoute('/live')({
  component: LivePage,
});

function LivePage(): React.ReactElement {
  const { userId } = useUserId();

  return (
    <div className="space-y-10">
      <PageHeader
        eyebrow="Real-time"
        title="Live feed"
        description="Click notifications over Server-Sent Events — global or scoped to your user."
      />

      <Tabs defaultValue="global">
        <TabsList>
          <TabsTrigger value="global">Global</TabsTrigger>
          <TabsTrigger value="user">User scope</TabsTrigger>
        </TabsList>
        <TabsContent value="global" className="space-y-4">
          <ScopeCard
            title="Global clicks"
            description="All click notifications across the platform."
          />
          <LiveFeed url={createLiveNotificationsUrl('global')} />
        </TabsContent>
        <TabsContent value="user" className="space-y-4">
          <ScopeCard
            title="User-scoped feed"
            description="Uses your stored user id from localStorage for user-scoped notifications."
          />
          <LiveFeed url={createLiveNotificationsUrl('user', { userId })} />
        </TabsContent>
      </Tabs>
    </div>
  );
}

function ScopeCard({
  title,
  description,
}: {
  readonly title: string;
  readonly description: string;
}): React.ReactElement {
  return (
    <Card className="bg-muted/40 shadow-none">
      <CardHeader className="pb-2">
        <CardTitle className="text-base">{title}</CardTitle>
      </CardHeader>
      <CardContent>
        <p className="text-sm text-muted-foreground">{description}</p>
      </CardContent>
    </Card>
  );
}
