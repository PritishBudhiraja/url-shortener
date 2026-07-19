import { useForm } from '@tanstack/react-form';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Loader2 } from 'lucide-react';
import { createUrl, fetchRateLimitStatus } from '@/api';
import { RateLimitBanner } from '@/components/rate-limit-banner';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { useGeolocation } from '@/hooks/use-geolocation';
import { toast } from '@/hooks/use-toast';
import { useUserId } from '@/hooks/use-user-id';
import { ApiError } from '@/lib/errors';
import { queryKeys } from '@/lib/query-keys';
import { createUrlSchema } from '@/lib/schemas';
import type { CreateUrlResult } from '@/types';

interface UrlFormProps {
  readonly onCreated?: (result: CreateUrlResult) => void;
}

export function UrlForm({ onCreated }: UrlFormProps): React.ReactElement {
  const queryClient = useQueryClient();
  const geolocation = useGeolocation();
  const { userId } = useUserId();

  const mutation = useMutation({
    mutationFn: createUrl,
    onSuccess: (result) => {
      toast({ title: 'URL created', description: `Short code: ${result.code}` });
      void queryClient.invalidateQueries({ queryKey: queryKeys.urls.all });
      void queryClient.invalidateQueries({ queryKey: queryKeys.users.all });
      onCreated?.(result);
    },
    onError: (error) => {
      toast({
        variant: 'destructive',
        title: error instanceof ApiError && error.isRateLimit ? 'Rate limit exceeded' : 'Error',
        description: error instanceof Error ? error.message : 'Failed to create URL',
      });
    },
  });

  const form = useForm({
    defaultValues: {
      url: '',
      isPrivate: false,
      useGeo: false,
      expiresInSeconds: '' as string | number,
    },
    onSubmit: async ({ value }) => {
      const rateLimit = await fetchRateLimitStatus('create');
      if (!rateLimit.allowed) {
        throw new ApiError(429, {
          error: 'rate_limit_exceeded',
          message: 'Too many create requests. Please wait and try again.',
        });
      }

      const expiresInSeconds =
        value.expiresInSeconds === '' ? undefined : Number(value.expiresInSeconds);

      const payload = createUrlSchema.parse({
        url: value.url,
        ownerId: userId,
        isPrivate: value.isPrivate,
        expiresInSeconds,
        latitude: value.useGeo ? geolocation.latitude : undefined,
        longitude: value.useGeo ? geolocation.longitude : undefined,
      });

      await mutation.mutateAsync(payload);
      form.reset();
      geolocation.clearLocation();
    },
  });

  return (
    <Card>
      <CardHeader>
        <CardTitle>Shorten a URL</CardTitle>
        <CardDescription>
          Paste a long link below. Optional expiry, privacy, and geo tagging included.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-5">
        <RateLimitBanner scope="create" />
        <form
          className="space-y-5"
          onSubmit={(event) => {
            event.preventDefault();
            void form.handleSubmit();
          }}
        >
          <form.Field name="url">
            {(field) => (
              <div className="space-y-2">
                <Label htmlFor="url">Destination URL</Label>
                <Input
                  id="url"
                  placeholder="https://example.com/your-long-path"
                  value={field.state.value}
                  onChange={(event) => field.handleChange(event.target.value)}
                  onBlur={field.handleBlur}
                />
                {field.state.meta.errors.length > 0 ? (
                  <p className="text-sm text-destructive">{String(field.state.meta.errors[0])}</p>
                ) : null}
              </div>
            )}
          </form.Field>

          <form.Field name="expiresInSeconds">
            {(field) => (
              <div className="space-y-2">
                <Label htmlFor="expires">Expires in seconds (optional)</Label>
                <Input
                  id="expires"
                  type="number"
                  min={1}
                  placeholder="3600"
                  value={field.state.value}
                  onChange={(event) => field.handleChange(event.target.value)}
                />
              </div>
            )}
          </form.Field>

          <div className="grid gap-3 sm:grid-cols-2">
            <form.Field name="isPrivate">
              {(field) => (
                <TogglePanel
                  id="private"
                  label="Private URL"
                  description="Hide from public listings"
                  checked={field.state.value}
                  onCheckedChange={field.handleChange}
                />
              )}
            </form.Field>

            <form.Field name="useGeo">
              {(field) => (
                <TogglePanel
                  id="geo"
                  label="Attach location"
                  description="Enable nearby URL queries"
                  checked={field.state.value}
                  onCheckedChange={(checked) => {
                    field.handleChange(checked);
                    if (checked) {
                      geolocation.requestLocation();
                    } else {
                      geolocation.clearLocation();
                    }
                  }}
                  footer={
                    field.state.value ? (
                      <p className="mt-3 text-xs text-muted-foreground">
                        {geolocation.loading
                          ? 'Requesting location...'
                          : geolocation.error
                            ? geolocation.error
                            : geolocation.latitude !== undefined &&
                                geolocation.longitude !== undefined
                              ? `${geolocation.latitude.toFixed(4)}, ${geolocation.longitude.toFixed(4)}`
                              : 'Location not available'}
                      </p>
                    ) : null
                  }
                />
              )}
            </form.Field>
          </div>

          <Button type="submit" disabled={mutation.isPending} size="lg" className="w-full">
            {mutation.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
            Create short URL
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}

function TogglePanel({
  id,
  label,
  description,
  checked,
  onCheckedChange,
  footer,
}: {
  readonly id: string;
  readonly label: string;
  readonly description: string;
  readonly checked: boolean;
  readonly onCheckedChange: (checked: boolean) => void;
  readonly footer?: React.ReactNode;
}): React.ReactElement {
  return (
    <div className="surface-muted p-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <Label htmlFor={id}>{label}</Label>
          <p className="mt-1 text-xs text-muted-foreground">{description}</p>
        </div>
        <Switch id={id} checked={checked} onCheckedChange={onCheckedChange} />
      </div>
      {footer}
    </div>
  );
}
