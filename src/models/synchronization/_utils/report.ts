import type {
  PunchReason,
  PunchReasonMapping,
  PunchRecord,
  TInputData,
  User
} from '@/infra/database/types'
import {
  allowsTreatment,
  isSameReasonName,
  toReasonText,
  type TPunchTreatment
} from '@/models/punch-reason/utils'
import type {
  TReportDisregardedRecord,
  TReportPunchRecord,
  TReportUser,
  TTimeCardReportFormat
} from '@/models/time-card-report/types'
import { TIME_CARD_REPORT_FORMAT_LABELS } from '@/models/time-card-report/utils'
import { formatAdmissionDate } from '@/models/user/utils'

import type { TMotiveResolutions, TReportMotive } from '../types'

export type TUserMatches = Map<string, User>

type TPunchKey = Pick<PunchRecord, 'companyId' | 'userId' | 'datetime'>

type TTreatedPunch = TPunchKey & { reason: string }

// The punches imported before the motives keep this text, which an import replaces, and a punch without a motive in the report takes it as its motive
export const getImportedPunchReason = (format: TTimeCardReportFormat): string =>
  `Importada do relatório do ${TIME_CARD_REPORT_FORMAT_LABELS[format]}`

const getDisregardedPunchReason = (format: TTimeCardReportFormat): string =>
  `Desconsiderada no relatório do ${TIME_CARD_REPORT_FORMAT_LABELS[format]}`

// A report prints the same motive in different cases ("Esquecimento", "ESQUECIMENTO"), which is asked once
export const getMotiveKey = (motive: string): string =>
  toReasonText(motive).toLowerCase()

// The CPF identifies the employee even when the device and the report spell the name differently
export const matchUsers = (
  savedUsers: User[],
  reportUsers: TReportUser[]
): TUserMatches => {
  const matches: TUserMatches = new Map()
  const taken = new Set<string>()
  const match = (reportUser: TReportUser, user: User | undefined): void => {
    if (!user || taken.has(user.id) || matches.has(reportUser.name)) return
    matches.set(reportUser.name, user)
    taken.add(user.id)
  }
  for (const reportUser of reportUsers) {
    if (!reportUser.cpf) continue
    match(
      reportUser,
      savedUsers.find(({ cpf }) => cpf === reportUser.cpf)
    )
  }
  for (const reportUser of reportUsers) {
    match(
      reportUser,
      savedUsers.find(
        ({ name, cpf }) =>
          name === reportUser.name &&
          (!cpf || !reportUser.cpf || cpf === reportUser.cpf)
      )
    )
  }
  return matches
}

// An empty field of the report keeps the saved value, and the CPF only fills a missing one, since the
// device's is the employee's account. A readmitted employee keeps the admission of the current contract when the
// report has one of a previous contract (#182)
export const getUsersToUpdate = (
  matches: TUserMatches,
  reportUsers: TReportUser[],
  previousDismissals = new Map<string, string>()
): (Partial<TInputData<User>> & { id: string })[] => {
  const usersToUpdate: (Partial<TInputData<User>> & { id: string })[] = []
  for (const { name, cpf, ...fields } of reportUsers) {
    const user = matches.get(name)
    if (!user) continue
    const previousDismissal = previousDismissals.get(user.id)
    const admissionDate = formatAdmissionDate({
      admissionDate: fields.admissionDate ?? null
    })
    const keepsAdmission =
      !!previousDismissal &&
      !!admissionDate &&
      admissionDate <= previousDismissal
    const changes = Object.fromEntries(
      Object.entries(fields).filter(
        ([key, value]) =>
          value !== null && !(keepsAdmission && key === 'admissionDate')
      )
    ) as Partial<TInputData<User>>
    usersToUpdate.push({
      ...changes,
      id: user.id,
      ...(cpf && !user.cpf && { cpf })
    })
  }
  return usersToUpdate
}

export const getIncludedMotive = (
  record: Pick<TReportPunchRecord, 'reason'>,
  format: TTimeCardReportFormat
): string => record.reason ?? getImportedPunchReason(format)

export const getDisregardedMotive = (
  record: Pick<TReportDisregardedRecord, 'reason'>,
  format: TTimeCardReportFormat
): string => record.reason ?? getDisregardedPunchReason(format)

export const collectMotives = ({
  punchRecords,
  disregardedRecords,
  matches,
  format
}: {
  punchRecords: TReportPunchRecord[]
  disregardedRecords: TReportDisregardedRecord[]
  matches: TUserMatches
  format: TTimeCardReportFormat
}): TReportMotive[] => {
  const motives = new Map<string, TReportMotive>()
  const add = (treatment: TPunchTreatment, motive: string): void => {
    const key = getMotiveKey(motive)
    const id = `${treatment}|${key}`
    if (!motives.has(id)) {
      motives.set(id, { treatment, key, motive: toReasonText(motive) })
    }
  }
  for (const record of punchRecords) {
    if (record.afdDatetime || !matches.has(record.userName)) continue
    add('inclusion', getIncludedMotive(record, format))
  }
  for (const record of disregardedRecords) {
    if (!matches.has(record.userName)) continue
    add('disregard', getDisregardedMotive(record, format))
  }
  return motives.values().toArray()
}

// A motive resolves to the reason saved for it in an earlier import, or else to the reason with its
// name that allows the treatment
export const resolveMotives = ({
  motives,
  reasons,
  mappings,
  resolutions
}: {
  motives: TReportMotive[]
  reasons: PunchReason[]
  mappings: Pick<PunchReasonMapping, 'treatment' | 'motive' | 'reasonId'>[]
  resolutions: TMotiveResolutions
}): {
  reasonsByMotive: Map<string, PunchReason>
  unknownMotives: TReportMotive[]
  chosen: { treatment: TPunchTreatment; motive: string; reasonId: string }[]
} => {
  const reasonsById = new Map(reasons.map((reason) => [reason.id, reason]))
  const reasonsByMotive = new Map<string, PunchReason>()
  const unknownMotives: TReportMotive[] = []
  const chosen: {
    treatment: TPunchTreatment
    motive: string
    reasonId: string
  }[] = []
  for (const reportMotive of motives) {
    const { treatment, key, motive } = reportMotive
    const resolvedId = resolutions[treatment]?.[key]
    const mappedId = mappings.find(
      (mapping) => mapping.treatment === treatment && mapping.motive === key
    )?.reasonId
    const reason = [
      resolvedId && reasonsById.get(resolvedId),
      mappedId && reasonsById.get(mappedId),
      reasons.find((saved) => isSameReasonName(saved.name, motive))
    ].find((candidate) => candidate && allowsTreatment(candidate, treatment))
    if (!reason) {
      unknownMotives.push(reportMotive)
      continue
    }
    reasonsByMotive.set(`${treatment}|${key}`, reason)
    if (resolvedId === reason.id) {
      chosen.push({ treatment, motive: key, reasonId: reason.id })
    }
  }
  return { reasonsByMotive, unknownMotives, chosen }
}

const getPunchKey = ({ companyId, userId, datetime }: TPunchKey): string =>
  `${companyId}|${userId}|${datetime.getTime()}`

// A device punch is never changed, so the import only disregards it; an included punch is only created,
// and the one saved by an earlier import with the generic text takes the reason of the report
export const planPunchRecords = ({
  included,
  disregarded,
  savedRecords,
  legacyReason
}: {
  included: TTreatedPunch[]
  disregarded: TTreatedPunch[]
  savedRecords: PunchRecord[]
  legacyReason: string
}): {
  create: TTreatedPunch[]
  updateReasons: { id: string; reason: string }[]
  disregard: { id: string; reason: string }[]
  unchanged: TPunchKey[]
  skippedDisregards: TPunchKey[]
} => {
  const savedByKey = new Map<string, PunchRecord[]>()
  for (const record of savedRecords) {
    const key = getPunchKey(record)
    savedByKey.set(key, [...(savedByKey.get(key) ?? []), record])
  }
  const plan = {
    create: [] as TTreatedPunch[],
    updateReasons: [] as { id: string; reason: string }[],
    disregard: [] as { id: string; reason: string }[],
    unchanged: [] as TPunchKey[],
    skippedDisregards: [] as TPunchKey[]
  }
  const planned = new Set<string>()

  for (const record of included) {
    const key = getPunchKey(record)
    if (planned.has(key)) continue
    planned.add(key)
    const saved = savedByKey.get(key)
    if (!saved) {
      plan.create.push(record)
      continue
    }
    const legacy = saved.find(
      ({ origin, reason }) => origin === 'included' && reason === legacyReason
    )
    if (legacy && legacy.reason !== record.reason) {
      plan.updateReasons.push({ id: legacy.id, reason: record.reason })
    } else plan.unchanged.push(record)
  }

  for (const record of disregarded) {
    const key = getPunchKey(record)
    if (planned.has(`disregard|${key}`)) continue
    planned.add(`disregard|${key}`)
    const saved = savedByKey.get(key) ?? []
    if (saved.some(({ disregardedAt }) => disregardedAt)) {
      plan.unchanged.push(record)
      continue
    }
    const device = saved.find(({ origin }) => origin === 'device')
    if (!device) {
      plan.skippedDisregards.push(record)
      continue
    }
    plan.disregard.push({ id: device.id, reason: record.reason })
  }

  return plan
}
