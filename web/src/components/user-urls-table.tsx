import { Link } from '@tanstack/react-router';
import type { ColumnDef } from '@tanstack/react-table';
import { DataTable } from '@/components/data-table';
import { Button } from '@/components/ui/button';

interface UserUrlRow {
  code: string;
}

const columns = (onDelete?: (code: string) => void): ColumnDef<UserUrlRow>[] => [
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
  {
    id: 'actions',
    header: 'Actions',
    cell: ({ row }) =>
      onDelete ? (
        <Button variant="destructive" size="sm" onClick={() => onDelete(row.original.code)}>
          Delete
        </Button>
      ) : null,
  },
];

interface UserUrlsTableProps {
  readonly codes: string[];
  readonly isLoading?: boolean;
  readonly onDelete?: (code: string) => void;
}

export function UserUrlsTable({
  codes,
  isLoading,
  onDelete,
}: UserUrlsTableProps): React.ReactElement {
  const rows = codes.map((code) => ({ code }));
  return (
    <DataTable
      columns={columns(onDelete)}
      data={rows}
      isLoading={isLoading}
      emptyMessage="No URLs found for this user."
    />
  );
}
