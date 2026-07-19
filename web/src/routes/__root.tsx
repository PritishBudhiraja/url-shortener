import type { QueryClient } from '@tanstack/react-query';
import { createRootRouteWithContext, Link, Outlet } from '@tanstack/react-router';
import { Component, type ErrorInfo, type ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { Toaster } from '@/components/ui/toaster';
import { UserSwitcher } from '@/components/user-switcher';
import { cn } from '@/lib/utils';

interface RouterContext {
  queryClient: QueryClient;
}

const NAV = [
  { to: '/', label: 'Home' },
  { to: '/dashboard', label: 'Dashboard' },
  { to: '/leaderboard', label: 'Leaderboard' },
  { to: '/analytics', label: 'Analytics' },
  { to: '/live', label: 'Live' },
] as const;

export const Route = createRootRouteWithContext<RouterContext>()({
  component: RootLayout,
});

function RootLayout(): React.ReactElement {
  return (
    <AppErrorBoundary>
      <div className="min-h-screen bg-background">
        <header className="sticky top-0 z-50 border-b border-border bg-background/95 backdrop-blur-sm">
          <div className="mx-auto flex h-14 max-w-6xl items-center gap-6 px-4 sm:px-6">
            <Link to="/" className="brand-mark shrink-0 no-underline hover:opacity-90">
              URLShort
            </Link>

            <nav className="hidden items-center gap-1 md:flex">
              {NAV.map((item) => (
                <NavLink key={item.to} to={item.to}>
                  {item.label}
                </NavLink>
              ))}
            </nav>

            <UserSwitcher className="ml-auto" />
          </div>

          <nav className="mx-auto flex max-w-6xl gap-2 overflow-x-auto px-4 pb-3 md:hidden">
            {NAV.map((item) => (
              <MobileNavLink key={item.to} to={item.to}>
                {item.label}
              </MobileNavLink>
            ))}
          </nav>
        </header>

        <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6 sm:py-10">
          <div className="page-enter">
            <Outlet />
          </div>
        </main>

        <footer className="border-t border-border py-8">
          <p className="text-center text-xs text-muted-foreground">
            Redis-powered URL shortener · analytics · live notifications
          </p>
        </footer>
        <Toaster />
      </div>
    </AppErrorBoundary>
  );
}

function NavLink({
  to,
  children,
}: {
  readonly to: string;
  readonly children: ReactNode;
}): React.ReactElement {
  return (
    <Link
      to={to}
      className="rounded-sm px-3 py-1.5 text-[13px] font-medium text-muted-foreground no-underline transition-colors hover:text-foreground"
      activeProps={{
        className: 'bg-muted text-foreground',
      }}
    >
      {children}
    </Link>
  );
}

function MobileNavLink({
  to,
  children,
}: {
  readonly to: string;
  readonly children: ReactNode;
}): React.ReactElement {
  return (
    <Link
      to={to}
      className={cn(
        'shrink-0 rounded-full border border-border px-3 py-1 text-xs font-medium text-muted-foreground no-underline',
      )}
      activeProps={{
        className: 'border-primary/30 bg-primary/10 text-primary',
      }}
    >
      {children}
    </Link>
  );
}

class AppErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  constructor(props: { children: ReactNode }) {
    super(props);
    this.state = { error: null };
  }

  static getDerivedStateFromError(error: Error): { error: Error } {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error(error, info);
  }

  render(): ReactNode {
    if (this.state.error) {
      return (
        <div className="mx-auto max-w-lg px-4 py-16">
          <div className="surface p-8 text-center">
            <h1 className="font-serif text-2xl text-destructive">Something went wrong</h1>
            <p className="mt-3 text-muted-foreground">{this.state.error.message}</p>
            <Button className="mt-6" onClick={() => this.setState({ error: null })}>
              Try again
            </Button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
