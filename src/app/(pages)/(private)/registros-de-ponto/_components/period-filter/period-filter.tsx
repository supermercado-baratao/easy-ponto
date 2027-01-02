import { cn } from 'cn'
import Form from 'next/form'

import { FieldInput } from '@/app/components/ui/custom/field-input/field-input'
import { FilterButton } from '@/app/components/ui/custom/filter-button'
import { PendingLink } from '@/app/components/ui/custom/pending-link'
import { buttonVariants } from '@/app/components/ui/shadcn/button'
import { Label } from '@/app/components/ui/shadcn/label'
import { getPunchRecordsHref } from '@/app/utils/punch-record'
import { wallClockNow } from '@/infra/dayjs'
import type { TPunchRecordPeriod } from '@/models/punch-record/types'

const DATE_FORMAT = 'YYYY-MM-DD'

const getShortcuts = (): { label: string; period: TPunchRecordPeriod }[] => {
  const now = wallClockNow()
  const previous = now.subtract(1, 'month')
  return [
    {
      label: 'Este mês',
      period: {
        initialDate: now.startOf('month').format(DATE_FORMAT),
        finalDate: now.endOf('month').format(DATE_FORMAT)
      }
    },
    {
      label: 'Mês passado',
      period: {
        initialDate: previous.startOf('month').format(DATE_FORMAT),
        finalDate: previous.endOf('month').format(DATE_FORMAT)
      }
    }
  ]
}

export const PeriodFilter = ({
  userId,
  period
}: {
  userId: string
  period: TPunchRecordPeriod
}) => (
  <div className="flex flex-wrap items-end gap-x-4 gap-y-3">
    {/* The key resets the uncontrolled inputs when the period changes through a link or the history */}
    <Form
      key={`${period.initialDate}|${period.finalDate}`}
      action="/registros-de-ponto"
      role="search"
      aria-label="Período"
      className="flex flex-wrap items-end gap-4"
    >
      <input type="hidden" name="funcionario" value={userId} />
      <div className="grid gap-2">
        <Label htmlFor="inicio">Início</Label>
        <FieldInput
          id="inicio"
          name="inicio"
          type="date"
          required
          defaultValue={period.initialDate}
          className="w-36"
        />
      </div>
      <div className="grid gap-2">
        <Label htmlFor="fim">Fim</Label>
        <FieldInput
          id="fim"
          name="fim"
          type="date"
          required
          defaultValue={period.finalDate}
          className="w-36"
        />
      </div>
      <FilterButton />
    </Form>
    <nav aria-label="Atalhos de período" className="flex gap-2">
      {getShortcuts().map(({ label, period: shortcut }) => (
        <PendingLink
          key={label}
          href={getPunchRecordsHref({ userId, ...shortcut })}
          aria-current={
            shortcut.initialDate === period.initialDate &&
            shortcut.finalDate === period.finalDate
              ? 'page'
              : undefined
          }
          className={cn(
            buttonVariants({ variant: 'ghost' }),
            'aria-[current]:bg-muted'
          )}
        >
          {label}
        </PendingLink>
      ))}
    </nav>
  </div>
)
