import type { z } from 'zod'

import type {
  CollectiveVacation,
  User,
  VacationPeriod
} from '@/infra/database/types'

import type {
  createSchema,
  findManyByYearSchema,
  previewSchema,
  removeSchema,
  updateSchema
} from './schema'

export type TCollectiveVacationCreateData = z.input<typeof createSchema>

export type TCollectiveVacationUpdateData = z.input<typeof updateSchema>

export type TCollectiveVacationPreviewData = z.input<typeof previewSchema>

export type TCollectiveVacationRemoveParams = z.input<typeof removeSchema>

export type TCollectiveVacationFindManyByYearParams = z.input<
  typeof findManyByYearSchema
>

type TDates = Pick<VacationPeriod, 'startDate' | 'endDate'>

export type TCollectiveVacationSplit = {
  vacations: (TDates & Pick<VacationPeriod, 'acquisitionStart'>)[]
  leave: TDates | null
}

export type TCollectiveVacationUserPlan = TCollectiveVacationSplit & {
  user: Pick<User, 'id' | 'name'>
  vacationDays: number
  leaveDays: number
  // The days of the acquisition periods left to plan apart from this vacation
  remainingDays: number
  restarts: boolean
  // CLT art. 134, § 3º: only a warning, since each employee has days off of their own (#166)
  startsBeforeDayOff: boolean
}

export type TCollectiveVacationExclusion = {
  user: Pick<User, 'id' | 'name'>
  reason: 'not-admitted' | 'vacation' | 'justification' | 'later-vacation'
}

// What the pending items warn of in a collective vacation in progress or to come
export type TCollectiveVacationCheck = Pick<
  CollectiveVacation,
  'id' | 'startDate' | 'endDate'
> & {
  groupName: string | null
  // Whether saving it again would change what it created
  outdated: boolean
  // Only before the start, since the date can't change anything after it
  usersBeforeDayOff: Pick<User, 'id' | 'name'>[]
}

export type TCollectiveVacationPlan = {
  users: TCollectiveVacationUserPlan[]
  excluded: TCollectiveVacationExclusion[]
}
