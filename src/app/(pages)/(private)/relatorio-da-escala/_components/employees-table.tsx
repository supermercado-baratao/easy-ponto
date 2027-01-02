import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow
} from '@/app/components/ui/shadcn/table'
import { PRINTED_TABLE_CONTAINER } from '@/app/utils/print'
import { getWeekdayLabel } from '@/app/utils/weekday'
import { formatBalance } from '@/app/utils/workload'
import type { TScheduleReportEmployee } from '@/models/schedule-report/utils'

const COUNTS = [
  { key: 'cycleRests', label: 'Do ciclo' },
  { key: 'movedRests', label: 'Movidas' },
  { key: 'postponedRests', label: 'Adiadas' },
  { key: 'advancedRests', label: 'Adiantadas' },
  { key: 'unmovedRests', label: 'Sem destino' }
] as const satisfies { key: keyof TScheduleReportEmployee; label: string }[]

export const EmployeesTable = ({
  employees,
  labelledBy
}: {
  employees: TScheduleReportEmployee[]
  labelledBy: string
}) => (
  <Table
    stacked="wide"
    aria-labelledby={labelledBy}
    containerProps={PRINTED_TABLE_CONTAINER}
  >
    <TableHeader>
      <TableRow>
        <TableHead>Nome</TableHead>
        <TableHead>Grupos</TableHead>
        <TableHead>Escalas</TableHead>
        <TableHead>Folga do ciclo</TableHead>
        {COUNTS.map(({ key, label }) => (
          <TableHead key={key} className="text-right">
            {label}
          </TableHead>
        ))}
        <TableHead className="text-right">Saldo de horas</TableHead>
      </TableRow>
    </TableHeader>
    <TableBody>
      {employees.map((employee) => (
        <TableRow key={employee.userId}>
          <TableHead scope="row" className="font-normal whitespace-normal">
            {employee.name}
          </TableHead>
          <TableCell label="Grupos" className="whitespace-normal">
            {employee.groupNames.join(', ') || '—'}
          </TableCell>
          <TableCell label="Escalas" className="whitespace-normal">
            {employee.shiftPatternNames.join(', ')}
          </TableCell>
          <TableCell label="Folga do ciclo" className="whitespace-normal">
            {employee.cycleRestWeekdays
              .map((weekday) => getWeekdayLabel(weekday))
              .join(', ') || '—'}
          </TableCell>
          {COUNTS.map(({ key, label }) => (
            <TableCell
              key={key}
              label={label}
              className="text-right tabular-nums"
            >
              {employee[key]}
            </TableCell>
          ))}
          <TableCell
            label="Saldo de horas"
            className="text-right font-mono tabular-nums"
          >
            {formatBalance(employee.balance)}
          </TableCell>
        </TableRow>
      ))}
    </TableBody>
  </Table>
)
