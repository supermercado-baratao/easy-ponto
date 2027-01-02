import { SettingsSection } from '@/app/components/ui/custom/settings'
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
  formatHoursBank,
  formatOvertimeDestination,
  formatStartDate,
  formatWeeklyRests,
  getPolicyPercentages,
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

export const RegimeVersions = ({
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
  const otherVersions = versions.map((version) => ({
    label: `A partir de ${formatStartDate(version)}`,
    values: toFormValues(version)
  }))
  const hasManyVersions = versions.length > 1

  return (
    <SettingsSection
      title="Versões"
      description="Cada versão vale a partir da sua data. Abra uma para ver e editar o banco de horas, as faltas, os feriados, o trabalho noturno e as pausas remuneradas."
      action={
        versionInEffect && (
          <RegimeVersionSheet
            triggerId={NEW_VERSION_BUTTON_ID}
            defaultValues={{
              ...toFormValues(versionInEffect),
              id: undefined,
              startDate: today
            }}
            percentages={percentages}
            otherVersions={otherVersions}
          />
        )
      }
    >
      <div className="@container">
        <Table stacked="wide" aria-label="Versões do regime de jornada">
          <TableHeader>
            <TableRow>
              <TableHead>A partir de</TableHead>
              <TableHead>Limite diário</TableHead>
              <TableHead>Limite semanal</TableHead>
              <TableHead>Descansos</TableHead>
              <TableHead>Hora extra</TableHead>
              <TableHead>Banco de horas</TableHead>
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
                  <TableCell
                    label="Limite diário"
                    className="font-mono tabular-nums"
                  >
                    {minutesToTime(version.dailyLimit)}
                  </TableCell>
                  <TableCell
                    label="Limite semanal"
                    className="font-mono tabular-nums"
                  >
                    {minutesToTime(version.weeklyLimit)}
                  </TableCell>
                  <TableCell label="Descansos" className="tabular-nums">
                    {formatWeeklyRests(version)}
                  </TableCell>
                  <TableCell label="Hora extra">
                    {formatOvertimeDestination(version, percentages)}
                  </TableCell>
                  <TableCell label="Banco de horas">
                    {formatHoursBank(version)}
                  </TableCell>
                  <TableCell corner>
                    <div className="flex justify-end gap-1">
                      <RegimeVersionSheet
                        label={`Editar a versão de ${startDate}`}
                        description={`Versão de ${startDate}.`}
                        defaultValues={toFormValues(version)}
                        percentages={percentages}
                        otherVersions={otherVersions}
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
      </div>
    </SettingsSection>
  )
}
