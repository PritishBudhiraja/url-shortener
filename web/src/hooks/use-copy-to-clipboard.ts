import { useCallback, useState } from 'react';
import { toast } from '@/hooks/use-toast';
import { copyToClipboard } from '@/lib/utils';

export function useCopyToClipboard(): {
  copied: boolean;
  copy: (text: string) => Promise<void>;
} {
  const [copied, setCopied] = useState(false);

  const copy = useCallback(async (text: string) => {
    try {
      await copyToClipboard(text);
      setCopied(true);
      toast({ title: 'Copied', description: 'Link copied to clipboard' });
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      toast({
        variant: 'destructive',
        title: 'Copy failed',
        description: 'Could not copy to clipboard',
      });
    }
  }, []);

  return { copied, copy };
}
