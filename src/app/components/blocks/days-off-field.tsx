'use client'

import { Checkbox } from '@/app/components/ui/shadcn/checkbox'
import {
  FieldDescription,
  FieldError,
  FieldLegend,
  FieldSet
} from '@/app/components/ui/shadcn/field'
import { Label } from '@/app/components/ui/shadcn/label'
import { getWeekdayLabel, getWeekdayShortLabel } from '@/app/utils/weekday'
import { WEEKDAYS } from '@/constants/time'

// The weekdays an employee is off beyond the pattern's days off, so one pattern serves several employees (#299)
export const DaysOffField = ({
  id,
  name,
  value,
  onChange,
  resetKey,
  error,
  legend = 'Folga fixa (opcional)',
  compact = false
}: {
  id: string
  name?: string
  value: string[]
  onChange: (value: string[]) => void
  // React resets the form after an error, which unchecks the inputs while the boxes show the state (#186)
  resetKey?: number
  error?: string
  legend?: string
  compact?: boolean
}) => {
  const descriptionId = `${id}-description`
  const errorId = `${id}-error`
  const describedBy = [!compact && descriptionId, error && errorId]
    .filter(Boolean)
    .join(' ')

  return (
    <FieldSet
      data-invalid={!!error}
      // The form focuses the first invalid field, and a fieldset only takes the focus with a tab index
      tabIndex={error ? -1 : undefined}
      aria-describedby={describedBy || undefined}
      className={compact ? 'gap-1' : undefined}
    >
      {name &&
        value.map((weekday) => (
          <input key={weekday} type="hidden" name={name} value={weekday} />
        ))}
      <FieldLegend
        variant="label"
        className={compact ? 'text-xs text-muted-foreground' : undefined}
      >
        {compact ? (
          <>
            <span aria-hidden="true">Folga fixa</span>
            <span className="sr-only">{legend}</span>
          </>
        ) : (
          legend
        )}
      </FieldLegend>
      {!compact && (
        <FieldDescription id={descriptionId}>
          Os dias da semana em que o funcionário folga, além das folgas da
          escala.
        </FieldDescription>
      )}
      <div className="flex flex-wrap gap-x-4 gap-y-2">
        {WEEKDAYS.map(({ weekday }) => {
          const checked = value.includes(String(weekday))
          return (
            <Label key={weekday} className="font-normal">
              <Checkbox
                key={resetKey}
                checked={checked}
                aria-label={compact ? getWeekdayLabel(weekday) : undefined}
                onCheckedChange={(next) =>
                  onChange(
                    next
                      ? [...value, String(weekday)]
                      : value.filter((item) => item !== String(weekday))
                  )
                }
              />
              {compact
                ? getWeekdayShortLabel(weekday)
                : getWeekdayLabel(weekday)}
            </Label>
          )
        })}
      </div>
      {error && <FieldError id={errorId}>{error}</FieldError>}
    </FieldSet>
  )
}
