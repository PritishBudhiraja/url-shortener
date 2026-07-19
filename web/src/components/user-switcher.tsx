import { useQueryClient } from '@tanstack/react-query';
import { ChevronDown, RefreshCw, UserRound } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { toast } from '@/hooks/use-toast';
import { useUserId } from '@/hooks/use-user-id';
import { cn } from '@/lib/utils';

const DEMO_USERS = ['demo-alice', 'demo-bob', 'demo-charlie'] as const;

export function UserSwitcher({ className }: { readonly className?: string }): React.ReactElement {
  const queryClient = useQueryClient();
  const { userId, setUserId, regenerateUserId } = useUserId();
  const [draft, setDraft] = useState(userId);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    setDraft(userId);
  }, [userId]);

  const switchUser = (next: string): void => {
    try {
      setUserId(next);
      setDraft(next.trim());
      void queryClient.invalidateQueries();
      toast({ title: 'User switched', description: next.trim() });
      setOpen(false);
    } catch (error) {
      toast({
        variant: 'destructive',
        title: 'Invalid user ID',
        description: error instanceof Error ? error.message : 'Could not switch user',
      });
    }
  };

  return (
    <DropdownMenu open={open} onOpenChange={setOpen}>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          className={cn(
            'inline-flex max-w-[180px] items-center gap-2 rounded-full border border-border bg-muted/50 px-3 py-1.5 text-left text-xs font-medium text-foreground transition-colors hover:bg-muted',
            className,
          )}
        >
          <UserRound className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
          <span className="truncate font-mono">{userId}</span>
          <ChevronDown className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-72 p-3">
        <DropdownMenuLabel>Active user</DropdownMenuLabel>
        <p className="mb-3 px-2 font-mono text-xs text-muted-foreground">{userId}</p>

        <div className="space-y-2 px-2">
          <Label htmlFor="user-id-input" className="text-xs">
            Switch to user ID
          </Label>
          <Input
            id="user-id-input"
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            placeholder="e.g. demo-alice"
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                switchUser(draft);
              }
            }}
          />
          <Button size="sm" className="w-full" onClick={() => switchUser(draft)}>
            Apply
          </Button>
        </div>

        <DropdownMenuSeparator className="my-3" />

        <DropdownMenuItem
          onSelect={(event) => {
            event.preventDefault();
            switchUser(regenerateUserId());
          }}
        >
          <RefreshCw className="h-4 w-4" />
          Generate new user
        </DropdownMenuItem>

        <DropdownMenuSeparator className="my-3" />
        <DropdownMenuLabel>Demo users</DropdownMenuLabel>
        {DEMO_USERS.map((demoUser) => (
          <DropdownMenuItem
            key={demoUser}
            onSelect={(event) => {
              event.preventDefault();
              switchUser(demoUser);
            }}
            className={cn(demoUser === userId && 'bg-muted')}
          >
            <span className="font-mono text-xs">{demoUser}</span>
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
