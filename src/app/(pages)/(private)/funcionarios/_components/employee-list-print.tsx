import { cn } from 'cn'

import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow
} from '@/app/components/ui/shadcn/table'
import { EMPLOYEE_LIST_COLUMNS } from '@/app/utils/employee-list'
import { PRINTED_TABLE_CONTAINER } from '@/app/utils/print'
import type { TEmployeeListRow } from '@/models/employee-list/types'

// The screen table holds the editing menus and leaves out the documents, so the paper gets the
// columns of the spreadsheet instead (#222)
export const EmployeeListPrint = ({ rows }: { rows: TEmployeeListRow[] }) => (
  <Table
    aria-label="Listagem de funcionários"
    className="text-xs"
    containerProps={{
      className: cn('hidden print:block', PRINTED_TABLE_CONTAINER.className)
    }}
  >
    <TableHeader>
      <TableRow>
        {EMPLOYEE_LIST_COLUMNS.map(({ key, label }) => (
          <TableHead key={key} className="h-auto whitespace-normal">
            {label}
          </TableHead>
        ))}
      </TableRow>
    </TableHeader>
    <TableBody>
      {rows.map((row) => (
        <TableRow key={row.id}>
          {EMPLOYEE_LIST_COLUMNS.map(({ key, getValue }) => (
            <TableCell key={key} className="whitespace-normal">
              {getValue(row)}
            </TableCell>
          ))}
        </TableRow>
      ))}
    </TableBody>
  </Table>
)
