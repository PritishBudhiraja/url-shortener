import { Link } from '@tanstack/react-router';
import type { ColumnDef } from '@tanstack/react-table';

type ShortCodeRow = {
  code: string;
};

export function shortCodeLinkColumn<T extends ShortCodeRow>(options?: {
  className?: string;
}): ColumnDef<T> {
  return {
    accessorKey: 'code',
    header: 'Code',
    cell: ({ row }) => (
      <Link
        to="/urls/$code"
        params={{ code: row.original.code }}
        className={options?.className ?? 'font-medium hover:underline'}
      >
        {row.original.code}
      </Link>
    ),
  };
}
