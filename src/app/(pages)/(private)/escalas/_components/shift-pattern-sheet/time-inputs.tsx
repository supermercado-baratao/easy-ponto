import { FieldInput } from '@/app/components/ui/custom/field-input/field-input'
import { TIME_FIELD_LABELS } from '@/app/utils/time-field'
import { TIME_FIELDS, type TTimeField } from '@/constants/time'

import type { TTimes } from './utils'

export const TimeInputs = ({
  label,
  times,
  names,
  errors,
  errorId,
  onChange
}: {
  label: string
  times: TTimes
  names?: string[]
  errors: (string | undefined)[]
  errorId: string
  onChange: (field: TTimeField, value: string) => void
}) => (
  <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-6">
    {TIME_FIELDS.map((field, index) => {
      const isInvalid = errors[index] !== undefined
      return (
        <div key={field} className="flex flex-col gap-1">
          <span aria-hidden="true" className="text-xs text-muted-foreground">
            {TIME_FIELD_LABELS[field]}
          </span>
          <FieldInput
            type="time"
            name={names?.[index]}
            aria-label={`${label} – ${TIME_FIELD_LABELS[field]}`}
            aria-invalid={isInvalid ? true : undefined}
            aria-describedby={isInvalid ? errorId : undefined}
            value={times[field]}
            onChange={(event) => onChange(field, event.target.value)}
          />
        </div>
      )
    })}
  </div>
)

// The normal load is typed in hours and minutes, and an empty one is the whole time of the day (#300)
export const NormalInput = ({
  id,
  label,
  value,
  name,
  error,
  errorId,
  onChange
}: {
  id: string
  label: string
  value: string
  name?: string
  error?: string
  errorId?: string
  onChange: (value: string) => void
}) => (
  <div className="flex max-w-60 flex-col gap-1">
    <span aria-hidden="true" className="text-xs text-muted-foreground">
      Carga normal (opcional)
    </span>
    <FieldInput
      id={id}
      name={name}
      placeholder="hh:mm"
      aria-label={`${label} – Carga normal`}
      aria-describedby={[`${id}-description`, error && errorId]
        .filter(Boolean)
        .join(' ')}
      aria-invalid={error ? true : undefined}
      value={value}
      onChange={(event) => onChange(event.target.value)}
    />
    <p id={`${id}-description`} className="text-xs text-muted-foreground">
      Abaixo do horário, o restante é hora extra prevista.
    </p>
  </div>
)
