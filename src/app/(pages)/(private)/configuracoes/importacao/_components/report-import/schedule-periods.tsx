'use client'

import { Plus, Trash2 } from 'lucide-react'
import { useRef } from 'react'

import { MissingRecord } from '@/app/components/blocks/missing-record'
import { FormField, Select } from '@/app/components/ui/custom/form'
import { Button } from '@/app/components/ui/shadcn/button'
import { getCreateHref } from '@/app/utils/create-link'
import type { TShiftPatternWithVersions } from '@/infra/database/types'
import type { TScheduleUser } from '@/models/synchronization/types'

import { LinkDetailsFields } from './link-details-fields'
import { createPeriod, fitDetails, type TPeriodPick } from './schedule-state'
import { formatDate } from './utils'

const SUGGESTION_PREFIX = 'suggestion:'

export const SchedulePeriods = ({
  id,
  user,
  periods,
  shiftPatterns,
  getError,
  onChange
}: {
  id: string
  user: TScheduleUser
  periods: TPeriodPick[]
  shiftPatterns: TShiftPatternWithVersions[]
  getError: (field: string) => string | undefined
  onChange: (periods: TPeriodPick[]) => void
}) => {
  const addReference = useRef<HTMLButtonElement>(null)
  const options = [
    ...user.suggestions
      .filter(({ canCreate }) => canCreate)
      .map((suggestion) => ({
        value: `${SUGGESTION_PREFIX}${suggestion.id}`,
        label: `Criar com o horário das batidas desde ${formatDate(suggestion.startDate)}`
      })),
    ...shiftPatterns.map((shiftPattern) => ({
      value: shiftPattern.id,
      label: shiftPattern.name
    }))
  ]
  const update = (periodId: string, data: Partial<TPeriodPick>): void =>
    onChange(
      periods.map((period) =>
        period.id === periodId ? { ...period, ...data } : period
      )
    )
  const listError = getError('periods')

  return (
    <div className="flex flex-col gap-3">
      {periods.map((period, index) => {
        const periodId = `${id}-period-${period.id}`
        const getPeriodError = (field: string): string | undefined =>
          getError(`periods.${index}.${field}`)
        const shiftPattern = shiftPatterns.find(
          (item) => item.id === period.shiftPatternId
        )
        return (
          <fieldset
            key={period.id}
            className="flex min-w-0 flex-col gap-4 rounded-lg border p-3"
          >
            <legend className="px-1 text-sm font-medium">
              Período {index + 1}
              <span className="sr-only"> de {user.name}</span>
            </legend>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="flex flex-col gap-2 sm:col-span-2">
                <Select
                  id={`${periodId}-pattern`}
                  label="Escala"
                  placeholder="Selecione a escala"
                  options={options}
                  defaultValue={
                    period.suggestionId === null
                      ? period.shiftPatternId || null
                      : `${SUGGESTION_PREFIX}${period.suggestionId}`
                  }
                  resetKey="pattern"
                  onValueChange={(value) => {
                    const chosen = String(value)
                    update(
                      period.id,
                      chosen.startsWith(SUGGESTION_PREFIX)
                        ? {
                            suggestionId: chosen.slice(
                              SUGGESTION_PREFIX.length
                            ),
                            shiftPatternId: ''
                          }
                        : { suggestionId: null, shiftPatternId: chosen }
                    )
                  }}
                  error={getPeriodError('shiftPatternId')}
                />
                <MissingRecord
                  message="Não encontrou a escala?"
                  linkLabel="Cadastrar escala"
                  href={getCreateHref('/escalas')}
                />
              </div>
              <FormField
                id={`${periodId}-start-date`}
                name="startDate"
                type="date"
                label="Início"
                value={period.startDate}
                onChange={(event) =>
                  update(period.id, { startDate: event.currentTarget.value })
                }
                error={getPeriodError('startDate')}
              />
              <FormField
                id={`${periodId}-end-date`}
                name="endDate"
                type="date"
                label="Fim"
                description="Deixe em branco se a escala continua valendo."
                value={period.endDate}
                onChange={(event) =>
                  update(period.id, { endDate: event.currentTarget.value })
                }
                error={getPeriodError('endDate')}
              />
            </div>
            {shiftPattern && period.startDate && (
              <LinkDetailsFields
                id={periodId}
                name={`${user.name}, período ${index + 1}`}
                shiftPattern={shiftPattern}
                startDate={period.startDate}
                details={fitDetails(
                  period.details,
                  shiftPattern,
                  period.startDate
                )}
                getError={getPeriodError}
                onChange={(details) => update(period.id, { details })}
              />
            )}
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="self-start"
              aria-label={`Remover período ${index + 1} de ${user.name}`}
              onClick={() => {
                onChange(periods.filter((item) => item.id !== period.id))
                addReference.current?.focus()
              }}
            >
              <Trash2 aria-hidden="true" />
              Remover período
            </Button>
          </fieldset>
        )
      })}
      <Button
        ref={addReference}
        id={`${id}-add-period`}
        type="button"
        variant="outline"
        size="sm"
        className="self-start"
        aria-invalid={listError ? true : undefined}
        aria-describedby={listError ? `${id}-periods-error` : undefined}
        onClick={() => onChange([...periods, createPeriod('')])}
      >
        <Plus aria-hidden="true" />
        Adicionar período
      </Button>
      {listError && (
        <p id={`${id}-periods-error`} className="text-sm text-destructive">
          {listError}
        </p>
      )}
    </div>
  )
}
