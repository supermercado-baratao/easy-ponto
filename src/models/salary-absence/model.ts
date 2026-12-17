import type { SalaryAbsence, User } from '@/infra/database/types'
import { NotFoundError } from '@/infra/errors'
import {
  buildAuditEvent,
  formatAuditDate,
  type TAuditAction,
  type TAuditActor
} from '@/models/audit-event/utils'
import { isInClosedPeriod } from '@/models/hours-bank/utils'
import { journeyModel } from '@/models/journey/model'
import type { TAuditEventInsert } from '@/repositories/audit-event-repository'
import { hoursBankClosingRepository } from '@/repositories/hours-bank-closing-repository'
import { salaryAbsenceRepository } from '@/repositories/salary-absence-repository'
import { userRepository } from '@/repositories/user-repository'

import {
  SalaryAbsenceClosedError,
  SalaryAbsenceUnavailableError
} from './errors'
import { salaryAbsenceSchema } from './schema'
import type { TSalaryAbsenceData } from './types'

const findEditableUser = async ({
  companyId,
  userId,
  date
}: TSalaryAbsenceData): Promise<User> => {
  const user = await userRepository.findUniqueById(userId)
  if (user?.companyId !== companyId) {
    throw new NotFoundError({
      message: 'O funcionário não foi encontrado.',
      cause: `User ${userId} not found in company ${companyId}`
    })
  }
  if (
    isInClosedPeriod(date, await hoursBankClosingRepository.findLast(companyId))
  ) {
    throw new SalaryAbsenceClosedError()
  }
  return user
}

const buildEvent = (
  actor: TAuditActor,
  companyId: string,
  action: TAuditAction,
  absence: SalaryAbsence
): TAuditEventInsert | null => {
  const snapshot = { date: absence.date }
  return buildAuditEvent({
    actor,
    companyId,
    entityType: 'salary-absence',
    entityId: absence.id,
    action,
    summary: `Falta de ${formatAuditDate(absence.date)} descontada do salário`,
    ...(action === 'remove' ? { before: snapshot } : { after: snapshot }),
    userId: absence.userId
  })
}

const create = async (
  data: TSalaryAbsenceData,
  actor: TAuditActor
): Promise<void> => {
  const { companyId, userId, date } = salaryAbsenceSchema.parse(data)
  const user = await findEditableUser({ companyId, userId, date })
  const { days } = await journeyModel.findUserDays({
    companyId,
    user,
    initialDate: date,
    finalDate: date
  })
  const journey = days[0]?.journey
  if (
    !journey ||
    journey.absence === 0 ||
    journey.absenceTreatment !== 'bank'
  ) {
    throw new SalaryAbsenceUnavailableError(
      `Day ${date} of user ${userId} has no absence sent to the hours bank`
    )
  }
  await salaryAbsenceRepository.create({ userId, date }, (row) =>
    buildEvent(actor, companyId, 'create', row)
  )
}

const remove = async (
  data: TSalaryAbsenceData,
  actor: TAuditActor
): Promise<void> => {
  const { companyId, userId, date } = salaryAbsenceSchema.parse(data)
  await findEditableUser({ companyId, userId, date })
  await salaryAbsenceRepository.remove({ userId, date }, (row) =>
    buildEvent(actor, companyId, 'remove', row)
  )
}

export const salaryAbsenceModel = { create, remove }
