'use client'

import { cn } from 'cn'
import { CalendarDays } from 'lucide-react'
import {
  type ChangeEvent,
  type ComponentProps,
  useEffect,
  useRef,
  useState
} from 'react'

import { Button } from '@/app/components/ui/shadcn/button'
import { Calendar } from '@/app/components/ui/shadcn/calendar'
import { Input } from '@/app/components/ui/shadcn/input'
import {
  Popover,
  PopoverContent,
  PopoverTrigger
} from '@/app/components/ui/shadcn/popover'
import { dayjs } from '@/infra/dayjs'

import {
  completeText,
  MASKS,
  readText,
  type TMaskKind,
  toText,
  toValue
} from './mask'

const INVALID_MESSAGES: Record<TMaskKind, string> = {
  date: 'Informe uma data que exista, no formato dd/mm/aaaa.',
  month: 'Informe o mês no formato mm/aaaa.',
  time: 'Informe o horário no formato hh:mm, de 00:00 a 23:59.'
}

// The calendar works with local dates, and the values of the app are only the day
const toCalendarDate = (value: string): Date => {
  const [year, month, day] = value.split('-').map(Number)
  return new Date(year, month - 1, day)
}

const fromCalendarDate = (date: Date): string =>
  [
    String(date.getFullYear()).padStart(4, '0'),
    String(date.getMonth() + 1).padStart(2, '0'),
    String(date.getDate()).padStart(2, '0')
  ].join('-')

const CalendarPopover = ({
  value,
  max,
  disabled,
  onSelect
}: {
  value: string | null
  max?: string
  disabled?: boolean
  onSelect: (value: string) => void
}) => {
  const [open, setOpen] = useState(false)
  const selected = value ? toCalendarDate(value) : undefined
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        render={
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            aria-label="Abrir calendário"
            disabled={disabled}
            className="absolute inset-y-0 right-0.5 my-auto"
          />
        }
      >
        <CalendarDays aria-hidden="true" className="text-muted-foreground" />
      </PopoverTrigger>
      <PopoverContent align="end" className="w-auto p-0">
        <Calendar
          mode="single"
          autoFocus
          selected={selected}
          defaultMonth={selected ?? (max ? toCalendarDate(max) : undefined)}
          disabled={max ? { after: toCalendarDate(max) } : undefined}
          onSelect={(date) => {
            if (date) onSelect(fromCalendarDate(date))
            setOpen(false)
          }}
        />
      </PopoverContent>
    </Popover>
  )
}

const getInvalidMessage = ({
  kind,
  text,
  parsed,
  max
}: {
  kind: TMaskKind
  text: string
  parsed: string | null
  max?: string
}): string => {
  if (text === '') return ''
  if (parsed === null) return INVALID_MESSAGES[kind]
  if (max !== undefined && parsed > max) {
    return `Informe uma data até ${dayjs(max).format('DD/MM/YYYY')}.`
  }
  return ''
}

// The native inputs follow the language of the browser, so a date was saved with the day and the month swapped and
// a punch at 11:00 PM (#361). The text is always in the format of the app, and a hidden input sends the value the
// native one would: the model never sees the difference
export const MaskedInput = ({
  kind,
  name,
  value,
  defaultValue,
  onChange,
  onBlur,
  max,
  className,
  required,
  disabled,
  form,
  ...props
}: Omit<ComponentProps<typeof Input>, 'type' | 'max'> & {
  kind: TMaskKind
  max?: string
}) => {
  const inputReference = useRef<HTMLInputElement>(null)
  // null until the person types, so a new default value (the one an action returned) still shows up
  const [typed, setTyped] = useState<string | null>(null)
  const isControlled = value !== undefined
  const received = String((isControlled ? value : defaultValue) ?? '')
  const isTypedCurrent =
    typed !== null &&
    (!isControlled || (toValue(kind, typed) ?? '') === received)
  const text = isTypedCurrent ? typed : toText(kind, received)
  const parsed = toValue(kind, text)
  const invalidMessage = getInvalidMessage({ kind, text, parsed, max })

  useEffect(() => {
    inputReference.current?.setCustomValidity(invalidMessage)
  }, [invalidMessage])

  // React resets the form after its action, as the native inputs expect
  useEffect(() => {
    const owner = inputReference.current?.form
    const handleReset = (): void => setTyped(null)
    owner?.addEventListener('reset', handleReset)
    return () => owner?.removeEventListener('reset', handleReset)
  }, [])

  const update = (next: string): void => {
    setTyped(next)
    const target = { name, value: toValue(kind, next) ?? '' }
    onChange?.({
      target,
      currentTarget: target
    } as unknown as ChangeEvent<HTMLInputElement>)
  }

  return (
    <div className={cn('relative', className)}>
      <Input
        placeholder={MASKS[kind].placeholder}
        {...props}
        ref={inputReference}
        type="text"
        inputMode="numeric"
        autoComplete="off"
        form={form}
        required={required}
        disabled={disabled}
        value={text}
        className={cn('tabular-nums', kind === 'date' && 'pr-9')}
        onChange={(event) => {
          const { value: next, selectionStart } = event.target
          update(readText(kind, next, text, selectionStart === next.length))
        }}
        onBlur={(event) => {
          const completed = completeText(kind, text)
          if (completed !== text) update(completed)
          onBlur?.(event)
        }}
      />
      {kind === 'date' && (
        <CalendarPopover
          value={parsed}
          max={max}
          disabled={disabled}
          onSelect={(next) => update(toText(kind, next))}
        />
      )}
      {name && (
        // What can't be read goes as typed, so the model refuses it and the form shows it again
        <input
          type="hidden"
          name={name}
          value={parsed ?? text}
          form={form}
          disabled={disabled}
        />
      )}
    </div>
  )
}
