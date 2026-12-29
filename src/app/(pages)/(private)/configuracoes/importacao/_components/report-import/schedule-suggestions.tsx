'use client'

import { TriangleAlert } from 'lucide-react'
import { useRef } from 'react'

import { Badge } from '@/app/components/ui/shadcn/badge'
import { Button } from '@/app/components/ui/shadcn/button'
import type { TScheduleUser } from '@/models/synchronization/types'

import { formatCount, formatDate } from './utils'

// The punches show the times made, not the ones agreed, so a suggestion does nothing until the editor uses it (#345)
export const ScheduleSuggestions = ({
  id,
  name,
  suggestions,
  reportMismatch,
  usedIds,
  discardedIds,
  onUse,
  onDiscard,
  onRestore
}: {
  id: string
  name: string
  usedIds: string[]
  discardedIds: string[]
  onUse: (suggestion: TScheduleUser['suggestions'][number]) => void
  onDiscard: (suggestionId: string) => void
  onRestore: () => void
} & Pick<TScheduleUser, 'suggestions' | 'reportMismatch'>) => {
  const titleReference = useRef<HTMLHeadingElement>(null)
  if (suggestions.length === 0) return null
  const shown = suggestions.filter(
    (suggestion) => !discardedIds.includes(suggestion.id)
  )
  return (
    <section
      aria-labelledby={`${id}-suggestions`}
      className="flex flex-col gap-2 text-sm"
    >
      <h4
        ref={titleReference}
        id={`${id}-suggestions`}
        tabIndex={-1}
        className="font-medium outline-none"
      >
        Horários nas batidas
        <span className="sr-only"> de {name}</span>
      </h4>
      {reportMismatch && (
        <p className="flex items-start gap-1 text-amber-700 dark:text-amber-400">
          <TriangleAlert
            aria-hidden="true"
            className="mt-0.5 size-4 shrink-0"
          />
          As batidas seguem o horário do relatório em{' '}
          {reportMismatch.matchedDays} de{' '}
          {formatCount(
            reportMismatch.totalDays,
            'dia trabalhado',
            'dias trabalhados'
          )}
          .
        </p>
      )}
      {shown.length > 0 && (
        <ul className="flex flex-col divide-y rounded-lg border">
          {shown.map((suggestion) => {
            const period = suggestion.endDate
              ? `${formatDate(suggestion.startDate)} a ${formatDate(suggestion.endDate)}`
              : `Desde ${formatDate(suggestion.startDate)}`
            const isUsed = usedIds.includes(suggestion.id)
            return (
              <li
                key={suggestion.id}
                className="flex flex-wrap items-start justify-between gap-3 p-3"
              >
                <div className="flex min-w-0 flex-1 flex-col gap-1">
                  <p className="flex flex-wrap items-center gap-2 font-medium">
                    {period}
                    {!suggestion.isClear && (
                      <Badge variant="outline">Sem padrão claro</Badge>
                    )}
                  </p>
                  {suggestion.description.map((line) => (
                    <p key={line}>{line}</p>
                  ))}
                  <p className="text-muted-foreground">
                    {formatCount(suggestion.weeks, 'semana', 'semanas')},{' '}
                    {suggestion.matchedDays} de{' '}
                    {formatCount(
                      suggestion.totalDays,
                      'dia trabalhado combina',
                      'dias trabalhados combinam'
                    )}{' '}
                    com esse horário
                  </p>
                </div>
                <div className="flex gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={isUsed}
                    focusableWhenDisabled
                    aria-label={`${isUsed ? 'Em uso' : 'Usar'}: ${period}, ${name}`}
                    onClick={() => onUse(suggestion)}
                  >
                    {isUsed ? 'Em uso' : 'Usar'}
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    disabled={isUsed}
                    focusableWhenDisabled
                    aria-label={`Descartar: ${period}, ${name}`}
                    onClick={() => {
                      onDiscard(suggestion.id)
                      titleReference.current?.focus()
                    }}
                  >
                    Descartar
                  </Button>
                </div>
              </li>
            )
          })}
        </ul>
      )}
      {shown.length < suggestions.length && (
        <Button
          type="button"
          variant="link"
          size="sm"
          className="self-start px-0"
          onClick={() => {
            onRestore()
            titleReference.current?.focus()
          }}
        >
          Mostrar{' '}
          {formatCount(
            suggestions.length - shown.length,
            'sugestão descartada',
            'sugestões descartadas'
          )}
        </Button>
      )}
    </section>
  )
}
