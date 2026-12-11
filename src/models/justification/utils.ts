import type { Justification } from '@/infra/database/types'

type TJustificationPeriod = Pick<
  Justification,
  'startDate' | 'endDate' | 'startTime' | 'endTime'
>

const overlapsInTime = (
  justification: TJustificationPeriod,
  other: TJustificationPeriod
): boolean =>
  justification.startTime === null ||
  justification.endTime === null ||
  other.startTime === null ||
  other.endTime === null ||
  (justification.startTime < other.endTime &&
    other.startTime < justification.endTime)

export const findOverlappingJustification = <T extends TJustificationPeriod>(
  justification: TJustificationPeriod,
  justifications: T[]
): T | undefined =>
  justifications.find(
    (other) =>
      other.startDate <= justification.endDate &&
      justification.startDate <= other.endDate &&
      overlapsInTime(justification, other)
  )

export const coversDate = (
  { startDate, endDate }: Pick<Justification, 'startDate' | 'endDate'>,
  date: string
): boolean => startDate <= date && date <= endDate

export type TBulkJustificationExclusion<TUser, TJustification> =
  | { user: TUser; reason: 'overlap'; justification: TJustification }
  | { user: TUser; reason: 'closed'; endDate: string }

export type TBulkJustificationPlan<TUser, TJustification> = {
  users: TUser[]
  excluded: TBulkJustificationExclusion<TUser, TJustification>[]
}

// An existing justification is never replaced, as in the collective vacations, and a termination
// was already paid, so its dates stay as they were (#221)
export const planBulkJustification = <
  TUser extends { id: string },
  TJustification extends TJustificationPeriod & { userId: string }
>({
  justification,
  users,
  justifications,
  terminations
}: {
  justification: TJustificationPeriod
  users: TUser[]
  justifications: TJustification[]
  terminations: { userId: string; startDate: string; endDate: string }[]
}): TBulkJustificationPlan<TUser, TJustification> => {
  const plan: TBulkJustificationPlan<TUser, TJustification> = {
    users: [],
    excluded: []
  }
  for (const user of users) {
    const termination = terminations.find(
      ({ userId, startDate, endDate }) =>
        userId === user.id &&
        startDate <= justification.endDate &&
        justification.startDate <= endDate
    )
    if (termination) {
      plan.excluded.push({
        user,
        reason: 'closed',
        endDate: termination.endDate
      })
      continue
    }
    const overlapping = findOverlappingJustification(
      justification,
      justifications.filter(({ userId }) => userId === user.id)
    )
    if (overlapping) {
      plan.excluded.push({
        user,
        reason: 'overlap',
        justification: overlapping
      })
      continue
    }
    plan.users.push(user)
  }
  return plan
}
