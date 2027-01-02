'use client'

import { MissingRecord } from '@/app/components/blocks/missing-record'
import { FormField, Select } from '@/app/components/ui/custom/form'
import { getCreateHref } from '@/app/utils/create-link'
import type { TShiftPatternWithVersions } from '@/infra/database/types'
import type { TScheduleChoiceKind } from '@/models/synchronization/types'

import type { TSchedulePick } from './schedule-state'

const FOLLOW_GROUP = 'group'

export const SchedulePicker = ({
  id,
  label,
  pick,
  followsGroup = false,
  kindResetKey = 'kind',
  groupPick,
  hasLinks,
  hasReportSchedule,
  shiftPatterns,
  errors,
  onChange
}: {
  id: string
  label: string
  // Only an employee has a group to follow, whose choice then comes in `groupPick`
  pick: TSchedulePick
  followsGroup?: boolean
  // Changes when the choice comes from outside the select, as in using a suggestion
  kindResetKey?: string
  groupPick?: TSchedulePick
  hasLinks: boolean
  hasReportSchedule: boolean
  shiftPatterns: TShiftPatternWithVersions[]
  errors: { shiftPatternId?: string; startDate?: string }
  onChange: (pick: TSchedulePick | null) => void
}) => {
  const options = [
    ...(groupPick
      ? [{ value: FOLLOW_GROUP, label: 'Seguir a escolha do grupo' }]
      : []),
    {
      value: 'keep',
      label: hasLinks ? 'Manter a escala atual' : 'Definir depois'
    },
    ...(shiftPatterns.length > 0
      ? [{ value: 'pattern', label: 'Escolher uma escala cadastrada' }]
      : []),
    ...(hasReportSchedule
      ? [{ value: 'report', label: 'Usar o horário do relatório' }]
      : []),
    // The periods and their suggestions belong to one employee
    ...(groupPick ? [{ value: 'periods', label: 'Definir por períodos' }] : [])
  ]
  const isPattern = !followsGroup && pick.kind === 'pattern'

  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <Select
        id={`${id}-kind`}
        label={label}
        placeholder="Selecione o que fazer"
        options={options}
        defaultValue={followsGroup ? FOLLOW_GROUP : pick.kind}
        resetKey={kindResetKey}
        onValueChange={(value) => {
          onChange(
            value === FOLLOW_GROUP || value === null
              ? null
              : { ...pick, kind: value as TScheduleChoiceKind }
          )
        }}
        className="sm:col-span-2"
      />
      {isPattern && (
        <>
          <div className="flex flex-col gap-2">
            <Select
              id={`${id}-pattern`}
              label="Escala"
              placeholder="Selecione a escala"
              options={shiftPatterns.map((shiftPattern) => ({
                value: shiftPattern.id,
                label: shiftPattern.name
              }))}
              defaultValue={pick.shiftPatternId || null}
              resetKey="pattern"
              onValueChange={(shiftPatternId) =>
                onChange({ ...pick, shiftPatternId: String(shiftPatternId) })
              }
              error={errors.shiftPatternId}
            />
            <MissingRecord
              message="Não encontrou a escala?"
              linkLabel="Cadastrar escala"
              href={getCreateHref('/escalas')}
            />
          </div>
          <FormField
            id={`${id}-start-date`}
            name="startDate"
            type="date"
            label="Início"
            value={pick.startDate}
            onChange={(event) =>
              onChange({ ...pick, startDate: event.currentTarget.value })
            }
            error={errors.startDate}
          />
        </>
      )}
    </div>
  )
}
