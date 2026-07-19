import type { ColumnDef } from '@tanstack/react-table';
import { DataTable } from '@/components/data-table';
import { formatRelativeTime } from '@/lib/utils';
import type { VisitRecord } from '@/types';

const columns: ColumnDef<VisitRecord>[] = [
  {
    accessorKey: 'timestamp',
    header: 'Time',
    cell: ({ row }) => formatRelativeTime(row.original.timestamp),
  },
  { accessorKey: 'ipHash', header: 'IP hash' },
  {
    accessorKey: 'userAgent',
    header: 'User agent',
    cell: ({ row }) => <span className="max-w-xs truncate block">{row.original.userAgent}</span>,
  },
  {
    accessorKey: 'referrer',
    header: 'Referrer',
    cell: ({ row }) => row.original.referrer || '—',
  },
];

interface VisitsTableProps {
  readonly visits: VisitRecord[];
  readonly isLoading?: boolean;
}

export function VisitsTable({ visits, isLoading }: VisitsTableProps): React.ReactElement {
  return (
    <DataTable
      columns={columns}
      data={visits}
      isLoading={isLoading}
      emptyMessage="No visits yet."
    />
  );
}
