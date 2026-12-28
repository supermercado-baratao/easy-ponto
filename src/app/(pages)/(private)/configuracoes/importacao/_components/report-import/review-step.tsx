'use client'

import { Info, TriangleAlert } from 'lucide-react'
import { type ReactNode, useId } from 'react'

import { PendingContent } from '@/app/components/ui/custom/pending-content'
import {
  Alert,
  AlertDescription,
  AlertTitle
} from '@/app/components/ui/shadcn/alert'
import { Button } from '@/app/components/ui/shadcn/button'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow
} from '@/app/components/ui/shadcn/table'
import { dayjs } from '@/infra/dayjs'
import type {
  TImportReview,
  TReviewJustification
} from '@/models/synchronization/types'

import { ReplacedLinks } from './replaced-links'
import { StepSection } from './step-section'
import { formatCount, formatDate, formatJustification } from './utils'

const FIELD_LABELS: Record<string, string> = {
  cpf: 'CPF',
  registration: 'Matrícula',
  payrollNumber: 'Nº na folha',
  admissionDate: 'Admissão',
  position: 'Cargo',
  department: 'Departamento'
}

const PUNCH_COLUMNS = [
  { key: 'created', label: 'Incluídas' },
  { key: 'updated', label: 'Motivo alterado' },
  { key: 'disregarded', label: 'Desconsideradas' },
  { key: 'unchanged', label: 'Já importadas' },
  { key: 'notFound', label: 'Não encontradas' },
  { key: 'leftOut', label: 'Deixadas de fora' },
  { key: 'closed', label: 'Em período fechado' }
] as const

const formatValue = (field: string, value: string): string =>
  field === 'admissionDate' ? dayjs(value).format('DD/MM/YYYY') : value

const ReviewSection = ({
  title,
  summary,
  details,
  children
}: {
  title: string
  summary: string[]
  // The name of the list the section opens, null without one
  details: string | null
  children?: ReactNode
}) => {
  const titleId = useId()
  return (
    <section
      aria-labelledby={titleId}
      className="flex flex-col gap-2 border-t pt-4 text-sm"
    >
      <h3 id={titleId} className="font-medium">
        {title}
      </h3>
      <ul className="text-muted-foreground">
        {summary.map((line) => (
          <li key={line}>{line}</li>
        ))}
      </ul>
      {details && (
        <details>
          <summary className="cursor-pointer">{details}</summary>
          <div className="mt-3">{children}</div>
        </details>
      )}
    </section>
  )
}

const JustificationList = ({
  title,
  justifications
}: {
  title: string
  justifications: TReviewJustification[]
}) => {
  if (justifications.length === 0) return null
  return (
    <div className="flex flex-col gap-1">
      <h4 className="font-medium">{title}</h4>
      <ul className="flex flex-col gap-1">
        {justifications.map((justification) => {
          const text = `${justification.name}: ${formatJustification(justification)}`
          return <li key={text}>{text}</li>
        })}
      </ul>
    </div>
  )
}

export const ReviewStep = ({
  active,
  focusOnActive,
  review,
  oddDays,
  ignoredEmployees,
  isOutdated,
  pending,
  onImport,
  onReview,
  onBack
}: {
  active: boolean
  focusOnActive: boolean
  review: TImportReview
  oddDays: number
  ignoredEmployees: string[]
  isOutdated: boolean
  pending: boolean
  onImport: () => void
  onReview: () => void
  onBack: () => void
}) => {
  const { companyRegistration, users, punches, justifications, schedules } =
    review
  const totals = Object.fromEntries(
    PUNCH_COLUMNS.map(({ key }) => [
      key,
      punches.reduce((total, row) => total + row[key], 0)
    ])
  ) as Record<(typeof PUNCH_COLUMNS)[number]['key'], number>
  const isEmpty =
    !companyRegistration &&
    users.length === 0 &&
    totals.created + totals.updated + totals.disregarded === 0 &&
    justifications.created.length === 0 &&
    schedules.changes.length === 0

  const hasLeftOut =
    totals.notFound +
      totals.leftOut +
      totals.closed +
      justifications.skipped.length +
      justifications.leftOut.length +
      ignoredEmployees.length >
    0
  // A column of what stays out only takes room when there is something in it
  const columns = PUNCH_COLUMNS.filter(
    ({ key }) => !['leftOut', 'closed'].includes(key) || totals[key] > 0
  )

  return (
    <StepSection
      title="Revisão"
      description="Confira o que a importação vai fazer. Só o botão Importar salva os dados."
      active={active}
      focusOnActive={focusOnActive}
      footer={
        <>
          <Button
            type="button"
            variant="outline"
            disabled={pending}
            onClick={onBack}
          >
            Voltar
          </Button>
          <Button
            type="button"
            disabled={pending}
            focusableWhenDisabled
            onClick={isOutdated ? onReview : onImport}
          >
            <PendingContent pending={pending}>
              {isOutdated ? 'Revisar de novo' : 'Importar'}
            </PendingContent>
          </Button>
        </>
      }
    >
      {isEmpty && (
        <Alert>
          <Info aria-hidden="true" />
          <AlertTitle>Este relatório não muda nada</AlertTitle>
          <AlertDescription>
            {hasLeftOut
              ? 'Os dados que faltam ficaram de fora, como mostra a lista abaixo.'
              : 'Os dados dele já estão no Easy Ponto.'}
          </AlertDescription>
        </Alert>
      )}
      <ReviewSection
        title="Escalas"
        summary={[
          ...schedules.created.map(
            ({ name, users }) =>
              `Escala nova: ${name}, para ${formatCount(users, 'funcionário', 'funcionários')}`
          ),
          `${formatCount(schedules.changes.length, 'funcionário recebe', 'funcionários recebem')} uma escala`,
          `${formatCount(schedules.kept, 'funcionário mantém', 'funcionários mantêm')} a situação atual`
        ]}
        details={schedules.changes.length > 0 ? 'Ver as escalas' : null}
      >
        <ul className="flex flex-col gap-3">
          {schedules.changes.map(({ userId, name, link, ended, removed }) => (
            <li key={userId} className="flex flex-col gap-1">
              <span>
                {name}: {link.shiftPatternName}, a partir de{' '}
                {formatDate(link.startDate)}
                {link.endDate && `, até ${formatDate(link.endDate)}`}
              </span>
              <ReplacedLinks ended={ended} removed={removed} />
            </li>
          ))}
        </ul>
      </ReviewSection>
      <ReviewSection
        title="Dados dos funcionários"
        summary={[
          `${formatCount(users.length, 'funcionário alterado', 'funcionários alterados')}`,
          ...(companyRegistration
            ? [
                `Inscrição da empresa: de ${companyRegistration.before ?? 'vazio'} para ${companyRegistration.after}`
              ]
            : [])
        ]}
        details={users.length > 0 ? 'Ver os dados alterados' : null}
      >
        <ul className="flex flex-col gap-3">
          {users.map(({ id, name, changes }) => (
            <li key={id}>
              {name}
              <ul className="text-muted-foreground">
                {changes.map(({ field, before, after }) => (
                  <li key={field}>
                    {FIELD_LABELS[field] ?? field}: de{' '}
                    {before ? formatValue(field, before) : 'vazio'} para{' '}
                    {formatValue(field, after)}
                  </li>
                ))}
              </ul>
            </li>
          ))}
        </ul>
      </ReviewSection>
      <ReviewSection
        title="Batidas"
        summary={[
          `${formatCount(totals.created, 'batida incluída', 'batidas incluídas')}${
            review.chosenReasons > 0
              ? `, ${review.chosenReasons} com o motivo que você escolheu`
              : ''
          }`,
          formatCount(
            totals.updated,
            'batida com o motivo alterado',
            'batidas com o motivo alterado'
          ),
          formatCount(
            totals.disregarded,
            'batida desconsiderada',
            'batidas desconsideradas'
          ),
          `${formatCount(totals.unchanged, 'batida já importada', 'batidas já importadas')}, sem mudança`,
          ...(totals.leftOut > 0
            ? [
                formatCount(
                  totals.leftOut,
                  'batida deixada de fora',
                  'batidas deixadas de fora'
                )
              ]
            : [])
        ]}
        details={punches.length > 0 ? 'Ver as batidas por funcionário' : null}
      >
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Funcionário</TableHead>
              {columns.map(({ key, label }) => (
                <TableHead key={key} className="text-right">
                  {label}
                </TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {punches.map((row) => (
              <TableRow key={row.userId}>
                <TableCell>{row.name}</TableCell>
                {columns.map(({ key }) => (
                  <TableCell key={key} className="text-right tabular-nums">
                    {row[key]}
                  </TableCell>
                ))}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </ReviewSection>
      {totals.notFound > 0 && (
        <Alert variant="warning">
          <TriangleAlert aria-hidden="true" />
          <AlertTitle>
            {formatCount(
              totals.notFound,
              'batida desconsiderada no relatório não foi encontrada',
              'batidas desconsideradas no relatório não foram encontradas'
            )}
          </AlertTitle>
          <AlertDescription>
            Elas ficam de fora. Para desconsiderá-las, sincronize o relógio
            antes de importar, ou importe o relatório de novo depois.
          </AlertDescription>
        </Alert>
      )}
      {totals.closed > 0 && (
        <Alert variant="warning">
          <TriangleAlert aria-hidden="true" />
          <AlertTitle>
            {formatCount(
              totals.closed,
              'batida está em um período fechado do banco de horas',
              'batidas estão em um período fechado do banco de horas'
            )}
          </AlertTitle>
          <AlertDescription>
            Elas ficam de fora. Para importá-las, reabra o período no Relatório
            de horas antes de importar.
          </AlertDescription>
        </Alert>
      )}
      {oddDays > 0 && (
        <Alert variant="warning">
          <TriangleAlert aria-hidden="true" />
          <AlertTitle>
            {formatCount(oddDays, 'dia fica', 'dias ficam')} com um número ímpar
            de batidas
          </AlertTitle>
          <AlertDescription>
            Depois de importar, complete esses dias em Registros de ponto.
          </AlertDescription>
        </Alert>
      )}
      <ReviewSection
        title="Justificativas"
        summary={[
          formatCount(
            justifications.created.length,
            'justificativa criada',
            'justificativas criadas'
          ),
          `${formatCount(justifications.unchanged, 'justificativa já importada', 'justificativas já importadas')}, sem mudança`,
          `${formatCount(justifications.skipped.length, 'justificativa ignorada', 'justificativas ignoradas')}, por já existir outra no período`,
          ...(justifications.leftOut.length > 0
            ? [
                formatCount(
                  justifications.leftOut.length,
                  'justificativa deixada de fora',
                  'justificativas deixadas de fora'
                )
              ]
            : [])
        ]}
        details={
          justifications.created.length +
            justifications.skipped.length +
            justifications.leftOut.length >
          0
            ? 'Ver as justificativas'
            : null
        }
      >
        <div className="flex flex-col gap-4">
          <JustificationList
            title="Criadas"
            justifications={justifications.created}
          />
          <JustificationList
            title="Ignoradas"
            justifications={justifications.skipped}
          />
          <JustificationList
            title="Deixadas de fora"
            justifications={justifications.leftOut}
          />
        </div>
      </ReviewSection>
      {ignoredEmployees.length > 0 && (
        <ReviewSection
          title="Funcionários que ficam de fora"
          summary={[
            `${formatCount(ignoredEmployees.length, 'funcionário', 'funcionários')} sem cadastro no Easy Ponto`
          ]}
          details="Ver quem fica de fora"
        >
          <ul>
            {ignoredEmployees.map((name) => (
              <li key={name}>{name}</li>
            ))}
          </ul>
        </ReviewSection>
      )}
      {/* Next to the button just pressed, since the top may be off the screen */}
      {isOutdated && (
        <Alert variant="destructive">
          <TriangleAlert aria-hidden="true" />
          <AlertTitle>Nada foi importado</AlertTitle>
          <AlertDescription>
            Os dados mudaram depois desta revisão. Revise de novo para ver o que
            a importação faz agora.
          </AlertDescription>
        </Alert>
      )}
    </StepSection>
  )
}
