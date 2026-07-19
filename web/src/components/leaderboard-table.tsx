import { Link } from '@tanstack/react-router';
import type { ColumnDef } from '@tanstack/react-table';
import { DataTable } from '@/components/data-table';

interface LeaderboardTableProps {
  readonly entries: Array<{ rank: number; code: string; clickCount: number }>;
  readonly isLoading?: boolean;
}

const leaderboardColumns: ColumnDef<LeaderboardTableProps['entries'][number]>[] = [
  { accessorKey: 'rank', header: 'Rank' },
  {
    accessorKey: 'code',
    header: 'Code',
    cell: ({ row }) => (
      <Link
        to="/urls/$code"
        params={{ code: row.original.code }}
        className="font-medium hover:underline"
      >
        {row.original.code}
      </Link>
    ),
  },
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
