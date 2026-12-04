import { cn } from 'cn'
import Link from 'next/link'

import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow
} from '@/app/components/ui/shadcn/table'
import type { TBreakSlot } from '@/models/break-map/types'
import { MINUTES_PER_DAY } from '@/models/shift-pattern/utils'

import { CycleTime } from './cycle-time'

const SOURCES = [
  { key: 'scheduled', label: 'Pela escala' },
  { key: 'punched', label: 'Pelas batidas' }
] as const

export const SlotsTable = ({
  slots,
  selectedStart,
  getSlotHref
}: {
  slots: TBreakSlot[]
  selectedStart: number | null
  getSlotHref: (start: number) => string
}) => (
  <section
    aria-labelledby="slots-title"
    className="@container flex flex-col gap-2"
  >
    <h2 id="slots-title" className="text-base font-medium">
      Em intervalo a cada meia hora
    </h2>
    <p className="text-sm text-muted-foreground">
      Conta quem está em intervalo em algum momento de cada meia hora. Escolha
      um número para ver quem são.
    </p>
    <Table aria-labelledby="slots-title">
      <TableHeader>
        <TableRow>
          <TableHead>
            <span className="sr-only">Origem</span>
          </TableHead>
          {slots.map(({ start }) => (
            <TableHead
              key={start}
              className="text-center font-mono font-normal tabular-nums"
            >
              <CycleTime minutes={start} />
            </TableHead>
          ))}
        </TableRow>
      </TableHeader>
      <TableBody>
        {SOURCES.map(({ key, label }) => (
          <TableRow key={key}>
            <TableHead scope="row" className="font-normal whitespace-nowrap">
              {label}
            </TableHead>
            {slots.map((slot) => {
              const count = slot[key].length
              const selected = slot.start % MINUTES_PER_DAY === selectedStart
              return (
                <TableCell
                  key={slot.start}
                  className={cn(
                    'text-center font-mono tabular-nums',
                    selected && 'bg-muted'
                  )}
                >
                  {count === 0 ? (
                    <span className="text-muted-foreground">0</span>
                  ) : (
                    <Link
                      href={getSlotHref(slot.start)}
                      aria-current={selected ? 'true' : undefined}
                      className="font-medium underline underline-offset-4"
                    >
                      {count}
                      <span className="sr-only">
                        {` ${label.toLowerCase()} às `}
                      </span>
                      <span className="sr-only">
                        <CycleTime minutes={slot.start} />
                      </span>
                    </Link>
                  )}
                </TableCell>
              )
            })}
          </TableRow>
        ))}
      </TableBody>
    </Table>
  </section>
)
