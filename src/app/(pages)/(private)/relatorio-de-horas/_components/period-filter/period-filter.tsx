import Form from 'next/form'

import { FieldInput } from '@/app/components/ui/custom/field-input/field-input'
import { FilterButton } from '@/app/components/ui/custom/filter-button'
import { Label } from '@/app/components/ui/shadcn/label'
import type { THoursBankOrder } from '@/models/hours-bank/types'
import type { TPunchRecordPeriod } from '@/models/punch-record/types'

import { ORDER_PARAM } from '../utils'

export const PeriodFilter = ({
  period,
  order
}: {
  period: TPunchRecordPeriod
  order: THoursBankOrder
}) => (
  // The key resets the uncontrolled inputs when the period changes through a link or the history
  <Form
    key={`${period.initialDate}|${period.finalDate}`}
    action="/relatorio-de-horas"
    role="search"
    aria-label="Período"
    className="flex flex-wrap items-end gap-4"
  >
    <input type="hidden" name="ordem" value={ORDER_PARAM[order]} />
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
)
