import { TriangleAlert } from 'lucide-react'

import { dayjs } from '@/infra/dayjs'
import type { TRotationMonth } from '@/models/shift-assignment/types'
import { getStageLabel } from '@/models/shift-pattern/utils'

import { SwapStagesSheet } from './swap-stages-sheet/swap-stages-sheet'

const formatMonth = (month: string): string =>
  dayjs(month).format('MMMM [de] YYYY')

// Who is in each stage this month and the next, with a warning that never blocks for a stage left without
// anyone (#300)
export const RotationSection = ({
  shiftPatternId,
  shiftPatternName,
  months,
  canEdit
}: {
  shiftPatternId: string
  shiftPatternName: string
  months: TRotationMonth[]
  canEdit: boolean
}) => {
  const titleId = `rotation-${shiftPatternId}-title`
  const visible = months.filter(({ stages }) => stages.length > 0)
  if (visible.length === 0) return null
  const [current] = visible
  const members = current.stages.flatMap(({ stage, members }) =>
    members.map((member) => ({
      ...member,
      label: `${member.name} (etapa ${getStageLabel(stage)})`
    }))
  )
  const nextMonth = dayjs(current.month).add(1, 'month').format('YYYY-MM-DD')

  return (
    <section aria-labelledby={titleId} className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 id={titleId} className="text-sm font-medium">
          Revezamento mensal
        </h3>
        {canEdit && members.length > 1 && (
          <SwapStagesSheet
            shiftPatternId={shiftPatternId}
            shiftPatternName={shiftPatternName}
            members={members}
            nextMonth={nextMonth}
          />
        )}
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        {visible.map(({ month, stages }) => (
          <div key={month} className="flex flex-col gap-1 text-sm">
            <span className="font-medium first-letter:uppercase">
              {formatMonth(month)}
            </span>
            <ul className="flex flex-col gap-1">
              {stages.map(({ stage, members }) => (
                <li key={stage}>
                  <span className="font-medium">{`Etapa ${getStageLabel(stage)}: `}</span>
                  {members.length > 0 ? (
                    <span className="text-muted-foreground">
                      {members.map(({ name }) => name).join(', ')}
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 text-amber-700 dark:text-amber-400">
                      <TriangleAlert
                        aria-hidden="true"
                        className="size-4 shrink-0"
                      />
                      Sem ninguém nesta etapa
                    </span>
                  )}
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </section>
  )
}
