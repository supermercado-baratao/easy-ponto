import { FormCard } from '@/app/components/ui/custom/form'
import { CardContent } from '@/app/components/ui/shadcn/card'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow
} from '@/app/components/ui/shadcn/table'
import type { JourneyRegimeVersion, OvertimeBand } from '@/infra/database/types'
import { minutesToTime } from '@/infra/time'
import { selectRegimeVersionInEffect } from '@/models/journey-regime/utils'

import { RegimeVersionSheet } from './regime-version-sheet'
import { RemoveVersionButton } from './remove-version-button'
import {
  formatAbsenceTreatment,
  formatHolidayTreatment,
  formatHoursBank,
  formatNightWork,
  formatOvertimeDestination,
  formatPaidBreaks,
  formatStartDate,
  formatTerminationNegativeBalance,
  formatWeeklyRests,
  formatWeeks,
  getExceptionLabel,
  getPartTimeOvertimeLabel,
  getPolicyPercentages,
  getWeeklyLimitModeLabel,
  getWeeklyRestLossLabel,
  toFormValues
} from './utils'

const NEW_VERSION_BUTTON_ID = 'journey-regime-new-version'

const getStatus = (
  version: JourneyRegimeVersion,
  versionInEffect: JourneyRegimeVersion | null,
  today: string
): string | undefined => {
  if (version.id === versionInEffect?.id && version.startDate <= today)
    return 'Em vigor'
  if (version.startDate > today) return 'Futura'
}

export const JourneyRegimeCard = ({
  versions,
  overtimeBands,
  today
}: {
  versions: JourneyRegimeVersion[]
  overtimeBands: OvertimeBand[]
  today: string
}) => {
  const percentages = getPolicyPercentages(overtimeBands, versions)
  const versionInEffect = selectRegimeVersionInEffect(versions, today)
  const hasManyVersions = versions.length > 1

  return (
    <FormCard
      title="Regime de jornada"
      description="Os limites da jornada, os descansos, o destino da hora extra, a base e o prazo do banco de horas, os tratamentos da falta injustificada e do feriado trabalhado, o que tira o descanso semanal remunerado, o trabalho noturno e as pausas remuneradas que a lei, a convenção ou o acordo coletivo definem, a partir de cada data. A central de pendências avisa das escalas que passam dos limites, inclusive o de horas no feriado. Confirme os valores com a contabilidade."
      className="h-fit lg:col-span-2"
    >
      <CardContent className="flex flex-col gap-4">
        <div className="flex justify-end">
          {versionInEffect && (
            <RegimeVersionSheet
              triggerId={NEW_VERSION_BUTTON_ID}
              defaultValues={{
                ...toFormValues(versionInEffect),
                id: undefined,
                startDate: today
              }}
              percentages={percentages}
            />
          )}
        </div>
        <Table aria-label="Versões do regime de jornada">
          <TableHeader>
            <TableRow>
              <TableHead>A partir de</TableHead>
              <TableHead>Limite diário</TableHead>
              <TableHead>Limite semanal</TableHead>
              <TableHead>Medido por</TableHead>
              <TableHead>Descansos</TableHead>
              <TableHead>Domingo de descanso a cada</TableHead>
              <TableHead>Hora extra</TableHead>
              <TableHead>Hora extra do tempo parcial</TableHead>
              <TableHead>Banco de horas</TableHead>
              <TableHead>Falta injustificada</TableHead>
              <TableHead>Perda do DSR</TableHead>
              <TableHead>Feriado trabalhado</TableHead>
              <TableHead>Trabalho noturno</TableHead>
              <TableHead>Registro por exceção</TableHead>
              <TableHead>Pausas remuneradas</TableHead>
              <TableHead>Saldo negativo na rescisão</TableHead>
              <TableHead>
                <span className="sr-only">Ações</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {versions.map((version, index) => {
              const startDate = formatStartDate(version)
              const status = getStatus(version, versionInEffect, today)
              return (
                <TableRow key={version.id}>
                  <TableHead scope="row" className="font-normal">
                    <span className="font-mono tabular-nums">{startDate}</span>
                    {status && (
                      <span className="text-muted-foreground">{` · ${status}`}</span>
                    )}
                  </TableHead>
                  <TableCell className="font-mono tabular-nums">
                    {minutesToTime(version.dailyLimit)}
                  </TableCell>
                  <TableCell className="font-mono tabular-nums">
                    {minutesToTime(version.weeklyLimit)}
                  </TableCell>
                  <TableCell>
                    {getWeeklyLimitModeLabel(version.weeklyLimitMode)}
                  </TableCell>
                  <TableCell className="tabular-nums">
                    {formatWeeklyRests(version)}
                  </TableCell>
                  <TableCell>
                    {`${formatWeeks(version.sundayRestInterval)} · mulheres: ${formatWeeks(version.womenSundayRestInterval)}`}
                  </TableCell>
                  <TableCell>
                    {formatOvertimeDestination(version, percentages)}
                  </TableCell>
                  <TableCell>
                    {getPartTimeOvertimeLabel(
                      version.partTimeOvertimeDestination
                    )}
                  </TableCell>
                  <TableCell>{formatHoursBank(version)}</TableCell>
                  <TableCell>{formatAbsenceTreatment(version)}</TableCell>
                  <TableCell>
                    {getWeeklyRestLossLabel(version.weeklyRestLoss)}
                  </TableCell>
                  <TableCell>{formatHolidayTreatment(version)}</TableCell>
                  <TableCell>{formatNightWork(version)}</TableCell>
                  <TableCell>{getExceptionLabel(version)}</TableCell>
                  <TableCell>{formatPaidBreaks(version)}</TableCell>
                  <TableCell>
                    {formatTerminationNegativeBalance(version)}
                  </TableCell>
                  <TableCell>
                    <div className="flex justify-end gap-1">
                      <RegimeVersionSheet
                        label={`Editar a versão de ${startDate}`}
                        description={`Versão de ${startDate}`}
                        defaultValues={toFormValues(version)}
                        percentages={percentages}
                      />
                      {hasManyVersions && (
                        <RemoveVersionButton
                          id={version.id}
                          startDate={startDate}
                          isOldest={index === versions.length - 1}
                          focusAfterRemovalId={NEW_VERSION_BUTTON_ID}
                        />
                      )}
                    </div>
                  </TableCell>
                </TableRow>
              )
            })}
          </TableBody>
        </Table>
      </CardContent>
    </FormCard>
  )
}
