import { z } from 'zod'

import type {
  HoursBankAdjustment,
  HoursBankClosing,
  THoursBankClosingWithBalances,
  User
} from '@/infra/database/types'
import { dayjs, wallClockNow } from '@/infra/dayjs'
import { NotFoundError } from '@/infra/errors'
import { journeyModel } from '@/models/journey/model'
import type { TJourneyCalculationRules } from '@/models/journey/types'
import { getOvertimePercentages } from '@/models/journey/utils'
import { journeyRegimeModel } from '@/models/journey-regime/model'
import { journeyRulesModel } from '@/models/journey-rules/model'
import type { TPunchRecordPeriod } from '@/models/punch-record/types'
import {
  getSurroundingPeriod,
  groupByDay,
  resolvePeriod
} from '@/models/punch-record/utils'
import { shiftAssignmentModel } from '@/models/shift-assignment/model'
import { holidayRepository } from '@/repositories/holiday-repository'
import { hoursBankAdjustmentRepository } from '@/repositories/hours-bank-adjustment-repository'
import { hoursBankClosingRepository } from '@/repositories/hours-bank-closing-repository'
import { justificationRepository } from '@/repositories/justification-repository'
import { punchRecordRepository } from '@/repositories/punch-record-repository'
import { userRepository } from '@/repositories/user-repository'

import {
  HoursBankAdjustmentClosedError,
  HoursBankCloseError,
  HoursBankInitialBalanceError,
  HoursBankReopenError
} from './errors'
import {
  closeSchema,
  createAdjustmentSchema,
  generateSchema,
  initialBalanceSchema,
  removeAdjustmentSchema,
  reopenSchema,
  updateAdjustmentSchema
} from './schema'
import type {
  TBankRegime,
  THoursBankAdjustmentCreateData,
  THoursBankAdjustmentRemoveParams,
  THoursBankAdjustmentUpdateData,
  THoursBankCloseParams,
  THoursBankGenerateParams,
  THoursBankInitialBalanceData,
  THoursBankReopenParams,
  THoursBankReport,
  THoursBankRow
} from './types'
import {
  findCloseIssue,
  getBalanceBeforeTransition,
  getNextStartDate,
  isInClosedPeriod,
  runBankLedger,
  sortRows,
  sumJourneys
} from './utils'

const today = (): string => wallClockNow().format('YYYY-MM-DD')

const toSavedRows = (closing: THoursBankClosingWithBalances): THoursBankRow[] =>
  closing.balances.map(({ user, ...balance }) => ({
    userId: user.id,
    name: user.name,
    pis: user.pis,
    previousBalance: balance.previousBalance,
    absence: balance.absence,
    lateness: balance.lateness,
    compensation: balance.compensation,
    overtime: balance.overtime,
    adjustment: balance.adjustment,
    banked: balance.banked,
    expired: balance.expired,
    payable: balance.payable,
    lots: balance.lots,
    balance: balance.balance,
    balanceBeforeTransition: getBalanceBeforeTransition(balance.lots)
  }))

const calculateRows = async ({
  companyId,
  users,
  period,
  adjustments,
  rules,
  regimeVersions
}: {
  companyId: string
  users: User[]
  period: TPunchRecordPeriod
  adjustments: HoursBankAdjustment[]
  rules: TJourneyCalculationRules
  regimeVersions: TBankRegime[]
}): Promise<THoursBankRow[]> => {
  if (users.length === 0) return []

  const userIds = users.map(({ id }) => id)
  const { initialDate, finalDate } = period
  const surroundingPeriod = getSurroundingPeriod(period)
  const [previousClosing, punchRecords, shiftDays, justifications, holidays] =
    await Promise.all([
      hoursBankClosingRepository.findLastEndedBefore({
        companyId,
        date: initialDate
      }),
      punchRecordRepository.findMany({
        companyId,
        initialDate: dayjs(surroundingPeriod.initialDate)
          .startOf('day')
          .toDate(),
        finalDate: dayjs(surroundingPeriod.finalDate).endOf('day').toDate(),
        pisList: users.map(({ pis }) => pis)
      }),
      shiftAssignmentModel.findCompanyDays({
        companyId,
        ...surroundingPeriod
      }),
      justificationRepository.findManyInPeriodByUserIds({
        userIds,
        initialDate,
        finalDate
      }),
      holidayRepository.findManyByCompanyId(companyId)
    ])

  return users.map((user) => {
    const userShiftDays =
      shiftDays.find(({ userId }) => userId === user.id)?.days ?? []
    const days = journeyModel.calculateDays({
      days: groupByDay(
        punchRecords.filter(({ pis }) => pis === user.pis),
        period,
        {
          shiftDays: userShiftDays,
          maxContinuousWork: rules.journeyRules.maxContinuousWork
        }
      ),
      shiftDays: userShiftDays,
      holidays,
      justifications: justifications.filter(({ userId }) => userId === user.id),
      rules
    })
    const userAdjustments = adjustments.filter(
      ({ userId }) => userId === user.id
    )
    const previous = previousClosing?.balances.find(
      ({ userId }) => userId === user.id
    )
    const previousBalance = previous?.balance ?? 0
    const ledger = runBankLedger({
      previousBalance,
      previousLots: previous?.lots ?? [],
      days,
      adjustments: userAdjustments,
      regimeVersions,
      finalDate
    })
    return {
      userId: user.id,
      name: user.name,
      pis: user.pis,
      previousBalance,
      ...sumJourneys(days),
      adjustment: userAdjustments.reduce(
        (total, { minutes }) => total + minutes,
        0
      ),
      ...ledger,
      balanceBeforeTransition: getBalanceBeforeTransition(ledger.lots)
    }
  })
}

const generate = async (
  params: THoursBankGenerateParams
): Promise<THoursBankReport> => {
  const { companyId, order, ...dates } = generateSchema.parse(params)
  const lastClosing = await hoursBankClosingRepository.findLast(companyId)
  const period = resolvePeriod({
    initialDate:
      dates.initialDate ?? getNextStartDate(lastClosing) ?? undefined,
    finalDate: dates.finalDate
  })
  const users = await userRepository.findManyByCompanyId(companyId)
  const adjustments = await hoursBankAdjustmentRepository.findManyInPeriod({
    userIds: users.map(({ id }) => id),
    ...period
  })
  const closing = await hoursBankClosingRepository.findUniqueByPeriod({
    companyId,
    startDate: period.initialDate,
    endDate: period.finalDate
  })
  const [rules, regimeVersions] = await Promise.all([
    journeyRulesModel.findByCompanyId(companyId),
    journeyRegimeModel.findManyByCompanyId(companyId)
  ])
  const rows = closing
    ? toSavedRows(closing)
    : await calculateRows({
        companyId,
        users,
        period,
        adjustments,
        rules,
        regimeVersions
      })
  return {
    period,
    order,
    closing,
    lastClosing,
    closeIssue: closing
      ? null
      : findCloseIssue({ period, lastClosing, today: today() }),
    rows: sortRows(rows, order),
    overtimePercentages: getOvertimePercentages({
      overtimeBands: rules.overtimeBands,
      overtimes: rows.map(({ overtime }) => overtime)
    }),
    payablePercentages: getOvertimePercentages({
      overtimeBands: [],
      overtimes: rows.map(({ payable }) => payable)
    }),
    adjustments
  }
}

const close = async (
  params: THoursBankCloseParams
): Promise<HoursBankClosing> => {
  const { companyId, ...period } = closeSchema.parse(params)
  const lastClosing = await hoursBankClosingRepository.findLast(companyId)
  const issue = findCloseIssue({ period, lastClosing, today: today() })
  if (issue) throw new HoursBankCloseError(issue)

  const users = await userRepository.findManyByCompanyId(companyId)
  const adjustments = await hoursBankAdjustmentRepository.findManyInPeriod({
    userIds: users.map(({ id }) => id),
    ...period
  })
  const rows = await calculateRows({
    companyId,
    users,
    period,
    adjustments,
    rules: await journeyRulesModel.findByCompanyId(companyId),
    regimeVersions: await journeyRegimeModel.findManyByCompanyId(companyId)
  })
  return await hoursBankClosingRepository.create({
    companyId,
    startDate: period.initialDate,
    endDate: period.finalDate,
    initial: false,
    balances: rows.map((row) => ({
      userId: row.userId,
      previousBalance: row.previousBalance,
      absence: row.absence,
      lateness: row.lateness,
      compensation: row.compensation,
      overtime: row.overtime,
      adjustment: row.adjustment,
      banked: row.banked,
      expired: row.expired,
      payable: row.payable,
      lots: row.lots,
      balance: row.balance
    }))
  })
}

const createInitialBalance = async (
  data: THoursBankInitialBalanceData
): Promise<HoursBankClosing> => {
  const { companyId, startDate, endDate, balances } =
    initialBalanceSchema.parse(data)
  const lastClosing = await hoursBankClosingRepository.findLast(companyId)
  if (lastClosing) throw new HoursBankInitialBalanceError()

  return await hoursBankClosingRepository.create({
    companyId,
    startDate,
    endDate,
    initial: true,
    // The totals of the source system are its bank, so every overtime hour goes to the bank 1 by 1 and
    // the deadline counts from the last day of the report
    balances: balances.map(({ userId, adjustment, ...totals }) => ({
      userId,
      previousBalance: 0,
      lateness: 0,
      adjustment,
      ...totals,
      ...runBankLedger({
        previousBalance: 0,
        previousLots: [],
        days: [{ date: endDate, journey: { lateness: 0, ...totals } }],
        adjustments: [{ date: endDate, minutes: adjustment }],
        regimeVersions: [],
        finalDate: endDate
      })
    }))
  })
}

const reopen = async (
  params: THoursBankReopenParams
): Promise<HoursBankClosing> => {
  const { id, companyId } = reopenSchema.parse(params)
  const lastClosing = await hoursBankClosingRepository.findLast(companyId)
  if (lastClosing?.id !== id) throw new HoursBankReopenError()
  const closing = await hoursBankClosingRepository.remove({ id, companyId })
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
  data: THoursBankAdjustmentCreateData
): Promise<HoursBankAdjustment> => {
  const { companyId, ...validData } = createAdjustmentSchema.parse(data)
  await assertUserInCompany(validData.userId, companyId)
  await assertOpenDate(validData.date, companyId)
  return await hoursBankAdjustmentRepository.create(validData)
}

const updateAdjustment = async (
  data: THoursBankAdjustmentUpdateData
): Promise<HoursBankAdjustment> => {
  const { companyId, ...validData } = updateAdjustmentSchema.parse(data)
  const saved = await findOwnedAdjustment({ id: validData.id, companyId })
  await assertOpenAdjustment(saved, companyId)
  await assertUserInCompany(validData.userId, companyId)
  await assertOpenDate(validData.date, companyId)
  const adjustment = await hoursBankAdjustmentRepository.update(validData)
  if (!adjustment) {
    throw new NotFoundError({
      message: 'O ajuste do banco de horas não foi encontrado.',
      cause: `HoursBankAdjustment ${validData.id} not found`
    })
  }
  return adjustment
}

const removeAdjustment = async (
  params: THoursBankAdjustmentRemoveParams
): Promise<HoursBankAdjustment> => {
  const { id, companyId } = removeAdjustmentSchema.parse(params)
  const adjustment = await findOwnedAdjustment({ id, companyId })
  await assertOpenAdjustment(adjustment, companyId)
  await hoursBankAdjustmentRepository.remove(id)
  return adjustment
}

export const hoursBankModel = {
  generate,
  close,
  createInitialBalance,
  reopen,
  createAdjustment,
  updateAdjustment,
  removeAdjustment
}
