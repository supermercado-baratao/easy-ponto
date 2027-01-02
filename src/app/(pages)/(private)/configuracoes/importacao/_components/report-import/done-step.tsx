'use client'

import { TriangleAlert } from 'lucide-react'
import Link from 'next/link'

import {
  Alert,
  AlertDescription,
  AlertTitle
} from '@/app/components/ui/shadcn/alert'
import { Button, buttonVariants } from '@/app/components/ui/shadcn/button'
import type { TFileReview, TImportReview } from '@/models/synchronization/types'

import { StepSection } from './step-section'
import type { TScheduleChoices } from './types'
import { formatCount, formatDate } from './utils'

export type TImportSummary = {
  period: TFileReview['period']
  review: TImportReview
  withoutSchedule: string[]
}

export const toImportSummary = (
  { period, scheduleGroups }: TFileReview,
  review: TImportReview,
  choices: TScheduleChoices
): TImportSummary => ({
  period,
  review,
  withoutSchedule: scheduleGroups
    .filter(({ currentPatterns }) => currentPatterns.length === 0)
    .flatMap(({ users }) => users)
    .filter(({ id }) => choices[id]?.kind === 'keep')
    .map(({ name }) => name)
})

export const DoneStep = ({
  summary: { period, review, withoutSchedule },
  onRestart
}: {
  summary: TImportSummary
  onRestart: () => void
}) => {
  const included = review.punches.reduce(
    (total, { created }) => total + created,
    0
  )
  const disregarded = review.punches.reduce(
    (total, row) => total + row.disregarded,
    0
  )
  return (
    <StepSection
      title="Relatório importado"
      description={`Os dados de ${formatDate(period.startDate)} a ${formatDate(period.endDate)} já estão no Easy Ponto.`}
      active
      focusOnActive
      footer={
        <Button type="button" variant="outline" onClick={onRestart}>
          Importar outro relatório
        </Button>
      }
    >
      <ul className="flex flex-col gap-1 text-sm">
        {[
          formatCount(
            review.schedules.changes.length,
            'funcionário recebeu uma escala',
            'funcionários receberam uma escala'
          ),
          formatCount(included, 'batida incluída', 'batidas incluídas'),
          formatCount(
            disregarded,
            'batida desconsiderada',
            'batidas desconsideradas'
          ),
          formatCount(
            review.justifications.created.length,
            'justificativa criada',
            'justificativas criadas'
          )
        ].map((line) => (
          <li key={line}>{line}</li>
        ))}
      </ul>
      {withoutSchedule.length > 0 && (
        <Alert variant="warning">
          <TriangleAlert aria-hidden="true" />
          <AlertTitle>
            {formatCount(
              withoutSchedule.length,
              'funcionário ficou sem escala',
              'funcionários ficaram sem escala'
            )}
          </AlertTitle>
          <AlertDescription>
            <p>
              {new Intl.ListFormat('pt-BR').format(withoutSchedule)}. Sem a
              escala, o app não calcula faltas nem horas extras.{' '}
              <Link href="/escalas">Definir em Escalas</Link>
            </p>
          </AlertDescription>
        </Alert>
      )}
      <div className="flex flex-col gap-3">
        <p className="text-sm text-muted-foreground">
          Agora confira as pendências: os dias importados podem trazer novas.
        </p>
        <div className="flex flex-wrap gap-2">
          <Link href="/pendencias" className={buttonVariants()}>
            Ver pendências
          </Link>
          <Link
            href={`/registros-de-ponto?${new URLSearchParams({ inicio: period.startDate, fim: period.endDate })}`}
            className={buttonVariants({ variant: 'outline' })}
          >
            Registros de Ponto
          </Link>
          <Link
            href="/dashboard"
            className={buttonVariants({ variant: 'outline' })}
          >
            Dashboard
          </Link>
        </div>
      </div>
    </StepSection>
  )
}
