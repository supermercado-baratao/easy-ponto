import Link from 'next/link'

import { Header } from '@/app/components/blocks/header'
import { MainContent as _MainContent } from '@/app/components/ui/custom/main-content'
import { Badge } from '@/app/components/ui/shadcn/badge'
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
  AUDIT_ENTITY_TYPE_LABELS,
  AUDIT_ENTITY_TYPE_PARAMS,
  getAuditActionLabel,
  getEntityTypeLabel
} from '@/app/utils/audit-event'
import { dayjs } from '@/infra/dayjs'
import { AUDIT_ENTITY_TYPES } from '@/models/audit-event/utils'

import { ActivitiesFilter } from './activities-filter'
import { ActivityDetailSheet } from './activity-detail-sheet'
import type { TActivitiesPageData } from './types'

const TYPE_OPTIONS = AUDIT_ENTITY_TYPES.map((type) => ({
  value: AUDIT_ENTITY_TYPE_PARAMS[type],
  label: AUDIT_ENTITY_TYPE_LABELS[type]
})).toSorted((a, b) => a.label.localeCompare(b.label, 'pt-BR'))

const formatDate = (date: string): string => dayjs(date).format('DD/MM/YYYY')

const getPageHref = (
  { period, filters }: Pick<TActivitiesPageData, 'period' | 'filters'>,
  page: number
): string => {
  const parameters = new URLSearchParams({
    inicio: period.initialDate,
    fim: period.finalDate
  })
  if (filters.actorName) parameters.set('membro', filters.actorName)
  if (filters.userId) parameters.set('funcionario', filters.userId)
  if (filters.entityType) parameters.set('tipo', filters.entityType)
  if (page > 1) parameters.set('pagina', String(page))
  return `/atividades?${parameters.toString()}`
}

export const MainContent = (data: TActivitiesPageData) => {
  const { period, rows, total, page, pageCount, actorNames, users, filters } =
    data
  const periodLabel = `${formatDate(period.initialDate)} a ${formatDate(period.finalDate)}`

  return (
    <>
      <Header title="Atividades" />
      <_MainContent className="flex flex-col gap-6">
        <p className="max-w-3xl text-sm text-muted-foreground">
          O que mudou nos dados da empresa: quem mudou, quando e o antes e o
          depois de cada campo. As batidas tratadas ficam no histórico de cada
          dia, em Registros de Ponto.
        </p>
        <ActivitiesFilter
          period={period}
          filters={filters}
          actorNames={actorNames}
          users={users}
          typeOptions={TYPE_OPTIONS}
        />
        <p role="status" className="text-sm text-muted-foreground">
          {total === 1 ? '1 atividade' : `${total} atividades`} de {periodLabel}
        </p>
        {rows.length > 0 ? (
          <div className="@container">
            <Table stacked="wide" aria-label={`Atividades de ${periodLabel}`}>
              <TableHeader>
                <TableRow>
                  <TableHead>Quando</TableHead>
                  <TableHead>Membro</TableHead>
                  <TableHead>Ação</TableHead>
                  <TableHead>Tipo</TableHead>
                  <TableHead>Resumo</TableHead>
                  <TableHead>Funcionário</TableHead>
                  <TableHead>
                    <span className="sr-only">Detalhes</span>
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((row) => (
                  <TableRow key={row.id}>
                    <TableCell className="font-mono tabular-nums">
                      {row.createdAt}
                    </TableCell>
                    <TableCell label="Membro">{row.actorName}</TableCell>
                    <TableCell label="Ação">
                      <span className="flex items-center gap-2">
                        {getAuditActionLabel(row.action)}
                        {row.imported && (
                          <Badge variant="secondary">Importação</Badge>
                        )}
                      </span>
                    </TableCell>
                    <TableCell label="Tipo">
                      {getEntityTypeLabel(row.entityType)}
                    </TableCell>
                    <TableCell
                      label="Resumo"
                      className="max-w-md whitespace-normal"
                    >
                      {row.summary}
                    </TableCell>
                    <TableCell label="Funcionário">
                      {row.userName ?? ''}
                    </TableCell>
                    <TableCell corner className="text-right">
                      <ActivityDetailSheet row={row} />
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">
            Nenhuma atividade encontrada com esses filtros.
          </p>
        )}
        {pageCount > 1 && (
          <nav
            aria-label="Páginas"
            className="flex items-center justify-between gap-4"
          >
            {page > 1 ? (
              <Link
                href={getPageHref(data, page - 1)}
                className={buttonVariants({ variant: 'outline' })}
              >
                Anterior
              </Link>
            ) : (
              <span />
            )}
            <span className="text-sm text-muted-foreground">
              Página {page} de {pageCount}
            </span>
            {page < pageCount ? (
              <Link
                href={getPageHref(data, page + 1)}
                className={buttonVariants({ variant: 'outline' })}
              >
                Próxima
              </Link>
            ) : (
              <span />
            )}
          </nav>
        )}
      </_MainContent>
    </>
  )
}
