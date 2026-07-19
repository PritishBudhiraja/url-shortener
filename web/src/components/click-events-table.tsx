import { Link } from '@tanstack/react-router';
import type { ColumnDef } from '@tanstack/react-table';
import { DataTable } from '@/components/data-table';
import { formatRelativeTime } from '@/lib/utils';
import type { ClickEvent } from '@/types';

const columns: ColumnDef<ClickEvent>[] = [
  {
    accessorKey: 'timestamp',
    header: 'Time',
    cell: ({ row }) => formatRelativeTime(row.original.timestamp),
  },
  {
    accessorKey: 'code',
    header: 'Code',
    cell: ({ row }) => (
      <Link to="/urls/$code" params={{ code: row.original.code }} className="hover:underline">
        {row.original.code}
      </Link>
    ),
  },
  { accessorKey: 'ipHash', header: 'IP hash' },
  {
    accessorKey: 'userAgent',
    header: 'User agent',
    cell: ({ row }) => <span className="max-w-xs truncate block">{row.original.userAgent}</span>,
  },
];

interface ClickEventsTableProps {
  readonly events: ClickEvent[];
  readonly isLoading?: boolean;
}

export function ClickEventsTable({ events, isLoading }: ClickEventsTableProps): React.ReactElement {
  return (
    <DataTable
      columns={columns}
      data={events}
      isLoading={isLoading}
      emptyMessage="No click events in the stream."
    />
  );
}
