import { Link } from '@tanstack/react-router';
import { Copy, ExternalLink } from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { useCopyToClipboard } from '@/hooks/use-copy-to-clipboard';
import { cn, formatNumber, formatRelativeTime } from '@/lib/utils';
import type { CreateUrlResult, UrlRecord } from '@/types';

interface UrlCardProps {
  readonly url: UrlRecord | CreateUrlResult;
  readonly showActions?: boolean;
  readonly onDelete?: (code: string) => void;
}

function getShortUrl(code: string): string {
  return `${window.location.origin}/api/${code}`;
}

function getTtlLabel(ttlSeconds: number | undefined): string | null {
  if (ttlSeconds === undefined) return null;
  if (ttlSeconds === -2) return 'Deleted';
  if (ttlSeconds === -1) return 'No expiry';
  if (ttlSeconds <= 0) return 'Expired';
  return `${formatNumber(ttlSeconds)}s left`;
}

export function UrlCard({ url, showActions = true, onDelete }: UrlCardProps): React.ReactElement {
  const { copied, copy } = useCopyToClipboard();
  const shortUrl = getShortUrl(url.code);
  const ttlSeconds = 'ttlSeconds' in url ? url.ttlSeconds : url.expiresInSeconds;
  const ttlLabel = getTtlLabel(ttlSeconds);

  return (
    <Card>
      <CardHeader className="space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <CardTitle className="font-mono text-base text-primary">{url.code}</CardTitle>
          {url.meta.isPrivate ? <Badge variant="secondary">Private</Badge> : null}
          {ttlLabel ? (
            <Badge variant={ttlLabel === 'Expired' ? 'destructive' : 'outline'}>{ttlLabel}</Badge>
          ) : null}
        </div>
        <CardDescription className="break-all">{url.originalUrl}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-5">
        <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
          <span>{formatNumber(url.meta.clickCount)} clicks</span>
          <span>{url.meta.ownerId}</span>
          <span>{formatRelativeTime(url.meta.createdAt)}</span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="min-w-[240px] flex-1 rounded-xl border border-border bg-input px-3 py-2.5 font-mono text-sm break-all">
            {shortUrl}
          </div>
          <Button
            variant="outline"
            size="icon"
            aria-label="Copy short URL"
            onClick={() => void copy(shortUrl)}
            className={cn(copied && 'border-success/40 text-success')}
          >
            <Copy className="h-4 w-4" />
          </Button>
          <Button variant="outline" size="icon" aria-label="Open short URL" asChild>
            <a href={shortUrl} target="_blank" rel="noreferrer">
              <ExternalLink className="h-4 w-4" />
            </a>
          </Button>
          {showActions ? (
            <Button variant="secondary" asChild>
              <Link to="/urls/$code" params={{ code: url.code }}>
                Details
              </Link>
            </Button>
          ) : null}
          {onDelete ? (
            <Button variant="destructive" onClick={() => onDelete(url.code)}>
              Delete
            </Button>
          ) : null}
        </div>

        <div className="surface-muted flex items-center gap-4 p-4">
          <div className="rounded-md bg-white p-2">
            <QRCodeSVG value={shortUrl} size={88} />
          </div>
          <p className="text-sm text-muted-foreground">
            Scan or share this code to test the redirect flow instantly.
          </p>
        </div>
      </CardContent>
    </Card>
  );
}
