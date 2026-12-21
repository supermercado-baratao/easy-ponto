import Link from 'next/link'

import { Header } from '@/app/components/blocks/header'
import { MainContent as _MainContent } from '@/app/components/ui/custom/main-content'
import { Typography } from '@/app/components/ui/custom/typography'
import { buttonVariants } from '@/app/components/ui/shadcn/button'
import type { THoursBankReport } from '@/models/hours-bank/types'

import { AdjustmentProvider } from './adjustment/adjustment-provider'
import { BankStatementForm } from './bank-statement/bank-statement-form'
import { ClosingSection } from './closing/closing-section'
import { HoursReportTable } from './hours-report-table/hours-report-table'
import { PaymentProvider } from './payment/payment-provider'
import { PeriodFilter } from './period-filter/period-filter'
import { OutdatedTerminations } from './termination/outdated-terminations'
import { formatPeriod, getHoursReportHref, getStatementUsers } from './utils'

const ORDER_LINKS = [
  { order: 'balance', label: 'Saldo' },
  { order: 'name', label: 'Nome' }
] as const

const OrderNav = ({
  period,
  order: currentOrder
}: Pick<THoursBankReport, 'period' | 'order'>) => (
  <nav aria-label="Ordenar por" className="flex items-center gap-2 text-sm">
    <span aria-hidden="true" className="text-muted-foreground">
      Ordenar por:
    </span>
    {ORDER_LINKS.map(({ order, label }) => (
      <Link
        key={order}
        href={getHoursReportHref({ ...period, order })}
        aria-current={order === currentOrder ? 'page' : undefined}
        className={buttonVariants({
          variant: order === currentOrder ? 'secondary' : 'ghost',
          size: 'sm'
        })}
      >
        {label}
      </Link>
    ))}
  </nav>
)

const EmptyState = ({
  title,
  description
}: {
  title: string
  description?: string
}) => (
  <div>
    <Typography component="p" variant="h6">
      {title}
    </Typography>
    {description && (
      <Typography component="p" variant="base">
        {description}
      </Typography>
    )}
  </div>
)

export const MainContent = ({
  report,
  canEdit,
  companyId
}: {
  report: THoursBankReport
  canEdit: boolean
  companyId: string
}) => (
  <>
    <Header title="Relatório de Horas" />
    <_MainContent className="flex flex-col gap-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <PeriodFilter period={report.period} order={report.order} />
        {report.rows.length > 0 && (
          <BankStatementForm
            period={report.period}
            users={getStatementUsers(report.rows)}
          />
        )}
      </div>
      <ClosingSection report={report} canEdit={canEdit} />
      {report.closing === null && (
        <OutdatedTerminations rows={report.rows} canEdit={canEdit} />
      )}
      {report.rows.length > 0 ? (
        <section
          aria-label={`Saldos de ${formatPeriod(report.period)}`}
          className="@container"
        >
          <AdjustmentProvider defaultDate={report.period.finalDate}>
            <PaymentProvider defaultDate={report.period.finalDate}>
              <HoursReportTable
                rows={report.rows}
                period={report.period}
                previousClosing={report.previousClosing}
                companyId={companyId}
                toolbar={
                  <OrderNav period={report.period} order={report.order} />
                }
                overtimePercentages={report.overtimePercentages}
                payablePercentages={report.payablePercentages}
                adjustments={report.adjustments}
                payments={report.payments}
                editable={canEdit && report.closing === null}
              />
            </PaymentProvider>
          </AdjustmentProvider>
        </section>
      ) : (
        // The start of the bank is a closing without balances, not a company without employees
        !report.closing?.initial && (
          <EmptyState
            title="Nenhum funcionário encontrado"
            description={
              canEdit
                ? 'Cadastre ou importe funcionários do dispositivo para começar'
                : undefined
            }
          />
        )
      )}
    </_MainContent>
  </>
)
