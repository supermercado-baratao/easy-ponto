import Link from 'next/link'

import { Disclosure } from '@/app/components/ui/custom/disclosure'
import { Badge } from '@/app/components/ui/shadcn/badge'
import type {
  TShiftPatternVersionWithDays,
  TShiftPatternWithVersions
} from '@/infra/database/types'
import { dayjs } from '@/infra/dayjs'
import { minutesToTime } from '@/infra/time'
import type { TRotationMonth } from '@/models/shift-assignment/types'
import { isWeekly, selectVersionInEffect } from '@/models/shift-pattern/utils'

import { CycleTable } from './cycle-table'
import { LinkEmployeesSheet } from './link-employees-sheet/link-employees-sheet'
import type { TLinkableEmployees } from './link-employees-sheet/types'
import { RemoveButton } from './remove-button/remove-button'
import { RotationSection } from './rotation-section'
import { ShiftPatternSheet } from './shift-pattern-sheet/shift-pattern-sheet'
import type { TShiftPatternFormValues } from './shift-pattern-sheet/types'
import {
  getDayFormValues,
  getVariantFormValues
} from './shift-pattern-sheet/utils'
import {
  getCycleSummary,
  getPatternFormValues,
  getShiftPatternElementId,
  getTimesSummary,
  getVersionEndDate,
  getVersionStatus
} from './utils'
import { VariantSummary } from './variant-summary'

const formatDate = (date: string): string => dayjs(date).format('DD/MM/YYYY')

const getVersionFormValues = (
  version: TShiftPatternVersionWithDays
): TShiftPatternFormValues => ({
  cycleLength: String(version.cycleLength),
  preAssignedBreak: String(version.preAssignedBreak),
  rotationStages: String(version.rotationStages),
  ...getDayFormValues(version.days),
  ...getVariantFormValues(version)
})

const formatPeriod = (startDate: string, endDate: string | null): string =>
  endDate
    ? `De ${formatDate(startDate)} a ${formatDate(endDate)}`
    : `A partir de ${formatDate(startDate)}`

const formatUserCount = (count: number): string =>
  count === 1
    ? '1 funcionário segue a escala hoje'
    : `${count} funcionários seguem a escala hoje`

export const ShiftPatternSection = ({
  shiftPattern,
  userCount,
  rotation,
  employees,
  today,
  canEdit
}: {
  shiftPattern: TShiftPatternWithVersions
  userCount: number
  rotation: TRotationMonth[]
  employees: TLinkableEmployees
  today: string
  canEdit: boolean
}) => {
  const titleId = `shift-pattern-${shiftPattern.id}-title`
  const { endDate } = shiftPattern
  const isEnded = endDate !== null && endDate < today
  // A new version takes the times of the latest one, the one a change usually starts from
  const [latestVersion] = shiftPattern.versions
  const hasManyVersions = shiftPattern.versions.length > 1
  const weekly = isWeekly(shiftPattern)
  // A copy starts from the times followed today, without the end and the links of the original
  const copiedVersion = selectVersionInEffect(shiftPattern.versions, today)
  const newVersionButtonId = `shift-pattern-${shiftPattern.id}-new-version`

  return (
    <section
      id={getShiftPatternElementId(shiftPattern.id)}
      aria-labelledby={titleId}
      className="flex flex-col gap-4 rounded-lg border p-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <h2 id={titleId} className="text-base font-medium">
            {shiftPattern.name}
          </h2>
          {shiftPattern.monthlyCompensation && (
            <Badge variant="outline">Compensada no mês</Badge>
          )}
          {shiftPattern.compensatedHolidays && (
            <Badge variant="outline">Feriados compensados</Badge>
          )}
          {shiftPattern.dailyLimit !== null && (
            <Badge variant="outline">
              {`Limite diário de ${minutesToTime(shiftPattern.dailyLimit)}`}
            </Badge>
          )}
          {isEnded && <Badge variant="secondary">Encerrada</Badge>}
          {endDate && !isEnded && (
            <Badge variant="outline">{`Vigente até ${formatDate(endDate)}`}</Badge>
          )}
        </div>
        {canEdit && (
          <div className="flex flex-wrap items-center gap-1">
            {!isEnded && (
              <LinkEmployeesSheet
                shiftPattern={shiftPattern}
                {...employees}
                today={today}
              />
            )}
            {!isEnded && latestVersion && (
              <ShiftPatternSheet
                mode="new-version"
                label={`Nova versão de ${shiftPattern.name}`}
                triggerId={newVersionButtonId}
                description={shiftPattern.name}
                defaultValues={{
                  ...getPatternFormValues(shiftPattern),
                  startDate: today,
                  ...getVersionFormValues(latestVersion)
                }}
              />
            )}
            {copiedVersion && (
              <ShiftPatternSheet
                mode="duplicate"
                label={`Duplicar ${shiftPattern.name}`}
                description={`Uma nova escala com os horários de ${shiftPattern.name}.`}
                defaultValues={{
                  name: `${shiftPattern.name} (cópia)`,
                  kind: shiftPattern.kind,
                  monthlyCompensation: String(shiftPattern.monthlyCompensation),
                  compensatedHolidays: String(
                    !shiftPattern.monthlyCompensation ||
                      shiftPattern.compensatedHolidays
                  ),
                  dailyLimit:
                    shiftPattern.dailyLimit === null
                      ? ''
                      : minutesToTime(shiftPattern.dailyLimit),
                  startDate: today,
                  ...getVersionFormValues(copiedVersion)
                }}
              />
            )}
            <RemoveButton
              id={shiftPattern.id}
              target="shift-pattern"
              label={`Remover ${shiftPattern.name}`}
              title="Remover escala?"
              description={`A escala ${shiftPattern.name} e todas as suas versões serão removidas.`}
            />
          </div>
        )}
      </div>
      <p className="-mt-2 text-sm text-muted-foreground">
        {userCount > 0 ? (
          <Link
            href={`/funcionarios?escala=${shiftPattern.id}`}
            className="text-foreground underline underline-offset-4"
          >
            {formatUserCount(userCount)}
          </Link>
        ) : (
          'Nenhum funcionário segue a escala hoje'
        )}
      </p>
      <Disclosure
        title="Horários"
        summary={copiedVersion && getTimesSummary(copiedVersion, weekly)}
      >
        <RotationSection
          shiftPatternId={shiftPattern.id}
          shiftPatternName={shiftPattern.name}
          months={rotation}
          canEdit={canEdit}
        />
        {shiftPattern.versions.map((version, index) => {
          const versionTitleId = `shift-pattern-version-${version.id}-title`
          const startDate = formatDate(version.startDate)
          const versionEndDate = getVersionEndDate(
            shiftPattern.versions,
            index,
            endDate
          )
          const status = getVersionStatus(version, versionEndDate, today)

          return (
            <section
              key={version.id}
              aria-labelledby={versionTitleId}
              className="flex flex-col gap-3"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-col gap-0.5">
                  <h3 id={versionTitleId} className="text-sm font-medium">
                    {formatPeriod(version.startDate, versionEndDate)}
                    {status && (
                      <span className="font-normal text-muted-foreground">
                        {` · ${status}`}
                      </span>
                    )}
                  </h3>
                  <p className="text-sm text-muted-foreground">
                    {getCycleSummary(version, weekly)}
                  </p>
                  {version.preAssignedBreak && (
                    <Badge variant="outline">Intervalo pré-assinalado</Badge>
                  )}
                  {version.rotationStages > 0 && (
                    <Badge variant="outline">{`Revezamento mensal em ${version.rotationStages} etapas`}</Badge>
                  )}
                </div>
                {canEdit && (
                  <div className="flex items-center gap-1">
                    <ShiftPatternSheet
                      mode="edit-version"
                      label={`Editar a versão de ${startDate} de ${shiftPattern.name}`}
                      description={`${shiftPattern.name}, a partir de ${startDate}`}
                      defaultValues={{
                        ...getPatternFormValues(shiftPattern),
                        versionId: version.id,
                        startDate: version.startDate,
                        ...getVersionFormValues(version)
                      }}
                    />
                    {hasManyVersions && (
                      <RemoveButton
                        id={version.id}
                        target="version"
                        label={`Remover a versão de ${startDate} de ${shiftPattern.name}`}
                        title="Remover versão?"
                        description={`A versão de ${startDate} da escala ${shiftPattern.name} será removida.`}
                        focusAfterRemovalId={newVersionButtonId}
                      />
                    )}
                  </div>
                )}
              </div>
              <CycleTable
                version={version}
                weekly={weekly}
                labelledBy={`${titleId} ${versionTitleId}`}
              />
              <VariantSummary
                version={version}
                weekly={weekly}
                labelledBy={`${titleId} ${versionTitleId}`}
              />
            </section>
          )
        })}
      </Disclosure>
    </section>
  )
}
