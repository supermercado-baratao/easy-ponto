import { createHash } from 'node:crypto'

import { z } from 'zod'

import type {
  HoursBankAdjustment,
  HoursBankClosing,
  HoursBankPayment,
  HoursBankTermination,
  JourneyRegimeVersion,
  THoursBankClosingWithBalances,
  User
} from '@/infra/database/types'
import { dayjs, wallClockNow } from '@/infra/dayjs'
import { NotFoundError } from '@/infra/errors'
import { minutesToTime } from '@/infra/time'
import {
  buildAuditEvent,
  formatAuditDate,
  formatAuditPeriod,
  type TAuditAction,
  type TAuditActor,
  type TAuditSnapshot
} from '@/models/audit-event/utils'
import { companyModel } from '@/models/company/model'
import { isCountedPartTime } from '@/models/contract-limit/utils'
import { journeyModel } from '@/models/journey/model'
import type {
  TJourneyCalculationRules,
  TJourneyDay
} from '@/models/journey/types'
import { getOvertimePercentages, isOddPunchDay } from '@/models/journey/utils'
import { journeyRegimeModel } from '@/models/journey-regime/model'
import {
  findExceptionStart,
  getTerminationNegativeBalance,
  selectRegimeVersionInEffect,
  type TTerminationNegativeBalance
} from '@/models/journey-regime/utils'
import { journeyRulesModel } from '@/models/journey-rules/model'
import type { TPunchRecordPeriod } from '@/models/punch-record/types'
import { resolvePeriod } from '@/models/punch-record/utils'
import { shiftAssignmentModel } from '@/models/shift-assignment/model'
import { standbyPeriodModel } from '@/models/standby-period/model'
import { toTimeSheetCompany } from '@/models/time-sheet/utils'
import {
  findTerminationContract,
  getContracts,
  isInactiveUser,
  isUntracked,
  type TContract,
  type TDismissalReason
} from '@/models/user/utils'
import type { TAuditEventInsert } from '@/repositories/audit-event-repository'
import { hoursBankAdjustmentRepository } from '@/repositories/hours-bank-adjustment-repository'
import { hoursBankClosingRepository } from '@/repositories/hours-bank-closing-repository'
import { hoursBankPaymentRepository } from '@/repositories/hours-bank-payment-repository'
import {
  hoursBankTerminationRepository,
  type THoursBankTerminationSaveData
} from '@/repositories/hours-bank-termination-repository'
import { punchRecordRepository } from '@/repositories/punch-record-repository'
import { userEmploymentRepository } from '@/repositories/user-employment-repository'
import { userRepository } from '@/repositories/user-repository'

import {
  BankStatementEmptyError,
  HoursBankAdjustmentClosedError,
  HoursBankCloseError,
  HoursBankPaymentClosedError,
  HoursBankPaymentNotStartedError,
  HoursBankReopenError,
  HoursBankStartError,
  HoursBankTerminationClosedError,
  HoursBankTerminationOutdatedError
} from './errors'
import {
  closeSchema,
  createAdjustmentSchema,
  createPaymentSchema,
  generateSchema,
  removeAdjustmentSchema,
  removePaymentSchema,
  reopenSchema,
  startSchema,
  statementSchema,
  terminationSchema,
  updateAdjustmentSchema,
  updatePaymentSchema,
  userStatementSchema
} from './schema'
import type {
  TBankStatement,
  TBankStatementEmployee,
  TBankStatementParams,
  TBankStatementUser,
  TCalculatedRows,
  THoursBankAdjustmentCreateData,
  THoursBankAdjustmentRemoveParams,
  THoursBankAdjustmentUpdateData,
  THoursBankCloseParams,
  THoursBankGenerateParams,
  THoursBankPaymentCreateData,
  THoursBankPaymentRemoveParams,
  THoursBankPaymentUpdateData,
  THoursBankReopenParams,
  THoursBankReport,
  THoursBankRow,
  THoursBankRowTermination,
  THoursBankStartParams,
  THoursBankTerminationParams,
  THoursBankTerminationStatus,
  TUserBankStatementParams
} from './types'
import {
  findCloseIssue,
  getBalanceBeforeTransition,
  getNextStartDate,
  getOddPunchWarning,
  getStatementMonths,
  hasBankInPeriod,
  isInClosedPeriod,
  runBankLedger,
  settleTermination,
  sortRows,
  sumJourneys
} from './utils'

const DATE_FORMAT = 'YYYY-MM-DD'

const today = (): string => wallClockNow().format(DATE_FORMAT)

const toRowTermination = (
  termination: HoursBankTermination,
  outdated: boolean
): THoursBankRowTermination => ({
  date: termination.endDate,
  finalBalance: termination.finalBalance,
  discount: termination.discount,
  negativeBalanceTreatment:
    termination.negativeBalanceTreatment as TTerminationNegativeBalance | null,
  dismissalReason: termination.dismissalReason as TDismissalReason | null,
  outdated
})

const isInPeriod = (date: string, period: TPunchRecordPeriod): boolean =>
  date >= period.initialDate && date <= period.finalDate

const toSavedRows = (
  closing: THoursBankClosingWithBalances,
  terminations: HoursBankTermination[]
): THoursBankRow[] =>
  closing.balances.map(({ user, ...balance }) => {
    const termination = terminations.find(
      ({ userId, endDate }) =>
        userId === user.id && endDate === balance.terminationEndDate
    )
    return {
      userId: user.id,
      name: user.name,
      pis: user.pis,
      previousBalance: balance.previousBalance,
      absence: balance.absence,
      salaryAbsence: balance.salaryAbsence,
      salaryAbsenceDays: balance.salaryAbsenceDays,
      lostWeeklyRests: balance.lostWeeklyRests,
      lostHolidays: balance.lostHolidays,
      holidayRest: balance.holidayRest,
      suppressedBreak: balance.suppressedBreak,
      suppressedRest: balance.suppressedRest,
      onCall: balance.onCall,
      standby: balance.standby,
      night: balance.night,
      lateness: balance.lateness,
      earlyLeave: balance.earlyLeave,
      compensation: balance.compensation,
      overtime: balance.overtime,
      adjustment: balance.adjustment,
      banked: balance.banked,
      expired: balance.expired,
      overCeiling: balance.overCeiling,
      underFloor: balance.underFloor,
      paid: balance.paid,
      payable: balance.payable,
      lots: balance.lots,
      balance: balance.balance,
      months: balance.months,
      balanceBeforeTransition: getBalanceBeforeTransition(balance.lots),
      termination: termination ? toRowTermination(termination, false) : null
    }
  })

const toTerminationRow = (
  user: User,
  termination: HoursBankTermination,
  outdated: boolean
): THoursBankRow => ({
  userId: user.id,
  name: user.name,
  pis: user.pis,
  previousBalance: termination.previousBalance,
  absence: termination.absence,
  salaryAbsence: termination.salaryAbsence,
  salaryAbsenceDays: termination.salaryAbsenceDays,
  lostWeeklyRests: termination.lostWeeklyRests,
  lostHolidays: termination.lostHolidays,
  holidayRest: termination.holidayRest,
  suppressedBreak: termination.suppressedBreak,
  suppressedRest: termination.suppressedRest,
  onCall: termination.onCall,
  standby: termination.standby,
  night: termination.night,
  lateness: termination.lateness,
  earlyLeave: termination.earlyLeave,
  compensation: termination.compensation,
  overtime: termination.overtime,
  adjustment: termination.adjustment,
  banked: termination.banked,
  expired: termination.expired,
  overCeiling: termination.overCeiling,
  underFloor: termination.underFloor,
  paid: termination.paid,
  payable: termination.payable,
  lots: [],
  balance: 0,
  months: termination.months,
  balanceBeforeTransition: 0,
  termination: toRowTermination(termination, outdated)
})

// The bank of a contract after another one starts on its admission, so the days of the previous contract and the
// ones between them are left out (#182)
const getContractPeriod = (
  { start }: Pick<TContract, 'start'>,
  period: TPunchRecordPeriod
): TPunchRecordPeriod => ({
  initialDate: start && start > period.initialDate ? start : period.initialDate,
  finalDate: period.finalDate
})

const calculateRows = async ({
  companyId,
  contracts,
  period,
  adjustments,
  payments,
  rules,
  regimeVersions
}: {
  companyId: string
  contracts: TContract[]
  period: TPunchRecordPeriod
  adjustments: HoursBankAdjustment[]
  payments: HoursBankPayment[]
  rules: TJourneyCalculationRules
  regimeVersions: JourneyRegimeVersion[]
}): Promise<TCalculatedRows> => {
  if (contracts.length === 0) return { rows: [], oddPunchUsers: [] }

  const byPeriod = Map.groupBy(
    contracts,
    (contract) => getContractPeriod(contract, period).initialDate
  )
  const [previousClosing, calculations] = await Promise.all([
    hoursBankClosingRepository.findLastEndedBefore({
      companyId,
      date: period.initialDate
    }),
    Promise.all(
      byPeriod.entries().map(async ([initialDate, group]) => {
        const users = group.map(({ user }) => user)
        const groupPeriod = { initialDate, finalDate: period.finalDate }
        const [companyDays, standbyTotals] = await Promise.all([
          journeyModel.findCompanyDays({
            companyId,
            users,
            period: groupPeriod,
            rules,
            regimeVersions
          }),
          standbyPeriodModel.findTotals({
            companyId,
            users,
            period: groupPeriod,
            rules,
            regimeVersions
          })
        ])
        return { companyDays, standbyTotals }
      })
    )
  ])
  const companyDays = calculations.flatMap(({ companyDays }) => companyDays)
  const standbyTotals = new Map(
    calculations.flatMap(({ standbyTotals }) => [...standbyTotals])
  )

  const daysByUserId = new Map(
    companyDays.map(({ userId, days }) => [userId, days])
  )
  const findDays = ({ user }: TContract): TJourneyDay[] =>
    daysByUserId.get(user.id) ?? []

  const rows = contracts.map((contract) => {
    const { user } = contract
    const contractPeriod = getContractPeriod(contract, period)
    const days = findDays(contract)
    const isContractItem = ({
      userId,
      date
    }: {
      userId: string
      date: string
    }): boolean => userId === user.id && date >= contractPeriod.initialDate
    const userAdjustments = adjustments.filter((adjustment) =>
      isContractItem(adjustment)
    )
    // A balance closed before the contract started belongs to the previous one, which its termination settled
    const previous =
      previousClosing &&
      contract.start &&
      previousClosing.endDate < contract.start
        ? undefined
        : previousClosing?.balances.find(
            ({ userId, terminationEndDate }) =>
              userId === user.id && terminationEndDate === null
          )
    const previousBalance = previous?.balance ?? 0
    const ledger = runBankLedger({
      previousBalance,
      previousLots: previous?.lots ?? [],
      days,
      adjustments: userAdjustments,
      payments: payments.filter((payment) => isContractItem(payment)),
      regimeVersions,
      initialDate: contractPeriod.initialDate,
      finalDate: period.finalDate,
      partTime: isCountedPartTime(user)
    })
    return {
      userId: user.id,
      name: user.name,
      pis: user.pis,
      previousBalance,
      ...sumJourneys(days),
      ...(standbyTotals.get(user.id) ?? { onCall: 0, standby: 0 }),
      adjustment: userAdjustments.reduce(
        (total, { minutes }) => total + minutes,
        0
      ),
      ...ledger,
      balanceBeforeTransition: getBalanceBeforeTransition(ledger.lots),
      termination: null
    }
  })
  return {
    rows,
    oddPunchUsers: contracts
      .map((contract) => ({
        name: contract.user.name,
        days: findDays(contract).filter(({ journey }) => isOddPunchDay(journey))
          .length
      }))
      .filter(({ days }) => days > 0)
  }
}

// An employee under the records by exception may have no punch, so the bank also starts with their first
// schedule under it (#167)
const findFirstExceptionDates = async ({
  companyId,
  user
}: {
  companyId: string
  user: User
}): Promise<string[]> => {
  const [assignments, regimeVersions] = await Promise.all([
    shiftAssignmentModel.findManyByUserId({ userId: user.id, companyId }),
    journeyRegimeModel.findManyByCompanyId(companyId)
  ])
  const admissionDate = user.admissionDate
    ? dayjs(user.admissionDate).format(DATE_FORMAT)
    : ''
  return assignments.flatMap(({ startDate, endDate }) => {
    const date = findExceptionStart(
      regimeVersions,
      [startDate, admissionDate].toSorted((a, b) => a.localeCompare(b))[1]
    )
    return date && (!endDate || date <= endDate) ? [date] : []
  })
}

const findTerminationStart = async ({
  companyId,
  contract: { user, start },
  dismissalDate
}: {
  companyId: string
  contract: TContract
  dismissalDate: string
}): Promise<string> => {
  const lastClosing = await hoursBankClosingRepository.findLastEndedBefore({
    companyId,
    date: dismissalDate
  })
  const nextStartDate = getNextStartDate(lastClosing)
  if (nextStartDate)
    return start && start > nextStartDate ? start : nextStartDate
  // A contract after another one starts on its admission, since the punches before it are of the previous one
  if (start) return start
  // Without a closing the bank starts with the employee's punches, since the days before the device
  // data would count as absences
  const firstPunch = await punchRecordRepository.findFirstDatetime({
    companyId,
    userId: user.id
  })
  return [
    ...(firstPunch ? [dayjs(firstPunch).format(DATE_FORMAT)] : []),
    ...(await findFirstExceptionDates({ companyId, user })),
    dismissalDate
  ].toSorted((a, b) => a.localeCompare(b))[0]
}

const calculateTermination = async ({
  companyId,
  contract,
  dismissalDate
}: {
  companyId: string
  contract: TContract
  dismissalDate: string
}): Promise<THoursBankTerminationSaveData> => {
  const { user } = contract
  const period = {
    initialDate: await findTerminationStart({
      companyId,
      contract,
      dismissalDate
    }),
    finalDate: dismissalDate
  }
  const [adjustments, payments, rules, regimeVersions] = await Promise.all([
    hoursBankAdjustmentRepository.findManyInPeriod({
      userIds: [user.id],
      ...period
    }),
    hoursBankPaymentRepository.findManyInPeriod({
      userIds: [user.id],
      ...period
    }),
    journeyRulesModel.findByCompanyId(companyId),
    journeyRegimeModel.findManyByCompanyId(companyId)
  ])
  const { rows } = await calculateRows({
    companyId,
    contracts: [contract],
    period,
    adjustments,
    payments,
    rules,
    regimeVersions
  })
  const [row] = rows
  const settlement = settleTermination({
    ledger: row,
    negativeBalanceTreatment: getTerminationNegativeBalance(
      selectRegimeVersionInEffect(regimeVersions, dismissalDate),
      user.dismissalReason
    )
  })
  return {
    userId: user.id,
    companyId,
    startDate: period.initialDate,
    endDate: dismissalDate,
    previousBalance: row.previousBalance,
    absence: row.absence,
    salaryAbsence: row.salaryAbsence,
    salaryAbsenceDays: row.salaryAbsenceDays,
    lostWeeklyRests: row.lostWeeklyRests,
    lostHolidays: row.lostHolidays,
    holidayRest: row.holidayRest,
    suppressedBreak: row.suppressedBreak,
    suppressedRest: row.suppressedRest,
    onCall: row.onCall,
    standby: row.standby,
    night: row.night,
    lateness: row.lateness,
    earlyLeave: row.earlyLeave,
    compensation: row.compensation,
    overtime: row.overtime,
    adjustment: row.adjustment,
    banked: row.banked,
    expired: row.expired,
    overCeiling: row.overCeiling,
    underFloor: row.underFloor,
    paid: row.paid,
    payable: settlement.payable,
    finalBalance: settlement.finalBalance,
    months: row.months,
    discount: settlement.discount,
    negativeBalanceTreatment: settlement.negativeBalanceTreatment,
    dismissalReason: user.dismissalReason
  }
}

const toMinutesKey = (
  items: { percentage: number; minutes: number }[]
): string =>
  items
    .map(({ percentage, minutes }) => `${percentage}:${minutes}`)
    .toSorted((a, b) => a.localeCompare(b))
    .join(',')

// The jsonb columns come back with their keys reordered, so the lists are compared by their values
const getTerminationHash = (
  termination: THoursBankTerminationSaveData | HoursBankTermination
): string =>
  createHash('sha256')
    .update(
      JSON.stringify([
        termination.startDate,
        termination.endDate,
        termination.previousBalance,
        termination.absence,
        termination.salaryAbsence,
        termination.salaryAbsenceDays,
        termination.lostWeeklyRests,
        termination.holidayRest,
        termination.suppressedBreak,
        termination.suppressedRest,
        toMinutesKey(termination.night),
        termination.lateness,
        termination.compensation,
        toMinutesKey(termination.overtime),
        termination.adjustment,
        termination.banked,
        termination.expired,
        toMinutesKey(termination.payable),
        termination.finalBalance,
        termination.discount,
        termination.negativeBalanceTreatment,
        termination.dismissalReason,
        // Left out while there are none, so the hashes kept before #168 still match
        ...(termination.onCall || termination.standby
          ? [termination.onCall, termination.standby]
          : []),
        // Left out while there is none, so the hashes kept before #217 still match
        ...(termination.earlyLeave ? [termination.earlyLeave] : []),
        // Left out while there are none, so the hashes kept before #224 still match
        ...(termination.overCeiling || termination.underFloor
          ? [termination.overCeiling, termination.underFloor]
          : []),
        // Left out while there are none, so the hashes kept before #286 still match
        ...(termination.paid ? [termination.paid] : []),
        // Left out while there are none, so the hashes kept before #225 still match
        ...(termination.lostHolidays.length > 0
          ? [
              termination.lostHolidays
                .toSorted((a, b) => a.localeCompare(b))
                .join(',')
            ]
          : [])
      ])
    )
    .digest('hex')

type TContractTermination = {
  contract: TContract
  termination: HoursBankTermination
}

const loadContracts = async (
  users: User[]
): Promise<Map<string, TContract[]>> => {
  const employments = Map.groupBy(
    await userEmploymentRepository.findManyByUserIds(users.map(({ id }) => id)),
    ({ userId }) => userId
  )
  return new Map(
    users.map((user) => [
      user.id,
      getContracts(user, employments.get(user.id) ?? [])
    ])
  )
}

const toContractTerminations = (
  terminations: HoursBankTermination[],
  contracts: Map<string, TContract[]>
): TContractTermination[] =>
  terminations
    .filter(({ userId }) => contracts.has(userId))
    .map((termination) => ({
      contract: findTerminationContract(
        contracts.get(termination.userId)!,
        termination.endDate
      ),
      termination
    }))

// A termination in a closed period is part of the closing, so only the open ones are recalculated
const findTerminationStatuses = async ({
  companyId,
  terminations,
  lastClosing
}: {
  companyId: string
  terminations: TContractTermination[]
  lastClosing: Pick<HoursBankClosing, 'endDate'> | null
}): Promise<THoursBankTerminationStatus[]> =>
  await Promise.all(
    terminations
      .filter(
        ({ termination }) => !isInClosedPeriod(termination.endDate, lastClosing)
      )
      .map(async ({ contract, termination }) => {
        const hash = getTerminationHash(
          await calculateTermination({
            companyId,
            contract,
            dismissalDate: termination.endDate
          })
        )
        return {
          user: contract.user,
          termination,
          outdated:
            hash !== getTerminationHash(termination) &&
            hash !== termination.keptHash
        }
      })
  )

const buildRows = async ({
  companyId,
  users,
  period,
  adjustments,
  payments,
  rules,
  regimeVersions,
  terminations,
  lastClosing
}: Omit<Parameters<typeof calculateRows>[0], 'contracts'> & {
  users: User[]
  terminations: HoursBankTermination[]
  lastClosing: HoursBankClosing | null
}): Promise<TCalculatedRows> => {
  // An employee outside the journey control (CLT art. 62) has no bank
  const trackedUsers = users.filter((user) => !isUntracked(user))
  const contracts = await loadContracts(trackedUsers)
  const contractTerminations = toContractTerminations(terminations, contracts)
  const currentContracts = trackedUsers.map((user) =>
    contracts.get(user.id)!.at(-1)!
  )
  const findTermination = (
    contract: TContract
  ): HoursBankTermination | undefined =>
    contractTerminations.find((item) => item.contract === contract)?.termination
  // The bank of a dismissed employee ends with the termination, so the later periods leave them out, and the bank
  // of a readmitted employee starts on the readmission, so the earlier periods leave the new contract out
  const activeContracts = currentContracts.filter(
    (contract) =>
      (findTermination(contract)?.endDate ?? period.initialDate) >=
        period.initialDate &&
      (contract.start ?? period.finalDate) <= period.finalDate
  )
  const periodTerminations = contractTerminations.filter(({ termination }) =>
    isInPeriod(termination.endDate, period)
  )
  const [{ rows, oddPunchUsers }, statuses] = await Promise.all([
    calculateRows({
      companyId,
      contracts: activeContracts.filter((contract) =>
        periodTerminations.every((item) => item.contract !== contract)
      ),
      period,
      adjustments,
      payments,
      rules,
      regimeVersions
    }),
    findTerminationStatuses({
      companyId,
      terminations: periodTerminations,
      lastClosing
    })
  ])
  return {
    rows: [
      ...rows,
      ...periodTerminations.map(({ contract, termination }) =>
        toTerminationRow(
          contract.user,
          termination,
          statuses.some(
            (status) =>
              status.termination.id === termination.id && status.outdated
          )
        )
      )
    ],
    oddPunchUsers
  }
}

const getOutdatedTerminationIssue = (rows: THoursBankRow[]): string | null => {
  const names = rows
    .filter(({ termination }) => termination?.outdated)
    .map(({ name }) => name)
  return names.length === 0
    ? null
    : `Os dados da rescisão de ${new Intl.ListFormat('pt-BR').format(names)} mudaram desde o cálculo. Recalcule ou mantenha o saldo salvo antes de fechar o período.`
}

const generate = async (
  params: THoursBankGenerateParams
): Promise<THoursBankReport> => {
  const { companyId, order, ...dates } = generateSchema.parse(params)
  const lastClosing = await hoursBankClosingRepository.findLast(companyId)
  const initialDate =
    dates.initialDate ?? getNextStartDate(lastClosing) ?? undefined
  // The bank may start after today (on the start of a new schedule), and its first period must not
  // reach back into the days before it
  const period = resolvePeriod({
    initialDate,
    finalDate:
      dates.finalDate ??
      (initialDate && initialDate > today() ? initialDate : undefined)
  })
  const users = await userRepository.findManyByCompanyId(companyId)
  const userIds = users.map(({ id }) => id)
  const [adjustments, payments] = await Promise.all([
    hoursBankAdjustmentRepository.findManyInPeriod({ userIds, ...period }),
    hoursBankPaymentRepository.findManyInPeriod({ userIds, ...period })
  ])
  const closing = await hoursBankClosingRepository.findUniqueByPeriod({
    companyId,
    startDate: period.initialDate,
    endDate: period.finalDate
  })
  const [rules, regimeVersions, terminations, previousClosing] =
    await Promise.all([
      journeyRulesModel.findByCompanyId(companyId),
      journeyRegimeModel.findManyByCompanyId(companyId),
      hoursBankTerminationRepository.findManyByCompanyId(companyId),
      lastClosing && lastClosing.endDate < period.initialDate
        ? lastClosing
        : hoursBankClosingRepository.findLastEndedBeforeWithoutBalances({
            companyId,
            date: period.initialDate
          })
    ])
  const { rows, oddPunchUsers } = closing
    ? { rows: toSavedRows(closing, terminations), oddPunchUsers: [] }
    : await buildRows({
        companyId,
        users,
        period,
        adjustments,
        payments,
        rules,
        regimeVersions,
        terminations,
        lastClosing
      })
  return {
    period,
    order,
    closing,
    lastClosing,
    previousClosing:
      previousClosing && !previousClosing.initial
        ? {
            startDate: previousClosing.startDate,
            endDate: previousClosing.endDate
          }
        : null,
    closeIssue: closing
      ? null
      : (findCloseIssue({ period, lastClosing, today: today() }) ??
        getOutdatedTerminationIssue(rows)),
    closeWarning: getOddPunchWarning(oddPunchUsers),
    rows: sortRows(rows, order),
    overtimePercentages: getOvertimePercentages({
      overtimeBands: rules.overtimeBands,
      overtimes: rows.map(({ overtime }) => overtime)
    }),
    payablePercentages: getOvertimePercentages({
      overtimeBands: [],
      overtimes: rows.map(({ payable }) => payable)
    }),
    adjustments,
    payments
  }
}

const toClosingSnapshot = (closing: HoursBankClosing): TAuditSnapshot =>
  closing.initial
    ? {
        initial: true,
        startDate: dayjs(closing.endDate).add(1, 'day').format(DATE_FORMAT)
      }
    : { initial: false, startDate: closing.startDate, endDate: closing.endDate }

const buildClosingEvent = (
  actor: TAuditActor,
  action: TAuditAction,
  closing: HoursBankClosing
): TAuditEventInsert | null => {
  const snapshot = toClosingSnapshot(closing)
  return buildAuditEvent({
    actor,
    companyId: closing.companyId,
    entityType: 'hours-bank-closing',
    entityId: closing.id,
    action,
    summary: closing.initial
      ? `Início do banco de horas em ${formatAuditDate(snapshot.startDate as string)}`
      : `Fechamento de ${formatAuditPeriod(closing.startDate, closing.endDate)}`,
    ...(action === 'remove' ? { before: snapshot } : { after: snapshot })
  })
}

const toTerminationSnapshot = (
  termination: HoursBankTermination
): TAuditSnapshot => ({
  startDate: termination.startDate,
  endDate: termination.endDate,
  dismissalReason: termination.dismissalReason,
  finalBalance: termination.finalBalance,
  discount: termination.discount,
  negativeBalanceTreatment: termination.negativeBalanceTreatment,
  kept: termination.keptHash !== null
})

export const buildTerminationEvent = ({
  actor,
  before,
  after
}: {
  actor: TAuditActor
  before?: HoursBankTermination | null
  after?: HoursBankTermination | null
}): TAuditEventInsert | null => {
  const termination = (after ?? before)!
  return buildAuditEvent({
    actor,
    companyId: termination.companyId,
    entityType: 'hours-bank-termination',
    entityId: termination.id,
    action: before ? (after ? 'update' : 'remove') : 'create',
    summary: `Rescisão em ${formatAuditDate(termination.endDate)}`,
    before: before && toTerminationSnapshot(before),
    after: after && toTerminationSnapshot(after),
    userId: termination.userId
  })
}

const toAdjustmentSnapshot = (
  adjustment: HoursBankAdjustment
): TAuditSnapshot => ({
  date: adjustment.date,
  minutes: adjustment.minutes,
  reason: adjustment.reason
})

const buildAdjustmentEvent = ({
  actor,
  companyId,
  action,
  before,
  after
}: {
  actor: TAuditActor
  companyId: string
  action: TAuditAction
  before?: HoursBankAdjustment
  after?: HoursBankAdjustment
}): TAuditEventInsert | null => {
  const adjustment = (after ?? before)!
  return buildAuditEvent({
    actor,
    companyId,
    entityType: 'hours-bank-adjustment',
    entityId: adjustment.id,
    action,
    summary: `Ajuste de saldo em ${formatAuditDate(adjustment.date)}`,
    before: before && toAdjustmentSnapshot(before),
    after: after && toAdjustmentSnapshot(after),
    userId: adjustment.userId
  })
}

const close = async (
  params: THoursBankCloseParams,
  actor: TAuditActor
): Promise<HoursBankClosing> => {
  const { companyId, ...period } = closeSchema.parse(params)
  const lastClosing = await hoursBankClosingRepository.findLast(companyId)
  const issue = findCloseIssue({ period, lastClosing, today: today() })
  if (issue) throw new HoursBankCloseError(issue)

  const users = await userRepository.findManyByCompanyId(companyId)
  const userIds = users.map(({ id }) => id)
  const [adjustments, payments] = await Promise.all([
    hoursBankAdjustmentRepository.findManyInPeriod({ userIds, ...period }),
    hoursBankPaymentRepository.findManyInPeriod({ userIds, ...period })
  ])
  const { rows } = await buildRows({
    companyId,
    users,
    period,
    adjustments,
    payments,
    rules: await journeyRulesModel.findByCompanyId(companyId),
    regimeVersions: await journeyRegimeModel.findManyByCompanyId(companyId),
    terminations:
      await hoursBankTerminationRepository.findManyByCompanyId(companyId),
    lastClosing
  })
  const outdatedIssue = getOutdatedTerminationIssue(rows)
  if (outdatedIssue) throw new HoursBankTerminationOutdatedError(outdatedIssue)

  return await hoursBankClosingRepository.create(
    {
      companyId,
      startDate: period.initialDate,
      endDate: period.finalDate,
      initial: false,
      balances: rows.map((row) => ({
        userId: row.userId,
        terminationEndDate: row.termination?.date ?? null,
        previousBalance: row.previousBalance,
        absence: row.absence,
        salaryAbsence: row.salaryAbsence,
        salaryAbsenceDays: row.salaryAbsenceDays,
        lostWeeklyRests: row.lostWeeklyRests,
        lostHolidays: row.lostHolidays,
        holidayRest: row.holidayRest,
        suppressedBreak: row.suppressedBreak,
        suppressedRest: row.suppressedRest,
        onCall: row.onCall,
        standby: row.standby,
        night: row.night,
        lateness: row.lateness,
        earlyLeave: row.earlyLeave,
        compensation: row.compensation,
        overtime: row.overtime,
        adjustment: row.adjustment,
        banked: row.banked,
        expired: row.expired,
        overCeiling: row.overCeiling,
        underFloor: row.underFloor,
        paid: row.paid,
        payable: row.payable,
        lots: row.lots,
        balance: row.balance,
        months: row.months
      }))
    },
    (closing) => buildClosingEvent(actor, 'create', closing)
  )
}

// The bank starts from zero on the date, so a closing without balances ends the day before it, and
// the next period, the closed dates and the termination start follow it like any other closing (#144)
const start = async (
  params: THoursBankStartParams,
  actor: TAuditActor
): Promise<HoursBankClosing> => {
  const { companyId, date } = startSchema.parse(params)
  const lastClosing = await hoursBankClosingRepository.findLast(companyId)
  if (lastClosing) throw new HoursBankStartError()

  const endDate = dayjs(date).subtract(1, 'day').format(DATE_FORMAT)
  return await hoursBankClosingRepository.create(
    { companyId, startDate: endDate, endDate, initial: true, balances: [] },
    (closing) => buildClosingEvent(actor, 'create', closing)
  )
}

const reopen = async (
  params: THoursBankReopenParams,
  actor: TAuditActor
): Promise<HoursBankClosing> => {
  const { id, companyId } = reopenSchema.parse(params)
  const lastClosing = await hoursBankClosingRepository.findLast(companyId)
  if (lastClosing?.id !== id) throw new HoursBankReopenError()
  const closing = await hoursBankClosingRepository.remove(
    { id, companyId },
    (removed) => buildClosingEvent(actor, 'remove', removed)
  )
  if (!closing) {
    throw new NotFoundError({
      message: 'O fechamento do banco de horas não foi encontrado.',
      cause: `HoursBankClosing ${id} not found in company ${companyId}`
    })
  }
  return closing
}

const assertUserInCompany = async (
  userId: string,
  companyId: string
): Promise<void> => {
  const user = await userRepository.findUniqueById(userId)
  if (user?.companyId !== companyId) {
    throw new NotFoundError({
      message: 'O funcionário não foi encontrado.',
      cause: `User ${userId} not found in company ${companyId}`
    })
  }
}

const assertOpenDate = async (
  date: string,
  companyId: string
): Promise<void> => {
  const lastClosing = await hoursBankClosingRepository.findLast(companyId)
  if (!isInClosedPeriod(date, lastClosing)) return

  throw new z.ZodError([
    {
      code: 'custom',
      path: ['date'],
      message: `A data está num período fechado (até ${dayjs(lastClosing?.endDate).format('DD/MM/YYYY')})`,
      input: date
    }
  ])
}

const findOwnedAdjustment = async ({
  id,
  companyId
}: {
  id: string
  companyId: string
}): Promise<HoursBankAdjustment> => {
  const adjustment = await hoursBankAdjustmentRepository.findUniqueById(id)
  if (adjustment) {
    const user = await userRepository.findUniqueById(adjustment.userId)
    if (user?.companyId === companyId) return adjustment
  }
  throw new NotFoundError({
    message: 'O ajuste do banco de horas não foi encontrado.',
    cause: `HoursBankAdjustment ${id} not found in company ${companyId}`
  })
}

const assertOpenAdjustment = async (
  adjustment: HoursBankAdjustment,
  companyId: string
): Promise<void> => {
  const lastClosing = await hoursBankClosingRepository.findLast(companyId)
  if (isInClosedPeriod(adjustment.date, lastClosing)) {
    throw new HoursBankAdjustmentClosedError()
  }
}

const createAdjustment = async (
  data: THoursBankAdjustmentCreateData,
  actor: TAuditActor
): Promise<HoursBankAdjustment> => {
  const { companyId, ...validData } = createAdjustmentSchema.parse(data)
  await assertUserInCompany(validData.userId, companyId)
  await assertOpenDate(validData.date, companyId)
  return await hoursBankAdjustmentRepository.create(validData, (row) =>
    buildAdjustmentEvent({ actor, companyId, action: 'create', after: row })
  )
}

const updateAdjustment = async (
  data: THoursBankAdjustmentUpdateData,
  actor: TAuditActor
): Promise<HoursBankAdjustment> => {
  const { companyId, ...validData } = updateAdjustmentSchema.parse(data)
  const saved = await findOwnedAdjustment({ id: validData.id, companyId })
  await assertOpenAdjustment(saved, companyId)
  await assertUserInCompany(validData.userId, companyId)
  await assertOpenDate(validData.date, companyId)
  const adjustment = await hoursBankAdjustmentRepository.update(
    validData,
    (row) =>
      buildAdjustmentEvent({
        actor,
        companyId,
        action: 'update',
        before: saved,
        after: row
      })
  )
  if (!adjustment) {
    throw new NotFoundError({
      message: 'O ajuste do banco de horas não foi encontrado.',
      cause: `HoursBankAdjustment ${validData.id} not found`
    })
  }
  return adjustment
}

const removeAdjustment = async (
  params: THoursBankAdjustmentRemoveParams,
  actor: TAuditActor
): Promise<HoursBankAdjustment> => {
  const { id, companyId } = removeAdjustmentSchema.parse(params)
  const adjustment = await findOwnedAdjustment({ id, companyId })
  await assertOpenAdjustment(adjustment, companyId)
  await hoursBankAdjustmentRepository.remove(id, () =>
    buildAdjustmentEvent({
      actor,
      companyId,
      action: 'remove',
      before: adjustment
    })
  )
  return adjustment
}

const toPaymentSnapshot = (payment: HoursBankPayment): TAuditSnapshot => ({
  date: payment.date,
  minutes: payment.minutes,
  note: payment.note
})

const buildPaymentEvent = ({
  actor,
  companyId,
  action,
  before,
  after
}: {
  actor: TAuditActor
  companyId: string
  action: TAuditAction
  before?: HoursBankPayment
  after?: HoursBankPayment
}): TAuditEventInsert | null => {
  const payment = (after ?? before)!
  return buildAuditEvent({
    actor,
    companyId,
    entityType: 'hours-bank-payment',
    entityId: payment.id,
    action,
    summary: `Pagamento de horas do saldo em ${formatAuditDate(payment.date)}`,
    before: before && toPaymentSnapshot(before),
    after: after && toPaymentSnapshot(after),
    userId: payment.userId
  })
}

const findOwnedPayment = async ({
  id,
  companyId
}: {
  id: string
  companyId: string
}): Promise<HoursBankPayment> => {
  const payment = await hoursBankPaymentRepository.findUniqueById(id)
  if (payment) {
    const user = await userRepository.findUniqueById(payment.userId)
    if (user?.companyId === companyId) return payment
  }
  throw new NotFoundError({
    message: 'O pagamento de horas do saldo não foi encontrado.',
    cause: `HoursBankPayment ${id} not found in company ${companyId}`
  })
}

const assertOpenPayment = async (
  payment: HoursBankPayment,
  companyId: string
): Promise<void> => {
  const lastClosing = await hoursBankClosingRepository.findLast(companyId)
  if (isInClosedPeriod(payment.date, lastClosing)) {
    throw new HoursBankPaymentClosedError()
  }
}

const throwPaymentIssue = (
  path: 'date' | 'minutes',
  message: string,
  input: string | number
): never => {
  throw new z.ZodError([{ code: 'custom', path: [path], message, input }])
}

// The balance comes from the open period, which starts after a closing: without one, the report's period is any
// the editor picks, and the balance before it is unknown
const assertPayableBalance = async ({
  companyId,
  userId,
  date,
  minutes,
  ignoredId
}: {
  companyId: string
  userId: string
  date: string
  minutes: number
  ignoredId?: string
}): Promise<void> => {
  const lastClosing = await hoursBankClosingRepository.findLast(companyId)
  const initialDate = getNextStartDate(lastClosing)
  if (!initialDate) throw new HoursBankPaymentNotStartedError()
  if (date < initialDate) {
    throwPaymentIssue(
      'date',
      `A data está num período fechado (até ${dayjs(lastClosing?.endDate).format('DD/MM/YYYY')})`,
      date
    )
  }
  if (date > today()) {
    throwPaymentIssue('date', 'A data não pode ser depois de hoje', date)
  }
  const user = await userRepository.findUniqueById(userId)
  if (user?.companyId !== companyId) {
    throw new NotFoundError({
      message: 'O funcionário não foi encontrado.',
      cause: `User ${userId} not found in company ${companyId}`
    })
  }
  if (isUntracked(user)) {
    throwPaymentIssue(
      'date',
      'O funcionário está fora do controle de jornada e não tem banco de horas',
      date
    )
  }
  // The termination already paid the balance of the contract
  if (user.dismissalDate && date >= user.dismissalDate) {
    throwPaymentIssue(
      'date',
      `A data deve ser antes do desligamento (${dayjs(user.dismissalDate).format('DD/MM/YYYY')})`,
      date
    )
  }
  const period = { initialDate, finalDate: date }
  const [contracts, adjustments, payments, rules, regimeVersions] =
    await Promise.all([
      loadContracts([user]),
      hoursBankAdjustmentRepository.findManyInPeriod({
        userIds: [userId],
        ...period
      }),
      hoursBankPaymentRepository.findManyInPeriod({
        userIds: [userId],
        ...period
      }),
      journeyRulesModel.findByCompanyId(companyId),
      journeyRegimeModel.findManyByCompanyId(companyId)
    ])
  const { rows } = await calculateRows({
    companyId,
    contracts: [contracts.get(userId)!.at(-1)!],
    period,
    adjustments,
    payments: payments.filter(({ id }) => id !== ignoredId),
    rules,
    regimeVersions
  })
  const balance = Math.max(rows[0]?.balance ?? 0, 0)
  if (minutes > balance) {
    throwPaymentIssue(
      'minutes',
      balance === 0
        ? `O funcionário não tem saldo positivo em ${dayjs(date).format('DD/MM/YYYY')}`
        : `O saldo positivo em ${dayjs(date).format('DD/MM/YYYY')} é de ${minutesToTime(balance)}`,
      minutes
    )
  }
}

const createPayment = async (
  data: THoursBankPaymentCreateData,
  actor: TAuditActor
): Promise<HoursBankPayment> => {
  const { companyId, ...validData } = createPaymentSchema.parse(data)
  await assertPayableBalance({ companyId, ...validData })
  return await hoursBankPaymentRepository.create(validData, (row) =>
    buildPaymentEvent({ actor, companyId, action: 'create', after: row })
  )
}

const updatePayment = async (
  data: THoursBankPaymentUpdateData,
  actor: TAuditActor
): Promise<HoursBankPayment> => {
  const { companyId, ...validData } = updatePaymentSchema.parse(data)
  const saved = await findOwnedPayment({ id: validData.id, companyId })
  await assertOpenPayment(saved, companyId)
  await assertPayableBalance({
    companyId,
    ...validData,
    ignoredId: validData.id
  })
  const payment = await hoursBankPaymentRepository.update(validData, (row) =>
    buildPaymentEvent({
      actor,
      companyId,
      action: 'update',
      before: saved,
      after: row
    })
  )
  if (!payment) {
    throw new NotFoundError({
      message: 'O pagamento de horas do saldo não foi encontrado.',
      cause: `HoursBankPayment ${validData.id} not found`
    })
  }
  return payment
}

const removePayment = async (
  params: THoursBankPaymentRemoveParams,
  actor: TAuditActor
): Promise<HoursBankPayment> => {
  const { id, companyId } = removePaymentSchema.parse(params)
  const payment = await findOwnedPayment({ id, companyId })
  await assertOpenPayment(payment, companyId)
  await hoursBankPaymentRepository.remove(id, () =>
    buildPaymentEvent({ actor, companyId, action: 'remove', before: payment })
  )
  return payment
}

const assertTerminationDate = async ({
  companyId,
  contract: { user },
  dismissalDate
}: {
  companyId: string
  contract: TContract
  dismissalDate: string
}): Promise<void> => {
  const lastClosing = await hoursBankClosingRepository.findLast(companyId)
  const admissionDate = user.admissionDate
    ? dayjs(user.admissionDate).format(DATE_FORMAT)
    : null
  let message: string | null = null
  if (dismissalDate > today()) {
    message = 'A data do desligamento não pode ser depois de hoje'
  } else if (admissionDate && dismissalDate < admissionDate) {
    message = `A data do desligamento deve ser depois da admissão (${dayjs(admissionDate).format('DD/MM/YYYY')})`
  } else if (isInClosedPeriod(dismissalDate, lastClosing)) {
    message = `A data está num período fechado do banco de horas (até ${dayjs(lastClosing?.endDate).format('DD/MM/YYYY')})`
  }
  if (!message) return

  throw new z.ZodError([
    { code: 'custom', path: ['dismissalDate'], message, input: dismissalDate }
  ])
}

const assertTerminationOpen = async (
  termination: HoursBankTermination
): Promise<void> => {
  const lastClosing = await hoursBankClosingRepository.findLast(
    termination.companyId
  )
  if (isInClosedPeriod(termination.endDate, lastClosing)) {
    throw new HoursBankTerminationClosedError(
      `HoursBankTermination ${termination.id} ends in a closed period`
    )
  }
}

// Only calculates: `userModel.update` saves the termination with the dismissal in one transaction
const prepareTermination = async (params: {
  companyId: string
  contract: TContract
  dismissalDate: string
}): Promise<THoursBankTerminationSaveData> => {
  await assertTerminationDate(params)
  return await calculateTermination(params)
}

const findTermination = async ({
  companyId,
  userId,
  date
}: THoursBankTerminationParams): Promise<TContractTermination> => {
  const [user, terminations, employments] = await Promise.all([
    userRepository.findUniqueById(userId),
    hoursBankTerminationRepository.findManyByUserId(userId),
    userEmploymentRepository.findManyByUserId(userId)
  ])
  const termination = terminations.find(({ endDate }) => endDate === date)
  if (termination && user?.companyId === companyId) {
    return {
      contract: findTerminationContract(
        getContracts(user, employments),
        termination.endDate
      ),
      termination
    }
  }
  throw new NotFoundError({
    message: 'A rescisão do funcionário não foi encontrada.',
    cause: `HoursBankTermination of user ${userId} on ${date} not found in company ${companyId}`
  })
}

const findOutdatedTerminations = async (
  companyId: string
): Promise<THoursBankTerminationStatus[]> => {
  const lastClosing = await hoursBankClosingRepository.findLast(companyId)
  const [users, terminations] = await Promise.all([
    userRepository.findManyByCompanyId(companyId),
    hoursBankTerminationRepository.findManyByCompanyId(companyId)
  ])
  const statuses = await findTerminationStatuses({
    companyId,
    terminations: toContractTerminations(
      terminations,
      await loadContracts(users)
    ),
    lastClosing
  })
  return statuses.filter(({ outdated }) => outdated)
}

const recalculateTermination = async (
  params: THoursBankTerminationParams,
  actor: TAuditActor
): Promise<HoursBankTermination> => {
  const validParams = terminationSchema.parse(params)
  const { contract, termination } = await findTermination(validParams)
  await assertTerminationOpen(termination)
  return await hoursBankTerminationRepository.save(
    await calculateTermination({
      companyId: validParams.companyId,
      contract,
      dismissalDate: termination.endDate
    }),
    undefined,
    (row) => buildTerminationEvent({ actor, before: termination, after: row })
  )
}

const keepTermination = async (
  params: THoursBankTerminationParams,
  actor: TAuditActor
): Promise<HoursBankTermination> => {
  const validParams = terminationSchema.parse(params)
  const { contract, termination } = await findTermination(validParams)
  await assertTerminationOpen(termination)
  const kept = await hoursBankTerminationRepository.updateKeptHash(
    {
      id: termination.id,
      companyId: validParams.companyId,
      keptHash: getTerminationHash(
        await calculateTermination({
          companyId: validParams.companyId,
          contract,
          dismissalDate: termination.endDate
        })
      )
    },
    (row) => buildTerminationEvent({ actor, before: termination, after: row })
  )
  if (!kept) {
    throw new NotFoundError({
      message: 'A rescisão do funcionário não foi encontrada.',
      cause: `HoursBankTermination ${termination.id} not found`
    })
  }
  return kept
}

const toStatementUser = ({
  id,
  name,
  cpf,
  pis,
  admissionDate,
  position
}: User): TBankStatementUser => ({
  id,
  name,
  cpf,
  pis,
  admissionDate,
  position
})

const toNoBankEmployee = (user: User): TBankStatementEmployee => ({
  user: toStatementUser(user),
  months: null,
  termination: null
})

// The statement comes from the same calculation as the hours report, so a closed period shows the saved values
const findStatement = async (
  params: TBankStatementParams
): Promise<TBankStatement> => {
  const { companyId, userId, initialDate, finalDate } =
    statementSchema.parse(params)
  const [report, company, users, regimeVersions] = await Promise.all([
    generate({ companyId, initialDate, finalDate, order: 'name' }),
    companyModel.findUniqueById(companyId),
    userRepository.findManyByCompanyId(companyId),
    journeyRegimeModel.findManyByCompanyId(companyId)
  ])
  const selectedUser = userId ? users.find(({ id }) => id === userId) : null
  if (userId && !selectedUser) {
    throw new NotFoundError({
      message: 'O funcionário não foi encontrado.',
      cause: `User ${userId} not found in company ${companyId}`
    })
  }
  const usersById = new Map(users.map((user) => [user.id, user]))
  const rowEmployees = report.rows
    .filter((row) => !userId || row.userId === userId)
    .flatMap((row): TBankStatementEmployee[] => {
      const user = usersById.get(row.userId)
      if (!user) return []
      const months = getStatementMonths(row, report.period)
      return [
        {
          user: toStatementUser(user),
          months: hasBankInPeriod({
            regimeVersions,
            period: report.period,
            months
          })
            ? months
            : null,
          termination: row.termination
        }
      ]
    })
  // An employee outside the journey control (CLT art. 62) has no row in the bank, which the statement says
  const untrackedEmployees = users
    .filter((user) =>
      selectedUser
        ? user.id === selectedUser.id && isUntracked(user)
        : isUntracked(user) && !isInactiveUser(user)
    )
    .map((user) => toNoBankEmployee(user))
  const employees = [...rowEmployees, ...untrackedEmployees]
  if (selectedUser && employees.length === 0) {
    employees.push(toNoBankEmployee(selectedUser))
  }
  if (employees.length === 0) throw new BankStatementEmptyError()

  return {
    company: toTimeSheetCompany(company),
    period: report.period,
    closed: report.closing !== null,
    issuedAt: wallClockNow().format('YYYY-MM-DDTHH:mm'),
    // A readmitted employee's previous contract comes before the current one
    employees: employees.toSorted(
      (first, second) =>
        first.user.name.localeCompare(second.user.name) ||
        Number(!first.termination) - Number(!second.termination)
    )
  }
}

// The employee reaches only the closed periods, whose balance the company already checked
const findUserClosings = async ({
  companyId,
  userId
}: {
  companyId: string
  userId: string
}): Promise<HoursBankClosing[]> =>
  await hoursBankClosingRepository.findManyWithUserBalance({
    companyId,
    userId
  })

const findUserStatement = async (
  params: TUserBankStatementParams
): Promise<TBankStatement> => {
  const { companyId, userId, closingId } = userStatementSchema.parse(params)
  const closing = await hoursBankClosingRepository.findUniqueById({
    id: closingId,
    companyId
  })
  if (!closing || closing.initial) {
    throw new NotFoundError({
      message: 'O período fechado não foi encontrado.',
      cause: `HoursBankClosing ${closingId} not found in company ${companyId}`
    })
  }
  return await findStatement({
    companyId,
    userId,
    initialDate: closing.startDate,
    finalDate: closing.endDate
  })
}

export const hoursBankModel = {
  generate,
  close,
  start,
  reopen,
  createAdjustment,
  updateAdjustment,
  removeAdjustment,
  createPayment,
  updatePayment,
  removePayment,
  prepareTermination,
  assertTerminationOpen,
  findOutdatedTerminations,
  recalculateTermination,
  keepTermination,
  findStatement,
  findUserClosings,
  findUserStatement
}
