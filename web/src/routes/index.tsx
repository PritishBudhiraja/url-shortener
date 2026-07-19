import { createFileRoute } from '@tanstack/react-router';
import { useState } from 'react';
import { PageHeader } from '@/components/page-header';
import { SeedDataPanel } from '@/components/seed-data-panel';
import { UrlCard } from '@/components/url-card';
import { UrlForm } from '@/components/url-form';
import type { CreateUrlResult } from '@/types';

export const Route = createFileRoute('/')({
  component: HomePage,
});

function HomePage(): React.ReactElement {
  const [recent, setRecent] = useState<CreateUrlResult[]>([]);

  return (
    <div className="grid gap-10 xl:grid-cols-[1.55fr_1fr]">
      <div className="space-y-10">
        <PageHeader
          eyebrow="Link management"
          title="Short links with analytics built in"
          description="Create URLs, track clicks, explore leaderboards, and watch live events — all backed by Redis."
        />
        <UrlForm
          onCreated={(result) => {
            setRecent((current) =>
              [result, ...current.filter((item) => item.code !== result.code)].slice(0, 5),
            );
          }}
        />
        {recent.length > 0 ? (
          <section className="space-y-4">
            <h2 className="font-serif text-xl">Recently created</h2>
            <div className="grid gap-4">
              {recent.map((url) => (
                <UrlCard key={url.code} url={url} />
              ))}
            </div>
          </section>
        ) : null}
      </div>
      <SeedDataPanel />
    </div>
  );
}
