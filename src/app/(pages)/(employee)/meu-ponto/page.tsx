import Link from 'next/link'

import { MonthNavigation } from '@/app/components/blocks/month-navigation'
import { PunchRecordsTable } from '@/app/components/blocks/punch-records-table'
import { Typography } from '@/app/components/ui/custom/typography'
import { buttonVariants } from '@/app/components/ui/shadcn/button'
import { CHANGE_PASSWORD_PATH, EMPLOYEE_HOME_PATH } from '@/entry/session'

import { BankStatementButton } from './_components/bank-statement-button/bank-statement-button'
import { DayRequestMenu } from './_components/employee-requests/day-request-menu'
import { MyRequests } from './_components/employee-requests/my-requests'
import { RestSwapButton } from './_components/employee-requests/rest-swap-button'
import { MonthTotals } from './_components/month-totals'
import { TimeSheetButton } from './_components/time-sheet-button/time-sheet-button'
import { MySignatures } from './_components/time-sheet-signatures/my-signatures'
import { getEmployeeHomePageData } from './data'

const EmployeeHome = async ({ searchParams }: PageProps<'/meu-ponto'>) => {
  const { mes } = await searchParams
  const {
    name,
    companyName,
    month,
    journey,
    bankClosings,
    signatures,
    requests
  } = await getEmployeeHomePageData({
    month: Array.isArray(mes) ? mes[0] : mes
  })

  return (
    <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-6 px-4 py-6 sm:px-6 sm:py-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-col gap-2">
          <Typography component="h1" variant="h4">
            Olá, {name}
          </Typography>
          <Typography component="p" variant="base" muted>
            Seus registros de ponto em {companyName}
          </Typography>
        </div>
        <Link
          href={CHANGE_PASSWORD_PATH}
          className={buttonVariants({ variant: 'outline' })}
        >
          Trocar senha
        </Link>
      </div>
      {journey ? (
        <>
          {signatures.length > 0 && <MySignatures signatures={signatures} />}
          <div className="flex flex-wrap items-center justify-between gap-4">
            <MonthNavigation month={month} path={EMPLOYEE_HOME_PATH} />
            <TimeSheetButton month={month} />
          </div>
          <MonthTotals
            totals={journey.totals}
            overtimePercentages={journey.overtimePercentages}
          />
          {/* The table's scroll area is already the region named by the heading */}
          <section className="flex flex-col gap-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 id="month-records-title" className="text-base font-medium">
                Registros do mês
              </h3>
              {requests && requests.restSwap.restDates.length > 0 && (
                <RestSwapButton
                  restDates={requests.restSwap.restDates}
                  newRestDates={requests.restSwap.newRestDates}
                />
              )}
            </div>
            <PunchRecordsTable
              days={journey.days}
              justifications={journey.justifications}
              overtimePercentages={journey.overtimePercentages}
              labelledBy="month-records-title"
              renderActions={
                requests?.canRequest
                  ? ({ date }) => {
                      // A day still to come has no punch to include
                      const reasons =
                        date <= requests.today ? requests.punchReasons : []
                      const newRestDates = requests.restSwap.restDates.includes(
                        date
                      )
                        ? requests.restSwap.newRestDates
                        : null
                      return newRestDates ||
                        reasons.length > 0 ||
                        requests.justificationTypes.length > 0 ? (
                        <DayRequestMenu
                          date={date}
                          reasons={reasons}
                          types={requests.justificationTypes}
                          newRestDates={newRestDates}
                        />
                      ) : null
                    }
                  : undefined
              }
            />
          </section>
          {requests && (
            <MyRequests
              requests={requests.mine}
              canRequest={requests.canRequest}
            />
          )}
          {bankClosings.length > 0 && (
            <section
              aria-labelledby="bank-statement-title"
              className="flex flex-col gap-3"
            >
              <h3 id="bank-statement-title" className="text-base font-medium">
                Extrato do banco de horas
              </h3>
              <BankStatementButton closings={bankClosings} />
            </section>
          )}
        </>
      ) : (
        <div>
          <Typography component="p" variant="h6">
            Cadastro de funcionário não encontrado
          </Typography>
          <Typography component="p" variant="base">
            Peça ao administrador da empresa para conferir o seu cadastro
          </Typography>
        </div>
      )}
    </main>
  )
}

export default EmployeeHome
