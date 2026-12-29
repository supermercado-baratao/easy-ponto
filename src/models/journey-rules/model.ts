import type { JourneyRules, OvertimeBand } from '@/infra/database/types'
import {
  buildAuditEvent,
  formatAuditTime,
  type TAuditActor,
  type TAuditSnapshot
} from '@/models/audit-event/utils'
import { journeyRulesRepository } from '@/repositories/journey-rules-repository'

import {
  companyIdSchema,
  journeyRulesSchema,
  overtimeBandsSchema
} from './schema'
import type {
  TCompanyJourneyRules,
  TJourneyRulesFormData,
  TOvertimeBandsFormData
} from './types'
import { DAY_KINDS } from './utils'

const findByCompanyId = async (
  companyId: string
): Promise<TCompanyJourneyRules> => {
  const id = companyIdSchema.parse(companyId)
  const [journeyRules, overtimeBands] = await Promise.all([
    journeyRulesRepository.findByCompanyId(id),
    journeyRulesRepository.findOvertimeBandsByCompanyId(id)
  ])
  if (!journeyRules) throw new Error(`Journey rules of company ${id} not found`)
  return { journeyRules, overtimeBands }
}

const findOvertimeBands = async (companyId: string): Promise<OvertimeBand[]> =>
  await journeyRulesRepository.findOvertimeBandsByCompanyId(
    companyIdSchema.parse(companyId)
  )

const toRulesSnapshot = (rules: JourneyRules | null): TAuditSnapshot | null =>
  rules && {
    punchTolerance: rules.punchTolerance,
    dailyTolerance: rules.dailyTolerance,
    maxLunch: rules.maxLunch,
    maxContinuousWork: rules.maxContinuousWork,
    minBreak: rules.minBreak,
    minRestBetweenJourneys: rules.minRestBetweenJourneys,
    maxDailyOvertime: rules.maxDailyOvertime,
    maxBreakShift: rules.maxBreakShift,
    maxPaidBreak: rules.maxPaidBreak,
    extraMinutesLimit: rules.extraMinutesLimit,
    extraMinutesMinDays: rules.extraMinutesMinDays
  }

const saveRules = async (
  data: TJourneyRulesFormData,
  actor: TAuditActor
): Promise<JourneyRules> => {
  const validData = journeyRulesSchema.parse(data)
  const before = await journeyRulesRepository.findByCompanyId(
    validData.companyId
  )
  return await journeyRulesRepository.save(validData, (after) =>
    buildAuditEvent({
      actor,
      companyId: after.companyId,
      entityType: 'journey-rules',
      entityId: after.id,
      action: before ? 'update' : 'create',
      summary: 'Regras da jornada',
      before: toRulesSnapshot(before),
      after: toRulesSnapshot(after)
    })
  )
}

// One line per day kind, so the detail compares the bands of each kind
const toBandsSnapshot = (bands: OvertimeBand[]): TAuditSnapshot =>
  Object.fromEntries(
    DAY_KINDS.map((dayKind) => [
      dayKind,
      bands
        .filter((band) => band.dayKind === dayKind)
        .toSorted((a, b) => (a.upTo ?? Infinity) - (b.upTo ?? Infinity))
        .map(({ upTo, percentage }) =>
          upTo === null
            ? `${percentage}% no restante`
            : `${percentage}% até ${formatAuditTime(upTo)}`
        )
        .join(', ') || null
    ])
  )

const saveOvertimeBands = async (
  data: TOvertimeBandsFormData,
  actor: TAuditActor
): Promise<OvertimeBand[]> => {
  const validData = overtimeBandsSchema.parse(data)
  const before = await journeyRulesRepository.findOvertimeBandsByCompanyId(
    validData.companyId
  )
  return await journeyRulesRepository.replaceOvertimeBands(validData, (after) =>
    buildAuditEvent({
      actor,
      companyId: validData.companyId,
      entityType: 'overtime-bands',
      entityId: validData.companyId,
      action: before.length === 0 ? 'create' : 'update',
      summary: 'Percentuais das horas extras',
      before: before.length === 0 ? null : toBandsSnapshot(before),
      after: toBandsSnapshot(after)
    })
  )
}

export const journeyRulesModel = {
  findByCompanyId,
  findOvertimeBands,
  saveRules,
  saveOvertimeBands
}
