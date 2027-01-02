import { Button } from '@/app/components/ui/shadcn/button'
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger
} from '@/app/components/ui/shadcn/sheet'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow
} from '@/app/components/ui/shadcn/table'
import {
  getAuditActionLabel,
  getEntityTypeLabel
} from '@/app/utils/audit-event'

import type { TActivityRow } from './types'

const ValueLines = ({ lines }: { lines: string[] }) => (
  <ul className="flex flex-col gap-1">
    {lines.map((line, index) => (
      // The lines of a value may repeat, so their position is their key
      <li key={index}>{line}</li>
    ))}
  </ul>
)

export const ActivityDetailSheet = ({ row }: { row: TActivityRow }) => {
  const hasBefore = row.changes.some(({ before }) => before !== null)
  const hasAfter = row.changes.some(({ after }) => after !== null)

  return (
    <Sheet>
      <SheetTrigger render={<Button variant="outline" size="sm" />}>
        Detalhes<span className="sr-only"> de {row.summary}</span>
      </SheetTrigger>
      <SheetContent className="data-[side=right]:w-full data-[side=right]:sm:max-w-2xl">
        <SheetHeader>
          <SheetTitle>
            {getAuditActionLabel(row.action)} ·{' '}
            {getEntityTypeLabel(row.entityType)}
          </SheetTitle>
          <SheetDescription>
            {row.summary}. Por {row.actorName} em {row.createdAt}
            {row.imported && ', pela importação do relatório'}.
          </SheetDescription>
        </SheetHeader>
        <div className="overflow-y-auto px-4 pb-4">
          {row.changes.length > 0 ? (
            <Table stacked="narrow" aria-label="Campos">
              <TableHeader>
                <TableRow>
                  <TableHead>Campo</TableHead>
                  {hasBefore && <TableHead>Antes</TableHead>}
                  {hasAfter && <TableHead>Depois</TableHead>}
                </TableRow>
              </TableHeader>
              <TableBody>
                {row.changes.map(({ key, label, before, after }) => (
                  <TableRow key={key}>
                    <TableHead
                      scope="row"
                      className="h-auto align-top font-normal whitespace-normal"
                    >
                      {label}
                    </TableHead>
                    {hasBefore && (
                      <TableCell
                        label="Antes"
                        className="align-top whitespace-normal"
                      >
                        {before && <ValueLines lines={before} />}
                      </TableCell>
                    )}
                    {hasAfter && (
                      <TableCell
                        label="Depois"
                        className="align-top whitespace-normal"
                      >
                        {after && <ValueLines lines={after} />}
                      </TableCell>
                    )}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          ) : (
            <p className="text-sm text-muted-foreground">
              Nenhum campo foi registrado.
            </p>
          )}
        </div>
      </SheetContent>
    </Sheet>
  )
}
