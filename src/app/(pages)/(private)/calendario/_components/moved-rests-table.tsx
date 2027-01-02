import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow
} from '@/app/components/ui/shadcn/table'
import { PRINTED_TABLE_CONTAINER } from '@/app/utils/print'
import { MOVE_REASON_LABELS } from '@/app/utils/rest-rule'
import type { TCalendarMovedRest } from '@/models/workload-calendar/types'

import { formatDate } from './year-utils'

const getMoveStatus = ({ date, target }: TCalendarMovedRest): string => {
  if (target === null) return 'Sem destino'
  return target > date ? 'Adiada' : 'Adiantada'
}

export const MovedRestsTable = ({
  movedRests,
  label
}: {
  movedRests: TCalendarMovedRest[]
  label: string
}) => (
  <Table
    stacked="narrow"
    aria-label={label}
    containerProps={PRINTED_TABLE_CONTAINER}
  >
    <TableHeader>
      <TableRow>
        <TableHead>Folga da escala</TableHead>
        <TableHead>Nova folga</TableHead>
        <TableHead>Situação</TableHead>
        <TableHead>Motivo</TableHead>
        <TableHead>Regra</TableHead>
      </TableRow>
    </TableHeader>
    <TableBody>
      {movedRests.map((rest) => (
        <TableRow key={rest.date}>
          <TableHead scope="row" className="font-normal tabular-nums">
            {formatDate(rest.date)}
          </TableHead>
          <TableCell label="Nova folga" className="tabular-nums">
            {rest.target ? formatDate(rest.target) : '—'}
          </TableCell>
          <TableCell label="Situação">{getMoveStatus(rest)}</TableCell>
          <TableCell label="Motivo">
            {MOVE_REASON_LABELS[rest.reason]}
          </TableCell>
          <TableCell label="Regra">{rest.ruleName}</TableCell>
        </TableRow>
      ))}
    </TableBody>
  </Table>
)
