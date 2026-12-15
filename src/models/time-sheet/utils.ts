import { DOCUMENT_TYPES } from '@/constants/document-type'
import { CNPJ_LENGTH, CPF_LENGTH } from '@/constants/length'
import type { TCompanyWithDeviceCredentials } from '@/infra/database/types'
import { dayjs } from '@/infra/dayjs'
import { normalizeLeftZeros } from '@/infra/normalize'
import { minutesToTime } from '@/infra/time'
import { getNightMinutes } from '@/models/journey/utils'
import type { TNightWork } from '@/models/journey-regime/utils'
import type { TResolvedDay, TShiftPair } from '@/models/shift-assignment/utils'
import { MINUTES_PER_DAY } from '@/models/shift-pattern/utils'

import type {
  TContractualSchedule,
  TTimeSheetCompany,
  TTimeSheetDay
} from './types'

export const toTimeSheetCompany = (
  company: TCompanyWithDeviceCredentials
): TTimeSheetCompany => {
  const isCnpj = company.tipoDoc !== DOCUMENT_TYPES.cpf
  return {
    name: company.name,
    documentType: isCnpj ? 'cnpj' : 'cpf',
    document: normalizeLeftZeros(
      company.cpfCnpj ?? '',
      isCnpj ? CNPJ_LENGTH : CPF_LENGTH
    ),
    cei: company.cei || null
  }
}

// Brazil has no daylight saving time since 2019 (Decreto 9.772/2019), so the store is always 3 hours behind UTC
export const STORE_UTC_OFFSET = '-0300'

export const formatHhmm = (minutes: number): string =>
  minutesToTime(minutes % MINUTES_PER_DAY).replace(':', '')

// Anexo VI of Portaria 671, record 04: the code has up to 30 characters, enough for 3 pairs
export const getScheduleCode = (pairs: TShiftPair[]): string =>
  pairs
    .map(({ entry, exit }) => `${formatHhmm(entry)}${formatHhmm(exit)}`)
    .join('-')

export const getScheduleMinutes = ({
  pairs,
  nightWork,
  monthlyCompensation
}: {
  pairs: TShiftPair[]
  nightWork: TNightWork | null
  monthlyCompensation: boolean
}): number => {
  const clockMinutes = pairs.reduce(
    (total, { entry, exit }) => total + exit - entry,
    0
  )
  if (!nightWork?.reducedHour) return clockMinutes
  const intervals = pairs.map(({ entry, exit }) => ({
    start: entry,
    end: exit
  }))
  const nightClock = getNightMinutes({
    intervals,
    nightWork: { ...nightWork, reducedHour: false },
    monthlyCompensation
  })
  const nightReduced = getNightMinutes({
    intervals,
    nightWork,
    monthlyCompensation
  })
  return clockMinutes - nightClock + nightReduced
}

const hasSchedule = (schedule: TResolvedDay | null): schedule is TResolvedDay =>
  schedule?.kind === 'work' && schedule.pairs.length > 0

export const getContractualSchedules = (
  days: Pick<TTimeSheetDay, 'schedule'>[],
  nightWork: TNightWork | null
): TContractualSchedule[] => {
  const schedules = new Map<string, TContractualSchedule>()
  for (const { schedule } of days) {
    if (!hasSchedule(schedule)) continue
    const code = getScheduleCode(schedule.pairs)
    if (schedules.has(code)) continue
    schedules.set(code, {
      code,
      pairs: schedule.pairs,
      minutes: getScheduleMinutes({
        pairs: schedule.pairs,
        nightWork,
        monthlyCompensation: schedule.monthlyCompensation
      })
    })
  }
  return schedules.values().toArray()
}

export const getDayScheduleCode = (
  day: Pick<TTimeSheetDay, 'schedule'>
): string | null =>
  hasSchedule(day.schedule) ? getScheduleCode(day.schedule.pairs) : null

// A punch on a day off still asks for a contractual schedule in the AEJ, so it takes the employee's usual one
export const getUsualScheduleCode = (
  days: Pick<TTimeSheetDay, 'schedule'>[]
): string | null => {
  const counts = new Map<string, number>()
  for (const day of days) {
    const code = getDayScheduleCode(day)
    if (code) counts.set(code, (counts.get(code) ?? 0) + 1)
  }
  let usual: string | null = null
  for (const [code, count] of counts) {
    if (!usual || count > counts.get(usual)!) usual = code
  }
  return usual
}

export const formatAejDatetime = (datetime: Date): string =>
  `${dayjs(datetime).format('YYYY-MM-DDTHH:mm')}:00${STORE_UTC_OFFSET}`
