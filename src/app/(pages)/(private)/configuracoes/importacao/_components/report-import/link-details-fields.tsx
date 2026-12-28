'use client'

import { DaysOffField } from '@/app/components/blocks/days-off-field'
import { Select } from '@/app/components/ui/custom/form'
import {
  formatDayTimes,
  formatFirstWeekDaysOff
} from '@/app/utils/shift-pattern'
import type { TShiftPatternWithVersions } from '@/infra/database/types'
import { listFirstWeekDaysOff } from '@/models/shift-assignment/utils'
import {
  getStageLabel,
  getWeekLabel,
  isWeekly
} from '@/models/shift-pattern/utils'

import {
  getCycleStartDay,
  getStartOptions,
  type TLinkDetails
} from './schedule-state'

// What each employee has of their own in a pattern many share, as in the link of many employees (#294)
export const LinkDetailsFields = ({
  id,
  name,
  shiftPattern,
  startDate,
  details,
  getError,
  onChange
}: {
  id: string
  name: string
  shiftPattern: TShiftPatternWithVersions
  startDate: string
  details: TLinkDetails
  getError: (field: string) => string | undefined
  onChange: (details: TLinkDetails) => void
}) => {
  const { version, weeks, stages } = getStartOptions(shiftPattern, startDate)
  const cycleStartDay = getCycleStartDay(shiftPattern, startDate, details)
  return (
    <div className="flex flex-wrap items-start gap-x-4 gap-y-3">
      {!isWeekly(shiftPattern) && (
        <Select
          resetKey={version?.id ?? 'none'}
          id={`${id}-cycle-day`}
          label="Dia do ciclo no início"
          placeholder="Selecione o dia do ciclo"
          options={
            version?.days.map((day) => ({
              value: String(day.cycleDay),
              label: `Dia ${day.cycleDay}: ${formatDayTimes(day)}`
            })) ?? []
          }
          defaultValue={details.cycleStartDay || null}
          onValueChange={(cycleStartDay) =>
            onChange({ ...details, cycleStartDay: String(cycleStartDay) })
          }
          error={getError('cycleStartDay')}
          className="w-72"
        />
      )}
      {weeks > 1 && (
        <Select
          resetKey={version?.id ?? 'none'}
          id={`${id}-start-week`}
          label="Semana no início"
          placeholder="Selecione a semana"
          options={Array.from({ length: weeks }, (_, index) => ({
            value: String(index + 1),
            label: `Semana ${getWeekLabel(index + 1)}`
          }))}
          defaultValue={details.startWeek}
          onValueChange={(startWeek) =>
            onChange({ ...details, startWeek: String(startWeek) })
          }
          error={getError('startWeek')}
          className="w-48"
        />
      )}
      {stages > 0 && (
        <Select
          resetKey={shiftPattern.id}
          id={`${id}-rotation-stage`}
          label="Etapa no início"
          placeholder="Selecione a etapa"
          options={Array.from({ length: stages }, (_, index) => ({
            value: String(index + 1),
            label: `Etapa ${getStageLabel(index + 1)}`
          }))}
          defaultValue={details.rotationStage}
          onValueChange={(rotationStage) =>
            onChange({ ...details, rotationStage: String(rotationStage) })
          }
          error={getError('rotationStage')}
          className="w-48"
        />
      )}
      <DaysOffField
        id={`${id}-days-off`}
        legend={`Folga fixa de ${name}`}
        value={details.daysOff}
        onChange={(daysOff) => onChange({ ...details, daysOff })}
        error={getError('daysOff')}
        compact
      />
      {version && cycleStartDay !== null && (
        <p className="w-full text-sm text-muted-foreground">
          {formatFirstWeekDaysOff(
            listFirstWeekDaysOff({
              version,
              startDate,
              cycleStartDay,
              daysOff: details.daysOff.map(Number)
            }),
            version.cycleLength
          )}
        </p>
      )}
    </div>
  )
}
