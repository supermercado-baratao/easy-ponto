import { dayjs, wallClockNow } from '@/infra/dayjs'
import { NotFoundError } from '@/infra/errors'
import type { TAuditActor } from '@/models/audit-event/utils'
import type { TBankStatement } from '@/models/hours-bank/types'
import { getMonthPeriod } from '@/models/punch-record/utils'
import { TimeSheetEmptyError } from '@/models/time-sheet/errors'
import { timeSheetModel } from '@/models/time-sheet/model'
import type { TTimeSheet, TTimeSheetEmployee } from '@/models/time-sheet/types'
import { hoursBankClosingRepository } from '@/repositories/hours-bank-closing-repository'
import {
  timeSheetSignatureRepository,
  type TSignatureRequestWithAnswers
} from '@/repositories/time-sheet-signature-repository'
import { userRepository } from '@/repositories/user-repository'

import {
  TimeSheetSignatureAnsweredError,
  TimeSheetSignatureChangedError,
  TimeSheetSignatureMonthNotEndedError,
  TimeSheetSignatureNoEmployeesError,
  TimeSheetSignatureNotFoundError
} from './errors'
import {
  answerSchema,
  companySchema,
  findMonthSchema,
  findSignedSchema,
  sendSchema,
  userSchema
} from './schema'
import type {
  TSignatureAnswerData,
  TSignatureClient,
  TSignatureCompanyParams,
  TSignatureFindMonthParams,
  TSignatureFindSignedParams,
  TSignatureMonth,
  TSignatureSendData,
  TSignatureSendResult,
  TSignatureState,
  TSignatureUserParams,
  TSignedTimeSheet
} from './types'
import {
  getCheckStartMonth,
  getLastSignature,
  getSignatureStatus,
  getTimeSheetHash,
  hasMonthEnded,
  isAwaitingAnswer,
  toMonth,
  toMonthDate
} from './utils'

const DATE_FORMAT = 'YYYY-MM-DD'

const getToday = (): string => wallClockNow().format(DATE_FORMAT)

// The hashes of the employees' time sheets of a month, computing only the ones not already at hand
const computeHashes = async (
  companyId: string,
  month: string,
  userIds: string[],
  known: TTimeSheetEmployee[] = []
): Promise<Map<string, string>> => {
  const hashes = new Map(
    known
      .filter(({ user }) => userIds.includes(user.id))
      .map((employee) => [employee.user.id, getTimeSheetHash(employee)])
  )
  const missing = userIds.filter((userId) => !hashes.has(userId))
  if (missing.length === 0) return hashes
  const sheet = await timeSheetModel.find({
    companyId,
    userIds: missing,
    ...getMonthPeriod(month)
  })
  for (const employee of sheet.employees) {
    hashes.set(employee.user.id, getTimeSheetHash(employee))
  }
  return hashes
}

const toState = (
  request: TSignatureRequestWithAnswers,
  hash: string | null
): TSignatureState => {
  const lastSignature = getLastSignature(request.signatures)
  const status = getSignatureStatus({
    request,
    lastSignature,
    hash: hash ?? lastSignature?.hash ?? null
  }) as TSignatureState['status']
  return {
    requestId: request.id,
    month: toMonth(request.month),
    user: request.user,
    sentAt: request.sentAt,
    sentByName: request.sentByName,
    status,
    lastAnswer: lastSignature && {
      id: lastSignature.id,
      agreed: lastSignature.agreed,
      comment: lastSignature.comment,
      answeredAt: lastSignature.answeredAt,
      hash: lastSignature.hash
    },
    hash
  }
}

// A month answered before `checkFrom` keeps its answer, since its data can't change anymore. With
// `unanswered`, the hash of a month never answered is computed too, so the employee can answer it
const toStates = async ({
  companyId,
  requests,
  checkFrom,
  unanswered = false
}: {
  companyId: string
  requests: TSignatureRequestWithAnswers[]
  checkFrom: string
  unanswered?: boolean
}): Promise<TSignatureState[]> => {
  const months = [...new Set(requests.map(({ month }) => toMonth(month)))]
  const states = await Promise.all(
    months.map(async (month) => {
      const ofMonth = requests.filter(
        (request) => toMonth(request.month) === month
      )
      const checked = ofMonth.filter(({ signatures }) =>
        signatures.length > 0 ? month >= checkFrom : unanswered
      )
      const hashes = await computeHashes(
        companyId,
        month,
        checked.map(({ userId }) => userId)
      )
      return ofMonth.map((request) =>
        toState(request, hashes.get(request.userId) ?? null)
      )
    })
  )
  return states.flat()
}

const findCheckStart = async (companyId: string): Promise<string> =>
  getCheckStartMonth(
    await hoursBankClosingRepository.findLast(companyId),
    getToday()
  )

const findMonthSheet = async (
  companyId: string,
  month: string
): Promise<TTimeSheetEmployee[]> => {
  try {
    const { employees } = await timeSheetModel.find({
      companyId,
      ...getMonthPeriod(month)
    })
    return employees
  } catch (error) {
    if (error instanceof TimeSheetEmptyError) return []
    throw error
  }
}

const send = async (
  data: TSignatureSendData,
  actor: TAuditActor
): Promise<TSignatureSendResult> => {
  const { companyId, month, userIds } = sendSchema.parse(data)
  if (!hasMonthEnded(month, getToday())) {
    throw new TimeSheetSignatureMonthNotEndedError(
      `Month ${month} hasn't ended for company ${companyId}`
    )
  }
  const [employees, users, requests] = await Promise.all([
    findMonthSheet(companyId, month),
    userRepository.findManyByCompanyId(companyId),
    timeSheetSignatureRepository.findManyByMonths({
      companyId,
      months: [toMonthDate(month)]
    })
  ])
  const missing = (userIds ?? []).filter((userId) =>
    users.every(({ id }) => id !== userId)
  )
  if (missing.length > 0) {
    throw new NotFoundError({
      message: 'O funcionário não foi encontrado.',
      cause: `Users ${missing.join(', ')} not found in company ${companyId}`
    })
  }
  const chosen = users.filter(
    ({ id }) =>
      employees.some(({ user }) => user.id === id) &&
      (!userIds || userIds.includes(id))
  )
  const withAccount = chosen.filter(({ authUserId }) => !!authUserId)
  const toSend = withAccount.filter(({ id }) =>
    requests.every(({ userId }) => userId !== id)
  )
  if (toSend.length === 0) {
    throw new TimeSheetSignatureNoEmployeesError(
      `No employee to send month ${month} in company ${companyId}`
    )
  }
  const sentAt = new Date()
  const created = await timeSheetSignatureRepository.createRequests(
    toSend.map(({ id }) => ({
      month: toMonthDate(month),
      sentById: actor.id,
      sentByName: actor.name,
      sentAt,
      userId: id,
      companyId
    }))
  )
  return {
    sent: created.length,
    alreadySent: withAccount.length - created.length,
    withoutAccount: chosen
      .filter(({ authUserId }) => !authUserId)
      .map(({ name }) => name)
  }
}

// The month opened on the page is always checked again, whatever the closings
const findMonth = async (
  params: TSignatureFindMonthParams
): Promise<TSignatureMonth> => {
  const { companyId, month } = findMonthSchema.parse(params)
  const ended = hasMonthEnded(month, getToday())
  const [employees, users, requests] = await Promise.all([
    ended ? findMonthSheet(companyId, month) : [],
    userRepository.findManyByCompanyId(companyId),
    timeSheetSignatureRepository.findManyByMonths({
      companyId,
      months: [toMonthDate(month)]
    })
  ])
  const answered = requests.filter(({ signatures }) => signatures.length > 0)
  const hashes = await computeHashes(
    companyId,
    month,
    answered.map(({ userId }) => userId),
    employees
  )
  const userIds = new Set([
    ...employees.map(({ user }) => user.id),
    ...requests.map(({ userId }) => userId)
  ])
  return {
    month,
    ended,
    rows: users
      .filter(({ id }) => userIds.has(id))
      .map(({ id, name, authUserId }) => {
        const request = requests.find(({ userId }) => userId === id)
        return {
          user: { id, name },
          hasAccount: !!authUserId,
          state: request ? toState(request, hashes.get(id) ?? null) : null
        }
      })
  }
}

// The months still waiting for the employees and the disagreements, for the pending items
const findOpen = async (
  params: TSignatureCompanyParams
): Promise<TSignatureState[]> => {
  const { companyId } = companySchema.parse(params)
  const checkFrom = await findCheckStart(companyId)
  const requests = await timeSheetSignatureRepository.findManyFromMonth({
    companyId,
    month: toMonthDate(checkFrom)
  })
  const states = await toStates({ companyId, requests, checkFrom })
  return states.filter(
    ({ status }) => isAwaitingAnswer(status) || status === 'disagreed'
  )
}

const findUserMonths = async (
  params: TSignatureUserParams
): Promise<TSignatureState[]> => {
  const { companyId, userId } = userSchema.parse(params)
  const [checkFrom, requests] = await Promise.all([
    findCheckStart(companyId),
    timeSheetSignatureRepository.findManyByUser({ companyId, userId })
  ])
  const states = await toStates({
    companyId,
    requests,
    checkFrom,
    unanswered: true
  })
  return states.toSorted((a, b) => b.month.localeCompare(a.month))
}

const answer = async (
  data: TSignatureAnswerData,
  client: TSignatureClient
): Promise<void> => {
  const { companyId, userId, month, agreed, comment, hash } =
    answerSchema.parse(data)
  const request = await timeSheetSignatureRepository.findUnique({
    companyId,
    userId,
    month: toMonthDate(month)
  })
  if (!request) {
    throw new TimeSheetSignatureNotFoundError(
      `No signature request of user ${userId} for ${month} in company ${companyId}`
    )
  }
  const hashes = await computeHashes(companyId, month, [userId])
  const current = hashes.get(userId)
  if (current !== hash) {
    throw new TimeSheetSignatureChangedError(
      `Time sheet of user ${userId} for ${month} changed after it was shown`
    )
  }
  if (toState(request, current).status === 'agreed') {
    throw new TimeSheetSignatureAnsweredError(
      `User ${userId} already agreed with ${month}`
    )
  }
  await timeSheetSignatureRepository.createSignature({
    requestId: request.id,
    agreed,
    comment: agreed ? null : comment,
    hash: current,
    ip: client.ip,
    userAgent: client.userAgent,
    answeredAt: new Date()
  })
}

const toSigned = (state: TSignatureState): TSignedTimeSheet | null =>
  state.status === 'agreed' && state.lastAnswer
    ? {
        userId: state.user.id,
        month: state.month,
        answeredAt: state.lastAnswer.answeredAt,
        hash: state.lastAnswer.hash
      }
    : null

// The months the employees agreed with and that didn't change since, for the bank statement, which checks
// every month again since a closed period may still be printed after a change of the rules
const findSigned = async (
  params: TSignatureFindSignedParams
): Promise<TSignedTimeSheet[]> => {
  const { companyId, months, userIds } = findSignedSchema.parse(params)
  const today = getToday()
  const requests = await timeSheetSignatureRepository.findManyByMonths({
    companyId,
    months: months
      .filter((month) => hasMonthEnded(month, today))
      .map((month) => toMonthDate(month)),
    userIds
  })
  const states = await toStates({
    companyId,
    requests: requests.filter(({ signatures }) => {
      const last = getLastSignature(signatures)
      return !!last?.agreed
    }),
    checkFrom: ''
  })
  return states.flatMap((state) => toSigned(state) ?? [])
}

const isCalendarMonth = ({ period }: Pick<TTimeSheet, 'period'>): boolean => {
  const { initialDate, finalDate } = getMonthPeriod(
    period.initialDate.slice(0, 7)
  )
  return period.initialDate === initialDate && period.finalDate === finalDate
}

// The time sheet of a calendar month the employees agreed with, compared with the sheet at hand, so nothing is
// computed again
const findSignedInSheet = async (
  companyId: string,
  sheet: TTimeSheet
): Promise<TSignedTimeSheet[]> => {
  if (!isCalendarMonth(sheet)) return []
  const month = sheet.period.initialDate.slice(0, 7)
  const requests = await timeSheetSignatureRepository.findManyByMonths({
    companyId,
    months: [toMonthDate(month)],
    userIds: sheet.employees.map(({ user }) => user.id)
  })
  return requests.flatMap((request) => {
    const employee = sheet.employees.find(
      ({ user }) => user.id === request.userId
    )
    return (
      (employee && toSigned(toState(request, getTimeSheetHash(employee)))) ?? []
    )
  })
}

const getMonths = ({
  initialDate,
  finalDate
}: TTimeSheet['period']): string[] => {
  const months: string[] = []
  for (
    let month = dayjs(initialDate).startOf('month');
    month.format(DATE_FORMAT) <= finalDate;
    month = month.add(1, 'month')
  ) {
    months.push(month.format('YYYY-MM'))
  }
  return months
}

const findSignedInStatement = async (
  companyId: string,
  statement: Pick<TBankStatement, 'period' | 'employees'>
): Promise<TSignedTimeSheet[]> =>
  await findSigned({
    companyId,
    months: getMonths(statement.period),
    userIds: statement.employees.map(({ user }) => user.id)
  })

export const timeSheetSignatureModel = {
  send,
  findMonth,
  findOpen,
  findUserMonths,
  answer,
  findSigned,
  findSignedInSheet,
  findSignedInStatement
}
