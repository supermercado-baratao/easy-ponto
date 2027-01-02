import { FieldInput } from '@/app/components/ui/custom/field-input/field-input'
import { TIME_FIELD_LABELS } from '@/app/utils/time-field'
import { TIME_FIELDS, type TTimeField } from '@/constants/time'

type TTimes = Partial<Record<TTimeField, string>>

export const TimesFields = ({
  id,
  values,
  errors
}: {
  id: string
  values: TTimes
  errors?: TTimes
}) => {
  const timesLabelId = `${id}-times-label`
  const timesErrorId = `${id}-times-error`
  const timesHintId = `${id}-times-hint`
  const timeErrors = TIME_FIELDS.map((field) => errors?.[field])
  const timeError = timeErrors.find(Boolean)

  return (
    <div
      role="group"
      aria-labelledby={timesLabelId}
      aria-describedby={
        timeError ? `${timesHintId} ${timesErrorId}` : timesHintId
      }
      className="flex flex-col gap-2"
    >
      <span id={timesLabelId} className="text-sm font-medium">
        Horários
      </span>
      <div className="grid grid-cols-2 gap-2">
        {TIME_FIELDS.map((field, index) => {
          const isInvalid = timeErrors[index] !== undefined
          return (
            <div key={field} className="flex flex-col gap-1">
              <span
                aria-hidden="true"
                className="text-xs text-muted-foreground"
              >
                {TIME_FIELD_LABELS[field]}
              </span>
              <FieldInput
                type="time"
                name={field}
                aria-label={TIME_FIELD_LABELS[field]}
                aria-invalid={isInvalid ? true : undefined}
                aria-describedby={isInvalid ? timesErrorId : undefined}
                defaultValue={values[field]}
              />
            </div>
          )
        })}
      </div>
      {timeError && (
        <p id={timesErrorId} className="text-sm text-destructive">
          {timeError}
        </p>
      )}
      <p id={timesHintId} className="text-sm text-muted-foreground">
        Um horário antes do anterior é do dia seguinte, como a saída às 07:00
        depois da entrada às 19:00.
      </p>
    </div>
  )
}
