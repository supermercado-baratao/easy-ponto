import type {
  HoursBankAdjustment,
  HoursBankClosing,
  HoursBankPayment
} from '@/infra/database/types'
import { dayjs } from '@/infra/dayjs'
import type { TJourneyDay, TOvertime } from '@/models/journey/types'
import {
  getLostHolidays,
  getLostRestWeeks,
  getWeekStart,
  isSalaryAbsence,
  mergeByPercentage,
  sumExcused,
  UNBANDED_PERCENTAGE
} from '@/models/journey/utils'
import {
  getBankExpiryDate,
  getOvertimePolicy,
  HOLIDAY_PAY_PERCENTAGE,
  MIN_COMPENSATION_RATIO,
  selectRegimeVersionInEffect,
  type THoursBankUse,
  type TTerminationNegativeBalance,
  usesHoursBank
} from '@/models/journey-regime/utils'
import type { TPunchRecordPeriod } from '@/models/punch-record/types'

import type {
  TBankLedger,
  TBankLot,
  TBankMonth,
  TBankRegime,
  TBankStatementTotals,
  THoursBankOrder,
  THoursBankRow,
  TOddPunchUser,
  TTerminationSettlement
} from './types'

export const HOURS_BANK_ORDERS = ['balance', 'name'] as const

const DATE_FORMAT = 'YYYY-MM-DD'

// Portaria MTE 2.041/2026: the balance made until 15/12/2026 follows the agreement that created the bank
export const BANK_TRANSITION_DATE = '2026-12-16'

type TJourneyTotals = Pick<
  THoursBankRow,
  | 'absence'
  | 'salaryAbsence'
  | 'salaryAbsenceDays'
  | 'lostWeeklyRests'
  | 'lostHolidays'
  | 'holidayRest'
  | 'suppressedBreak'
  | 'suppressedRest'
  | 'night'
  | 'lateness'
  | 'earlyLeave'
  | 'compensation'
  | 'overtime'
>

// The absence discounted from the salary leaves the bank, and the accountant gets it apart (#136)
export const sumJourneys = (days: TJourneyDay[]): TJourneyTotals => {
  const totals: TJourneyTotals = {
    absence: 0,
    salaryAbsence: 0,
    salaryAbsenceDays: 0,
    lostWeeklyRests: getLostRestWeeks(days).length,
    lostHolidays: getLostHolidays(days),
    holidayRest: 0,
    suppressedBreak: 0,
    suppressedRest: 0,
    night: [],
    lateness: 0,
    earlyLeave: 0,
    compensation: 0,
    overtime: []
  }
  for (const { journey } of days) {
    if (isSalaryAbsence(journey)) {
      totals.salaryAbsence += journey.absence
      totals.salaryAbsenceDays += 1
    } else {
      totals.absence += journey.absence
    }
    // The time justified by a type that discounts it from the salary goes with these absences (#290)
    totals.salaryAbsence += sumExcused(journey.salaryJustified)
    if (journey.salaryJustifiedDay) totals.salaryAbsenceDays += 1
    totals.holidayRest += journey.holidayRest
    totals.suppressedBreak += journey.suppressedBreak
    totals.suppressedRest += journey.suppressedRest
    totals.night = mergeByPercentage(totals.night, journey.night)
    totals.lateness += journey.lateness
    totals.earlyLeave += journey.earlyLeave
    totals.compensation += journey.compensation
    totals.overtime = mergeByPercentage(totals.overtime, journey.overtime)
  }
  return totals
}

const DEFAULT_BANK_REGIME: Omit<TBankRegime, 'startDate'> = {
  overtimeDestination: 'bank',
  overtimePolicies: [],
  bankDeadlineMode: null,
  bankDeadlineMonths: null,
  bankDeadlineDays: null,
  bankCeiling: null,
  bankFloor: null,
  partTimeOvertimeDestination: 'pay'
}

// CLT art. 58-A, § 5º: the part-time overtime is compensated until the end of the week after it
const getFollowingSunday = (date: string): string =>
  dayjs(getWeekStart(date)).add(13, 'day').format(DATE_FORMAT)

const resolveOvertimePolicy = ({
  regime,
  percentage,
  partTime,
  date
}: {
  regime: Omit<TBankRegime, 'startDate'>
  percentage: number
  partTime: boolean
  date: string
}): { paid: boolean; ratio: number; expiryDate?: string } =>
  partTime
    ? {
        paid: regime.partTimeOvertimeDestination !== 'next-week',
        ratio: MIN_COMPENSATION_RATIO,
        expiryDate: getFollowingSunday(date)
      }
    : getOvertimePolicy(regime, percentage)

export type TBankDay = {
  date: string
  journey: Pick<
    TJourneyDay['journey'],
    'absence' | 'lateness' | 'compensation' | 'overtime'
  > &
    Partial<Pick<TJourneyDay['journey'], 'earlyLeave'>> &
    Partial<
      Pick<
        TJourneyDay['journey'],
        'absenceTreatment' | 'holidayTreatment' | 'holidayRest'
      >
    >
}

type TBankEntry = {
  date: string
  overtime: TOvertime
  // The worked holiday paid in double skips the overtime destination (Lei 605/1949, art. 9º)
  paid: TOvertime
  holidayRest: number
  debit: number
  adjustment: number
  payment: number
}

export type TBankPayment = Pick<HoursBankPayment, 'date' | 'minutes'>

const toEntries = (
  days: TBankDay[],
  adjustments: Pick<HoursBankAdjustment, 'date' | 'minutes'>[],
  payments: TBankPayment[]
): TBankEntry[] => {
  const entries = new Map<string, TBankEntry>()
  const getEntry = (date: string): TBankEntry => {
    const entry = entries.get(date) ?? {
      date,
      overtime: [],
      paid: [],
      holidayRest: 0,
      debit: 0,
      adjustment: 0,
      payment: 0
    }
    entries.set(date, entry)
    return entry
  }
  for (const { date, journey } of days) {
    const entry = getEntry(date)
    if (journey.holidayTreatment === 'pay') {
      entry.paid = mergeByPercentage(entry.paid, journey.overtime)
    } else {
      entry.overtime = mergeByPercentage(entry.overtime, journey.overtime)
    }
    entry.holidayRest += journey.holidayRest ?? 0
    const absence = isSalaryAbsence({
      absence: journey.absence,
      absenceTreatment: journey.absenceTreatment ?? null
    })
      ? 0
      : journey.absence
    entry.debit +=
      absence +
      journey.lateness +
      (journey.earlyLeave ?? 0) +
      journey.compensation
  }
  for (const { date, minutes } of adjustments)
    getEntry(date).adjustment += minutes
  for (const { date, minutes } of payments) getEntry(date).payment += minutes
  return entries
    .values()
    .toArray()
    .toSorted((a, b) => a.date.localeCompare(b.date))
}

export type TBankMovement = { date: string; credit: number; debit: number }

// The AEJ lists the movements of each day in the bank (Portaria 671, Anexo VI, record 07), with the
// hours banked at the ratio of the regime, as the ledger credits them (#143)
export const getBankMovements = ({
  days,
  adjustments,
  payments = [],
  regimeVersions,
  partTime = false
}: {
  days: TBankDay[]
  adjustments: Pick<HoursBankAdjustment, 'date' | 'minutes'>[]
  payments?: TBankPayment[]
  regimeVersions: TBankRegime[]
  partTime?: boolean
}): TBankMovement[] =>
  toEntries(days, adjustments, payments)
    .map(({ date, overtime, holidayRest, debit, adjustment, payment }) => {
      const regime =
        selectRegimeVersionInEffect(regimeVersions, date) ?? DEFAULT_BANK_REGIME
      let credit = holidayRest + Math.max(adjustment, 0)
      for (const { percentage, minutes } of overtime) {
        const { paid, ratio } = resolveOvertimePolicy({
          regime,
          percentage,
          partTime,
          date
        })
        if (!paid) credit += Math.round(minutes * ratio)
      }
      return {
        date,
        credit,
        debit: debit + Math.max(-adjustment, 0) + payment
      }
    })
    .filter(({ credit, debit }) => credit > 0 || debit > 0)

const sumLots = (lots: TBankLot[]): number =>
  lots.reduce((total, { minutes }) => total + minutes, 0)

export const splitIntoMonths = ({
  initialDate,
  finalDate
}: TPunchRecordPeriod): TPunchRecordPeriod[] => {
  const months: TPunchRecordPeriod[] = []
  let start = initialDate
  while (start <= finalDate) {
    const monthEnd = dayjs(start).endOf('month').format(DATE_FORMAT)
    const [end] = [monthEnd, finalDate].toSorted((a, b) => a.localeCompare(b))
    months.push({ initialDate: start, finalDate: end })
    start = dayjs(end).add(1, 'day').format(DATE_FORMAT)
  }
  return months
}

const toEmptyMonth = (
  { initialDate, finalDate }: TPunchRecordPeriod,
  balance: number
): Required<TBankMonth> => ({
  initialDate,
  finalDate,
  previousBalance: balance,
  credit: 0,
  debit: 0,
  adjustment: 0,
  expired: 0,
  overCeiling: 0,
  underFloor: 0,
  paid: 0,
  balance
})

export const runBankLedger = ({
  previousBalance,
  previousLots,
  days,
  adjustments,
  payments = [],
  regimeVersions,
  initialDate,
  finalDate,
  partTime = false
}: {
  previousBalance: number
  previousLots: TBankLot[]
  days: TBankDay[]
  adjustments: Pick<HoursBankAdjustment, 'date' | 'minutes'>[]
  payments?: TBankPayment[]
  regimeVersions: TBankRegime[]
  initialDate: string
  finalDate: string
  partTime?: boolean
}): TBankLedger => {
  const getRegime = (date: string): Omit<TBankRegime, 'startDate'> =>
    selectRegimeVersionInEffect(regimeVersions, date) ?? DEFAULT_BANK_REGIME
  let lots = previousLots
    .map((lot) => ({ ...lot }))
    .toSorted((a, b) => a.date.localeCompare(b.date))
  let debt = Math.min(previousBalance - sumLots(lots), 0)
  let banked = 0
  let expired = 0
  let overCeiling = 0
  let underFloor = 0
  let paid = 0
  let payable: TOvertime = []
  const getBalance = (): number => sumLots(lots) + debt
  const periodMonths = splitIntoMonths({ initialDate, finalDate })
  const months =
    periodMonths.length > 0 ? periodMonths : [{ initialDate, finalDate }]
  let month = toEmptyMonth(months[0], getBalance())

  const expireBefore = (date: string): void => {
    lots = lots.filter((lot) => {
      const expiryDate =
        lot.expiryDate ?? getBankExpiryDate(getRegime(lot.date), lot.date)
      if (expiryDate === null || expiryDate >= date) return true
      expired += lot.minutes
      month.expired += lot.minutes
      payable = mergeByPercentage(payable, [
        {
          percentage: lot.percentage,
          minutes: Math.round(lot.minutes / lot.ratio)
        }
      ])
      return false
    })
  }

  const debit = (minutes: number): void => {
    let remaining = minutes
    for (const lot of lots) {
      const used = Math.min(lot.minutes, remaining)
      lot.minutes -= used
      remaining -= used
    }
    lots = lots.filter(({ minutes: lotMinutes }) => lotMinutes > 0)
    debt -= remaining
  }

  const credit = (lot: TBankLot): void => {
    if (lot.minutes < 0) {
      debit(-lot.minutes)
      return
    }
    const paidDebt = Math.min(lot.minutes, -debt)
    debt += paidDebt
    if (lot.minutes > paidDebt) {
      lots.push({ ...lot, minutes: lot.minutes - paidDebt })
    }
  }

  // Like the expired lots, the hours over the ceiling are paid at the amount before the ratio, the newest ones
  // first, since the oldest ones are the first to be compensated (#224)
  const applyCeiling = (ceiling: number): void => {
    let excess = getBalance() - ceiling
    while (excess > 0 && lots.length > 0) {
      const lot = lots.at(-1)!
      const used = Math.min(lot.minutes, excess)
      lot.minutes -= used
      excess -= used
      overCeiling += used
      month.overCeiling += used
      payable = mergeByPercentage(payable, [
        { percentage: lot.percentage, minutes: Math.round(used / lot.ratio) }
      ])
      if (lot.minutes === 0) lots.pop()
    }
  }

  // The editor pays the oldest hours, the next ones to expire, at the amount before the ratio (#286). The model
  // refuses a payment over the balance, and a payment whose hours a later change took away pays only the hours left
  const pay = (minutes: number): void => {
    let remaining = minutes
    for (const lot of lots) {
      const used = Math.min(lot.minutes, remaining)
      if (used === 0) continue
      lot.minutes -= used
      remaining -= used
      paid += used
      month.paid += used
      payable = mergeByPercentage(payable, [
        { percentage: lot.percentage, minutes: Math.round(used / lot.ratio) }
      ])
    }
    lots = lots.filter(({ minutes: lotMinutes }) => lotMinutes > 0)
  }

  const applyFloor = (floor: number): void => {
    if (debt >= -floor) return
    underFloor += -floor - debt
    month.underFloor += -floor - debt
    debt = -floor
  }

  const processEntry = ({
    date,
    overtime,
    paid,
    holidayRest,
    debit: debitMinutes,
    adjustment,
    payment
  }: TBankEntry): void => {
    expireBefore(date)
    payable = mergeByPercentage(payable, paid)
    // An expired day off of a worked holiday is paid in double, like one never given
    if (holidayRest > 0) {
      month.credit += holidayRest
      credit({
        date,
        percentage: HOLIDAY_PAY_PERCENTAGE,
        ratio: MIN_COMPENSATION_RATIO,
        minutes: holidayRest
      })
    }
    for (const { percentage, minutes } of overtime) {
      const { paid, ratio, expiryDate } = resolveOvertimePolicy({
        regime: getRegime(date),
        percentage,
        partTime,
        date
      })
      if (paid) {
        payable = mergeByPercentage(payable, [{ percentage, minutes }])
        continue
      }
      const bankMinutes = Math.round(minutes * ratio)
      banked += bankMinutes
      month.credit += bankMinutes
      credit({
        date,
        percentage,
        ratio,
        minutes: bankMinutes,
        ...(expiryDate && { expiryDate })
      })
    }
    month.adjustment += adjustment
    month.debit += debitMinutes
    credit({
      date,
      percentage: UNBANDED_PERCENTAGE,
      ratio: MIN_COMPENSATION_RATIO,
      minutes: adjustment
    })
    debit(debitMinutes)
    if (payment > 0) pay(payment)
    const { bankCeiling, bankFloor } = getRegime(date)
    if (bankCeiling !== null) applyCeiling(bankCeiling)
    if (bankFloor !== null) applyFloor(bankFloor)
  }

  const ledgerMonths: TBankMonth[] = []
  // A lot leaves the balance in the month its deadline ends, like it leaves the period at its end
  const closeMonth = (): void => {
    expireBefore(dayjs(month.finalDate).add(1, 'day').format(DATE_FORMAT))
    ledgerMonths.push({ ...month, balance: getBalance() })
  }
  // An entry outside the period goes to the closest month, so the months still sum to the period
  const entriesByMonth = Map.groupBy(
    toEntries(days, adjustments, payments),
    ({ date }) =>
      Math.max(
        months.findLastIndex(({ initialDate: start }) => start <= date),
        0
      )
  )
  for (const [index, monthPeriod] of months.entries()) {
    if (index > 0) month = toEmptyMonth(monthPeriod, getBalance())
    const monthEntries = entriesByMonth.get(index) ?? []
    for (const entry of monthEntries) processEntry(entry)
    closeMonth()
  }

  return {
    banked,
    expired,
    overCeiling,
    underFloor,
    paid,
    payable,
    lots,
    balance: getBalance(),
    months: ledgerMonths
  }
}

// CLT art. 59, § 3º: the hours not compensated are paid at the termination, at the amount before the
// ratio, like the expired ones. The negative balance follows the regime, since the law says nothing of it
export const settleTermination = ({
  ledger,
  negativeBalanceTreatment
}: {
  ledger: Pick<TBankLedger, 'payable' | 'lots' | 'balance'>
  negativeBalanceTreatment: TTerminationNegativeBalance
}): TTerminationSettlement => ({
  payable: mergeByPercentage(
    ledger.payable,
    ledger.lots.map(({ percentage, ratio, minutes }) => ({
      percentage,
      minutes: Math.round(minutes / ratio)
    }))
  ),
  finalBalance: ledger.balance,
  discount:
    negativeBalanceTreatment === 'discount' && ledger.balance < 0
      ? -ledger.balance
      : 0,
  negativeBalanceTreatment:
    ledger.balance < 0 ? negativeBalanceTreatment : null,
  lots: [],
  balance: 0
})

export const getBalanceBeforeTransition = (lots: TBankLot[]): number =>
  sumLots(lots.filter(({ date }) => date < BANK_TRANSITION_DATE))

export const sortRows = (
  rows: THoursBankRow[],
  order: THoursBankOrder
): THoursBankRow[] =>
  rows.toSorted((first, second) =>
    order === 'name' || first.balance === second.balance
      ? first.name.localeCompare(second.name)
      : second.balance - first.balance
  )

export const getNextStartDate = (
  lastClosing: Pick<HoursBankClosing, 'endDate'> | null
): string | null =>
  lastClosing
    ? dayjs(lastClosing.endDate).add(1, 'day').format(DATE_FORMAT)
    : null

export const getOddPunchWarning = (users: TOddPunchUser[]): string | null =>
  users.length === 0
    ? null
    : `Há dias com batidas ímpares no período: ${new Intl.ListFormat(
        'pt-BR'
      ).format(
        users.map(
          ({ name, days }) =>
            `${name} (${days === 1 ? '1 dia' : `${days} dias`})`
        )
      )}. O par sem a saída não conta como horas trabalhadas. Se o dia não estiver certo, trate as batidas em Registros de ponto antes de fechar.`

export const findCloseIssue = ({
  period,
  lastClosing,
  today
}: {
  period: TPunchRecordPeriod
  lastClosing: Pick<HoursBankClosing, 'endDate'> | null
  today: string
}): string | null => {
  const nextStartDate = getNextStartDate(lastClosing)
  if (nextStartDate && period.initialDate !== nextStartDate) {
    return `O período deve começar em ${dayjs(nextStartDate).format('DD/MM/YYYY')}, o dia seguinte ao último fechamento.`
  }
  if (period.finalDate > today) {
    return 'O período só pode ser fechado até hoje.'
  }
  return null
}

export const isInClosedPeriod = (
  date: string,
  lastClosing: Pick<HoursBankClosing, 'endDate'> | null
): boolean => lastClosing !== null && date <= lastClosing.endDate

// A closing saved before #219 has no months, so its period is a single row
export const getStatementMonths = (
  row: Pick<
    THoursBankRow,
    | 'months'
    | 'previousBalance'
    | 'banked'
    | 'holidayRest'
    | 'absence'
    | 'lateness'
    | 'earlyLeave'
    | 'compensation'
    | 'adjustment'
    | 'expired'
    | 'overCeiling'
    | 'underFloor'
    | 'paid'
    | 'balance'
    | 'termination'
  >,
  period: TPunchRecordPeriod
): TBankMonth[] =>
  row.months.length > 0
    ? row.months
    : [
        {
          initialDate: period.initialDate,
          finalDate: row.termination?.date ?? period.finalDate,
          previousBalance: row.previousBalance,
          credit: row.banked + row.holidayRest,
          debit: row.absence + row.lateness + row.earlyLeave + row.compensation,
          adjustment: row.adjustment,
          expired: row.expired,
          overCeiling: row.overCeiling,
          underFloor: row.underFloor,
          paid: row.paid,
          balance: row.termination?.finalBalance ?? row.balance
        }
      ]

export const sumStatementMonths = (
  months: TBankMonth[]
): TBankStatementTotals => ({
  previousBalance: months[0]?.previousBalance ?? 0,
  credit: months.reduce((total, { credit }) => total + credit, 0),
  debit: months.reduce((total, { debit }) => total + debit, 0),
  adjustment: months.reduce((total, { adjustment }) => total + adjustment, 0),
  expired: months.reduce((total, { expired }) => total + expired, 0),
  overCeiling: months.reduce(
    (total, { overCeiling = 0 }) => total + overCeiling,
    0
  ),
  underFloor: months.reduce(
    (total, { underFloor = 0 }) => total + underFloor,
    0
  ),
  paid: months.reduce((total, { paid = 0 }) => total + paid, 0),
  balance: months.at(-1)?.balance ?? 0
})

const hasMovement = (month: TBankMonth): boolean =>
  [
    month.previousBalance,
    month.credit,
    month.debit,
    month.adjustment,
    month.expired,
    month.overCeiling ?? 0,
    month.underFloor ?? 0,
    month.paid ?? 0,
    month.balance
  ].some((minutes) => minutes !== 0)

// A regime that pays everything leaves the bank empty, so the statement says there was no bank instead of zeros
export const hasBankInPeriod = <
  T extends THoursBankUse & { startDate: string }
>({
  regimeVersions,
  period,
  months
}: {
  regimeVersions: T[]
  period: TPunchRecordPeriod
  months: TBankMonth[]
}): boolean => {
  const first = selectRegimeVersionInEffect(regimeVersions, period.initialDate)
  return (
    months.some((month) => hasMovement(month)) ||
    regimeVersions
      .filter(
        (version) =>
          version === first ||
          (version.startDate > period.initialDate &&
            version.startDate <= period.finalDate)
      )
      .some((version) => usesHoursBank(version))
  )
}
