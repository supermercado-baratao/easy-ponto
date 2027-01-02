import { cn } from 'cn'
import Link from 'next/link'
import type { ReactNode } from 'react'

import { Header } from '@/app/components/blocks/header'
import { PeriodSpreadsheetButton } from '@/app/components/blocks/period-spreadsheet-button'
import { PrintButton } from '@/app/components/blocks/print-button'
import { UsersFilter } from '@/app/components/blocks/users-filter'
import { FieldInput } from '@/app/components/ui/custom/field-input/field-input'
import { MainContent as _MainContent } from '@/app/components/ui/custom/main-content'
import { Typography } from '@/app/components/ui/custom/typography'
import { Label } from '@/app/components/ui/shadcn/label'
import {
  Table,
  TableBody,
  TableCell,
  TableFooter,
  TableHead,
  TableHeader,
  TableRow
} from '@/app/components/ui/shadcn/table'
import {
  ABSENTEEISM_COLUMNS,
  formatDate,
  formatMonth,
  getHolidayWorkNote,
  getJustificationColumns
} from '@/app/utils/absenteeism'
import { formatPeriod } from '@/app/utils/period-totals'
import { PRINTED_TABLE_CONTAINER } from '@/app/utils/print'
import { getPunchRecordsHref } from '@/app/utils/punch-record'
import { STICKY_COLUMN_CLASS_NAME } from '@/app/utils/table'
import { minutesToTime } from '@/infra/time'
import type { TAbsenteeismValues } from '@/models/absenteeism/types'

import type { TAbsenteeismPageData } from './types'

const NUMBER_CELL = 'font-mono tabular-nums'

const Section = ({
  id,
  title,
  description,
  children
}: {
  id: string
  title: string
  description?: string
  children: ReactNode
}) => (
  <section aria-labelledby={id} className="flex flex-col gap-3">
    <Typography id={id} component="h3" variant="h6">
      {title}
    </Typography>
    {description && (
      <p className="max-w-3xl text-sm text-muted-foreground">{description}</p>
    )}
    {children}
  </section>
)

const ValueCells = ({ values }: { values: TAbsenteeismValues }) =>
  ABSENTEEISM_COLUMNS.map(({ key, label, getValue }) => (
    <TableCell key={key} label={label} className={NUMBER_CELL}>
      {getValue(values)}
    </TableCell>
  ))

const ValueHeaders = () =>
  ABSENTEEISM_COLUMNS.map(({ key, label }) => (
    <TableHead key={key}>{label}</TableHead>
  ))

const EmptyMessage = ({ children }: { children: ReactNode }) => (
  <Typography component="p" variant="base">
    {children}
  </Typography>
)

export const MainContent = ({
  report,
  positions,
  groups,
  jobFunctions,
  filters
}: TAbsenteeismPageData) => {
  const period = formatPeriod(report.period)
  const justificationColumns = getJustificationColumns(
    report.justificationTypes
  )
  const getUserLink = (userId: string, name: string) => (
    <Link
      href={getPunchRecordsHref({ userId, ...report.period })}
      className="underline-offset-4 hover:underline"
    >
      <span className="sr-only">Registros de ponto de </span>
      {name}
    </Link>
  )

  return (
    <>
      <Header title="Absenteísmo">
        <div className="flex flex-wrap gap-2">
          <PeriodSpreadsheetButton
            action="/api/downloads/absenteeism"
            period={report.period}
            filters={filters}
          />
          <PrintButton iconOnlyOnPhones />
        </div>
      </Header>
      <_MainContent className="flex flex-col gap-8">
        <div className="print:hidden">
          <UsersFilter
            path="/absenteismo"
            positions={positions}
            groups={groups}
            jobFunctions={jobFunctions}
            filters={{ ...filters, ...report.period }}
          >
            <div className="grid gap-3">
              <Label htmlFor="inicio">Início</Label>
              <FieldInput
                id="inicio"
                name="inicio"
                type="date"
                required
                defaultValue={report.period.initialDate}
                className="w-full sm:w-36"
              />
            </div>
            <div className="grid gap-3">
              <Label htmlFor="fim">Fim</Label>
              <FieldInput
                id="fim"
                name="fim"
                type="date"
                required
                defaultValue={report.period.finalDate}
                className="w-full sm:w-36"
              />
            </div>
          </UsersFilter>
        </div>
        <div className="flex flex-col gap-2">
          <Typography component="h2" variant="h6">
            {period}
          </Typography>
          <p className="max-w-3xl text-sm text-muted-foreground">
            A taxa de absenteísmo é o total de ausências dividido pela carga
            prevista. As ausências são as faltas injustificadas, os atrasos, as
            saídas antecipadas e as justificativas dos tipos que contam como
            ausência, marcados em Tipos de Justificativa. Os valores são
            calculados até ontem, e os funcionários sem controle de jornada
            ficam de fora.
          </p>
        </div>
        {report.rows.length > 0 ? (
          <>
            <Section id="absenteeism-months" title="Por mês">
              <div className="@container">
                <Table
                  stacked="narrow"
                  aria-label="Absenteísmo por mês"
                  containerProps={PRINTED_TABLE_CONTAINER}
                >
                  <TableHeader>
                    <TableRow>
                      <TableHead>Mês</TableHead>
                      <ValueHeaders />
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {report.months.map((month) => (
                      <TableRow key={month.month}>
                        <TableHead
                          scope="row"
                          className="font-normal first-letter:uppercase"
                        >
                          {formatMonth(month.month)}
                        </TableHead>
                        <ValueCells values={month} />
                      </TableRow>
                    ))}
                  </TableBody>
                  <TableFooter>
                    <TableRow>
                      <TableHead
                        scope="row"
                        className={STICKY_COLUMN_CLASS_NAME}
                      >
                        Total
                      </TableHead>
                      <ValueCells values={report.total} />
                    </TableRow>
                  </TableFooter>
                </Table>
              </div>
            </Section>
            <Section id="absenteeism-users" title="Por funcionário">
              <div className="@container">
                <Table
                  stacked="narrow"
                  aria-label="Absenteísmo por funcionário"
                  containerProps={PRINTED_TABLE_CONTAINER}
                >
                  <TableHeader>
                    <TableRow>
                      <TableHead className={STICKY_COLUMN_CLASS_NAME}>
                        Funcionário
                      </TableHead>
                      <ValueHeaders />
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {report.rows.map((row) => (
                      <TableRow key={row.userId}>
                        <TableHead
                          scope="row"
                          className={cn(
                            'font-normal',
                            STICKY_COLUMN_CLASS_NAME
                          )}
                        >
                          {getUserLink(row.userId, row.name)}
                        </TableHead>
                        <ValueCells values={row} />
                      </TableRow>
                    ))}
                  </TableBody>
                  <TableFooter>
                    <TableRow>
                      <TableHead
                        scope="row"
                        className={STICKY_COLUMN_CLASS_NAME}
                      >
                        Total
                      </TableHead>
                      <ValueCells values={report.total} />
                    </TableRow>
                  </TableFooter>
                </Table>
              </div>
            </Section>
            <Section
              id="absenteeism-groups"
              title="Por grupo"
              description="Cada grupo soma os funcionários dos grupos de dentro dele. Quem está em mais de um grupo conta em cada um, então a soma dos grupos pode passar do total."
            >
              {report.groups.length > 0 ? (
                <div className="@container">
                  <Table
                    stacked="narrow"
                    aria-label="Absenteísmo por grupo"
                    containerProps={PRINTED_TABLE_CONTAINER}
                  >
                    <TableHeader>
                      <TableRow>
                        <TableHead className={STICKY_COLUMN_CLASS_NAME}>
                          Grupo
                        </TableHead>
                        <TableHead>Funcionários</TableHead>
                        <ValueHeaders />
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {report.groups.map((group) => (
                        <TableRow key={group.groupId}>
                          <TableHead
                            scope="row"
                            className={cn(
                              'font-normal',
                              STICKY_COLUMN_CLASS_NAME
                            )}
                          >
                            {group.label}
                          </TableHead>
                          <TableCell
                            label="Funcionários"
                            className={NUMBER_CELL}
                          >
                            {group.users}
                          </TableCell>
                          <ValueCells values={group} />
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              ) : (
                <EmptyMessage>
                  Nenhum funcionário do período está em um grupo.
                </EmptyMessage>
              )}
            </Section>
            <Section
              id="absenteeism-justifications"
              title="Justificativas por tipo"
              description="Os dias inteiros são os dias em que a justificativa cobriu toda a escala. As horas somam o tempo da escala que cada tipo cobriu, em dias inteiros ou em parte deles."
            >
              {report.justificationRows.length > 0 ? (
                <div className="@container">
                  <Table
                    stacked="narrow"
                    aria-label="Justificativas por tipo"
                    containerProps={PRINTED_TABLE_CONTAINER}
                  >
                    <TableHeader>
                      <TableRow>
                        <TableHead className={STICKY_COLUMN_CLASS_NAME}>
                          Funcionário
                        </TableHead>
                        {justificationColumns.map(({ key, label }) => (
                          <TableHead key={key}>{label}</TableHead>
                        ))}
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {report.justificationRows.map((row) => (
                        <TableRow key={row.userId}>
                          <TableHead
                            scope="row"
                            className={cn(
                              'font-normal',
                              STICKY_COLUMN_CLASS_NAME
                            )}
                          >
                            {getUserLink(row.userId, row.name)}
                          </TableHead>
                          {justificationColumns.map(
                            ({ key, label, getValue }) => (
                              <TableCell
                                key={key}
                                label={label}
                                className={NUMBER_CELL}
                              >
                                {getValue(row.types)}
                              </TableCell>
                            )
                          )}
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              ) : (
                <EmptyMessage>Nenhuma justificativa no período.</EmptyMessage>
              )}
            </Section>
            <Section
              id="absenteeism-holidays"
              title="Feriados com marcações"
              description="Quem bateu o ponto em cada feriado do período. No feriado compensado, coberto pelo pagamento da escala 12x36, o dia é de trabalho normal."
            >
              {report.holidays.length > 0 ? (
                <div className="@container">
                  <Table
                    aria-label="Feriados com marcações"
                    containerProps={PRINTED_TABLE_CONTAINER}
                  >
                    <TableHeader>
                      <TableRow>
                        <TableHead>Feriado</TableHead>
                        <TableHead>Funcionário</TableHead>
                        <TableHead>Horas trabalhadas</TableHead>
                        <TableHead>Observação</TableHead>
                      </TableRow>
                    </TableHeader>
                    {report.holidays.map(({ date, name, users }) => (
                      <TableBody
                        key={date}
                        // Each holiday has its body, whose last row loses the border that separates it from the next
                        className="border-b last:border-b-0"
                      >
                        {users.map((user, index) => (
                          <TableRow key={user.userId}>
                            {index === 0 && (
                              <TableHead
                                scope="rowgroup"
                                rowSpan={users.length}
                                className="align-top font-normal"
                              >
                                {`${formatDate(date)} · ${name}`}
                              </TableHead>
                            )}
                            <TableCell>
                              {getUserLink(user.userId, user.name)}
                            </TableCell>
                            <TableCell className={NUMBER_CELL}>
                              {minutesToTime(user.minutes)}
                            </TableCell>
                            <TableCell>
                              {getHolidayWorkNote(user.compensated)}
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    ))}
                  </Table>
                </div>
              ) : (
                <EmptyMessage>
                  Ninguém bateu o ponto em um feriado do período.
                </EmptyMessage>
              )}
            </Section>
          </>
        ) : (
          <EmptyMessage>
            Nenhum funcionário com dias calculados no período.
          </EmptyMessage>
        )}
      </_MainContent>
    </>
  )
}
