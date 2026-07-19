import type { ColumnDef } from '@tanstack/react-table';
import { DataTable } from '@/components/data-table';
import { shortCodeLinkColumn } from '@/lib/table-columns';
import { formatRelativeTime } from '@/lib/utils';
import type { ClickEvent } from '@/types';

const columns: ColumnDef<ClickEvent>[] = [
  {
    accessorKey: 'timestamp',
    header: 'Time',
    cell: ({ row }) => formatRelativeTime(row.original.timestamp),
  },
  shortCodeLinkColumn<ClickEvent>({ className: 'hover:underline' }),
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
