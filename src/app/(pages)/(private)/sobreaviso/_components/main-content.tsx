import { Header } from '@/app/components/blocks/header'
import { MonthNavigation } from '@/app/components/blocks/month-navigation'
import { MainContent as _MainContent } from '@/app/components/ui/custom/main-content'
import { dayjs } from '@/infra/dayjs'
import type { TStandbyPeriodRow } from '@/models/standby-period/types'

import { PeriodSheet } from './period-sheet/period-sheet'
import { PeriodsTable } from './periods-table'
import type { TUserOption } from './types'

export const MainContent = ({
  month,
  rows,
  users,
  canEdit
}: {
  month: string
  rows: TStandbyPeriodRow[]
  users: TUserOption[]
  canEdit: boolean
}) => {
  const monthLabel = dayjs(`${month}-01`).format('MMMM [de] YYYY')
  return (
    <>
      <Header title="Sobreaviso e Prontidão">
        {canEdit && <PeriodSheet users={users} />}
      </Header>
      <_MainContent className="flex flex-col gap-6">
        <MonthNavigation month={month} path="/sobreaviso" />
        <p className="max-w-prose text-sm text-muted-foreground">
          O tempo trabalhado no período é jornada. As horas à disposição são as
          que sobram sem o tempo trabalhado, o horário da escala e a refeição da
          prontidão. Elas contam até hoje e ficam fora do saldo do banco de
          horas. A folha paga 1/3 da hora no sobreaviso e 2/3 na prontidão.
        </p>
        {rows.length > 0 ? (
          <PeriodsTable
            label={`Períodos de ${monthLabel}`}
            rows={rows}
            users={users}
            canEdit={canEdit}
          />
        ) : (
          <p className="text-sm text-muted-foreground">
            Nenhum período cadastrado em {monthLabel}
          </p>
        )}
      </_MainContent>
    </>
  )
}
