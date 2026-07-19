import type { ColumnDef } from '@tanstack/react-table';
import { DataTable } from '@/components/data-table';
import { shortCodeLinkColumn } from '@/lib/table-columns';

interface LeaderboardTableProps {
  readonly entries: Array<{ rank: number; code: string; clickCount: number }>;
  readonly isLoading?: boolean;
}

const leaderboardColumns: ColumnDef<LeaderboardTableProps['entries'][number]>[] = [
  { accessorKey: 'rank', header: 'Rank' },
  shortCodeLinkColumn<LeaderboardTableProps['entries'][number]>(),
  { accessorKey: 'clickCount', header: 'Clicks' },
];

export function LeaderboardTable({
  entries,
  isLoading,
}: LeaderboardTableProps): React.ReactElement {
  return (
    <DataTable
      columns={leaderboardColumns}
      data={entries}
      isLoading={isLoading}
      emptyMessage="No leaderboard entries yet."
    />
  );
}
