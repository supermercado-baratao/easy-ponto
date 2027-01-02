import { cn } from 'cn'
import * as React from 'react'

const Table = ({
  className,
  containerProps,
  stacked,
  ...props
}: React.ComponentProps<'table'> & {
  containerProps?: React.ComponentProps<'div'>
  // Where there is no room for the columns, each row is a card with the `label` of its cells: `wide` for a table of
  // many columns, which already lacks the room on a small window (#361)
  stacked?: 'narrow' | 'wide'
}) => (
  <div
    data-slot="table-container"
    data-stacked={stacked}
    {...containerProps}
    className={cn('relative w-full overflow-x-auto', containerProps?.className)}
  >
    <table
      data-slot="table"
      className={cn('w-full caption-bottom text-sm', className)}
      {...props}
    />
  </div>
)

const TableHeader = ({
  className,
  ...props
}: React.ComponentProps<'thead'>) => (
  <thead
    data-slot="table-header"
    className={cn('[&_tr]:border-b', className)}
    {...props}
  />
)

const TableBody = ({ className, ...props }: React.ComponentProps<'tbody'>) => (
  <tbody
    data-slot="table-body"
    className={cn('[&_tr:last-child]:border-0', className)}
    {...props}
  />
)

const TableFooter = ({
  className,
  ...props
}: React.ComponentProps<'tfoot'>) => (
  <tfoot
    data-slot="table-footer"
    className={cn(
      'border-t bg-muted/50 font-medium [&>tr]:last:border-b-0',
      className
    )}
    {...props}
  />
)

const TableRow = ({ className, ...props }: React.ComponentProps<'tr'>) => (
  <tr
    data-slot="table-row"
    className={cn(
      'border-b transition-colors hover:bg-muted/50 has-aria-expanded:bg-muted/50 data-[state=selected]:bg-muted',
      className
    )}
    {...props}
  />
)

const TableHead = ({ className, ...props }: React.ComponentProps<'th'>) => (
  <th
    data-slot="table-head"
    className={cn(
      'h-10 px-2 text-left align-middle font-medium whitespace-nowrap text-foreground has-[[role=checkbox]]:pr-0',
      className
    )}
    {...props}
  />
)

const TableCell = ({
  className,
  label,
  corner,
  ...props
}: React.ComponentProps<'td'> & {
  // The name of the column, shown beside the value while the row is a card
  label?: string
  // The cell of a row's menu or icons goes to the corner of the card
  corner?: boolean
}) => (
  <td
    data-slot="table-cell"
    data-label={label}
    data-corner={corner || undefined}
    className={cn(
      'p-2 align-middle whitespace-nowrap has-[[role=checkbox]]:pr-0',
      className
    )}
    {...props}
  />
)

const TableCaption = ({
  className,
  ...props
}: React.ComponentProps<'caption'>) => (
  <caption
    data-slot="table-caption"
    className={cn('mt-4 text-sm text-muted-foreground', className)}
    {...props}
  />
)

export {
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableFooter,
  TableHead,
  TableHeader,
  TableRow
}
