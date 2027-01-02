import { cn } from 'cn'
import { TriangleAlert } from 'lucide-react'
import Link from 'next/link'
import { Fragment } from 'react'

import { EmployeeRequestStatusBadge } from '@/app/components/blocks/employee-request-status-badge'
import { Header } from '@/app/components/blocks/header'
import { MainContent as _MainContent } from '@/app/components/ui/custom/main-content'
import { buttonVariants } from '@/app/components/ui/shadcn/button'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow
} from '@/app/components/ui/shadcn/table'
import {
  EMPLOYEE_REQUESTS_PATH,
  getEmployeeRequestNoteLabel,
  getEmployeeRequestTypeLabel
} from '@/app/utils/employee-request'
import {
  EMPLOYEE_REQUEST_STATUSES,
  type TEmployeeRequestStatus
} from '@/models/employee-request/utils'

import { ReviewActions } from './review-actions'
import { ReviewProvider } from './review-provider'
import type { TEmployeeRequestsPageData } from './types'
import {
  ALL_STATUSES_PARAM,
  REQUESTS_TITLE_ID,
  STATUS_FILTER_LABELS,
  STATUS_PARAMS
} from './utils'

const FILTERS: {
  status: TEmployeeRequestStatus | null
  label: string
  parameter: string
}[] = [
  ...EMPLOYEE_REQUEST_STATUSES.map((status) => ({
    status,
    label: STATUS_FILTER_LABELS[status],
    parameter: STATUS_PARAMS[status]
  })),
  { status: null, label: 'Todas', parameter: ALL_STATUSES_PARAM }
]

const EMPTY_MESSAGES: Record<TEmployeeRequestStatus | 'all', string> = {
  pending: 'Nenhuma solicitação esperando análise.',
  approved: 'Nenhuma solicitação aprovada.',
  refused: 'Nenhuma solicitação recusada.',
  cancelled: 'Nenhuma solicitação cancelada.',
  all: 'Nenhum funcionário fez uma solicitação ainda.'
}

export const MainContent = ({
  status,
  rows,
  canEdit
}: TEmployeeRequestsPageData) => {
  const title = status
    ? `Solicitações ${STATUS_FILTER_LABELS[status].toLowerCase()}`
    : 'Todas as solicitações'
  const showActions = canEdit && rows.some((row) => row.status === 'pending')
  return (
    <>
      <Header title="Solicitações" />
      <_MainContent className="flex flex-col gap-6">
        <p className="text-sm text-muted-foreground">
          Pedidos que os funcionários fazem em Meu Ponto.
        </p>
        <nav aria-label="Situação das solicitações">
          <ul className="flex flex-wrap gap-2">
            {FILTERS.map((filter) => {
              const current = filter.status === status
              return (
                <li key={filter.parameter}>
                  <Link
                    href={`${EMPLOYEE_REQUESTS_PATH}?${new URLSearchParams({ situacao: filter.parameter }).toString()}`}
                    aria-current={current ? 'page' : undefined}
                    className={cn(
                      buttonVariants({
                        variant: current ? 'secondary' : 'ghost',
                        size: 'sm'
                      })
                    )}
                  >
                    {filter.label}
                  </Link>
                </li>
              )
            })}
          </ul>
        </nav>
        <section className="@container flex flex-col gap-2">
          <h2
            id={REQUESTS_TITLE_ID}
            tabIndex={-1}
            className="text-base font-medium outline-none"
          >
            {title}
          </h2>
          {rows.length === 0 ? (
            <p role="status" className="text-sm text-muted-foreground">
              {EMPTY_MESSAGES[status ?? 'all']}
            </p>
          ) : (
            <ReviewProvider>
              <Table stacked="wide" aria-labelledby={REQUESTS_TITLE_ID}>
                <TableHeader>
                  <TableRow>
                    <TableHead>Funcionário</TableHead>
                    <TableHead>Solicitação</TableHead>
                    <TableHead>Enviada em</TableHead>
                    <TableHead>Situação</TableHead>
                    {showActions && (
                      <TableHead>
                        <span className="sr-only">Ações</span>
                      </TableHead>
                    )}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {rows.map((row) => (
                    <Fragment key={row.id}>
                      <TableRow
                        className={cn(row.warnings.length > 0 && 'border-b-0')}
                      >
                        <TableHead scope="row" className="font-normal">
                          <Link
                            href={row.recordsPath}
                            className="underline-offset-4 hover:underline"
                          >
                            {row.userName}
                          </Link>
                        </TableHead>
                        <TableCell
                          label="Solicitação"
                          className="whitespace-normal"
                        >
                          <span className="block font-medium">
                            {getEmployeeRequestTypeLabel(row.type)}
                          </span>
                          <span className="block">{row.subject}</span>
                          {row.detail && (
                            <span className="block text-muted-foreground">
                              {row.detail}
                            </span>
                          )}
                          {row.note && (
                            <span className="block text-muted-foreground">
                              {getEmployeeRequestNoteLabel(row.type)}:{' '}
                              {row.note}
                            </span>
                          )}
                        </TableCell>
                        <TableCell label="Enviada em">
                          {row.createdAt}
                        </TableCell>
                        <TableCell
                          label="Situação"
                          className="whitespace-normal"
                        >
                          <EmployeeRequestStatusBadge status={row.status} />
                          {row.review && (
                            <span className="mt-1 block text-muted-foreground">
                              {[row.review.reviewerName, row.review.reviewedAt]
                                .filter(Boolean)
                                .join(', ')}
                              {row.review.note && (
                                <span className="block">
                                  Motivo: {row.review.note}
                                </span>
                              )}
                            </span>
                          )}
                        </TableCell>
                        {showActions && (
                          <TableCell>
                            {row.status === 'pending' && (
                              <ReviewActions
                                id={row.id}
                                subject={`${row.userName}, ${row.subject}`}
                                warnings={row.warnings}
                              />
                            )}
                          </TableCell>
                        )}
                      </TableRow>
                      {row.warnings.length > 0 && (
                        <TableRow>
                          <TableCell
                            colSpan={showActions ? 5 : 4}
                            className="whitespace-normal"
                          >
                            <div className="text-sm text-amber-700 dark:text-amber-400">
                              <p>Aprovar a troca causa:</p>
                              <ul className="flex flex-col gap-1">
                                {row.warnings.map((warning, index) => (
                                  <li
                                    key={`${index}-${warning}`}
                                    className="flex items-start gap-1"
                                  >
                                    <TriangleAlert
                                      aria-hidden="true"
                                      className="mt-0.5 size-3.5 shrink-0"
                                    />
                                    {warning}
                                  </li>
                                ))}
                              </ul>
                            </div>
                          </TableCell>
                        </TableRow>
                      )}
                    </Fragment>
                  ))}
                </TableBody>
              </Table>
            </ReviewProvider>
          )}
        </section>
      </_MainContent>
    </>
  )
}
